// ===== Rider Panel logic =====
const TOKEN_KEY = (() => {
  if (location.pathname.startsWith("/admin")) return "foodkart_admin_token";
  if (location.pathname.startsWith("/owner")) return "foodkart_owner_token";
  if (location.pathname.startsWith("/rider")) return "foodkart_rider_token";
  return "foodkart_customer_token";
})();

const $ = (id) => document.getElementById(id);

let riderUser = null;
let online = true;
let assignedOrders = [];
let availableOrders = [];
let currentTab = "assigned";

function token() { return localStorage.getItem(TOKEN_KEY); }

function showToast(msg, duration = 2200) {
  const el = $("adminToast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), duration);
}

async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token()) headers.Authorization = "Bearer " + token();
  const res = await fetch("/api" + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch {}
  if (!res.ok) throw new Error((data && data.error) || `Error ${res.status}`);
  return data;
}

const money = (n) => `$${Number(n).toFixed(2)}`;
const dt = (ms) => new Date(ms).toLocaleString();

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ===== AUTH TABS =====
$("tabRiderLogin").addEventListener("click", () => {
  $("tabRiderLogin").style.background = "#e23744";
  $("tabRiderLogin").style.color = "#fff";
  $("tabRiderSignup").style.background = "transparent";
  $("tabRiderSignup").style.color = "#64748b";
  $("riderLoginForm").classList.remove("hidden");
  $("riderSignupForm").classList.add("hidden");
  const hint = $("riderAuthHint");
  if (hint) hint.style.display = "block";
});

$("tabRiderSignup").addEventListener("click", () => {
  $("tabRiderSignup").style.background = "#e23744";
  $("tabRiderSignup").style.color = "#fff";
  $("tabRiderLogin").style.background = "transparent";
  $("tabRiderLogin").style.color = "#64748b";
  $("riderSignupForm").classList.remove("hidden");
  $("riderLoginForm").classList.add("hidden");
  const hint = $("riderAuthHint");
  if (hint) hint.style.display = "none";
});

// ===== PHOTO PREVIEW =====
const photoInput = $("riderSignupPhoto");
if (photoInput) {
  photoInput.addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      $("signupAvatarPreview").style.backgroundImage = `url('${dataUrl}')`;
      $("signupAvatarPreview").innerHTML = "";
    } catch {
      showToast("Could not read image", 2000);
    }
  });
}

// ===== LOGIN =====
$("riderLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("riderEmail").value.trim();
  const password = $("riderPassword").value;
  try {
    const res = await api("/auth/login", {
      method: "POST",
      body: { email, password, expectedRole: "rider" }
    });
    if (res.user.role !== "rider") {
      showToast("Not a rider account", 2200);
      return;
    }
    localStorage.setItem(TOKEN_KEY, res.token);
    showToast("Welcome back, Rider!");
    await enterRider(res.user);
  } catch (err) { showToast(err.message, 2200); }
});

// ===== SIGNUP =====
$("riderSignupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("riderSignupName").value.trim();
  const email = $("riderSignupEmail").value.trim();
  const phone = $("riderSignupPhone").value.trim();
  const vehicleType = $("riderSignupVehicle").value;
  const vehicleNumber = $("riderSignupVehicleNumber").value.trim();
  const password = $("riderSignupPassword").value;
  const photoInputEl = $("riderSignupPhoto");

  if (name.length < 2) return showToast("Enter your full name", 2000);
  if (!/^\S+@\S+\.\S+$/.test(email)) return showToast("Enter a valid email", 2000);
  if (password.length < 6) return showToast("Password must be at least 6 characters", 2000);
  if (!photoInputEl.files[0]) return showToast("Please upload a profile photo", 2000);

  try {
    const profileImage = await fileToDataUrl(photoInputEl.files[0]);
    const res = await api("/auth/signup", {
      method: "POST",
      body: {
        name, email, phone, password,
        role: "rider",
        vehicle_type: vehicleType,
        vehicle_number: vehicleNumber,
        profile_image: profileImage
      }
    });
    localStorage.setItem(TOKEN_KEY, res.token);
    showToast("Welcome to the team, Rider!");
    await enterRider(res.user);
  } catch (err) { showToast(err.message, 2200); }
});

// ===== LOGOUT =====
$("riderLogout").addEventListener("click", () => {
  localStorage.removeItem(TOKEN_KEY);
  showToast("Logged out");
  setTimeout(() => location.reload(), 500);
});

// ===== SHELL =====
async function enterRider(user) {
  riderUser = user;
  $("riderAuth").classList.add("hidden");
  $("riderShell").classList.remove("hidden");
  $("riderName").textContent = user.name || "Rider";
  $("riderVehicle").textContent = [user.vehicle_type, user.vehicle_number].filter(Boolean).join(" · ");

  if (user.profile_image) {
    $("riderAvatar").style.backgroundImage = `url('${user.profile_image}')`;
    $("riderAvatar").innerHTML = "";
  }

  try {
    const socket = window.io();
    socket.emit("join", user.id);
    socket.emit("rider:online", { riderId: user.id, online });
    socket.on("order:new", (payload) => {
      if (online) {
        showToast(`🔔 New order available: ${payload.orderId}`, 3000);
        loadAvailableOrders();
      }
    });
  } catch {}

  await Promise.all([loadAssignedOrders(), loadAvailableOrders(), loadRiderFeedback()]);
}

// ===== TABS =====
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.dataset.tab;
    document.querySelectorAll(".admin-section").forEach(s => s.classList.add("hidden"));
    $("tab-" + tab).classList.remove("hidden");
    currentTab = tab;
    if (tab === "assigned") await loadAssignedOrders();
    else if (tab === "available") await loadAvailableOrders();
    else if (tab === "feedback") await loadRiderFeedback();
  });
});

// ===== ONLINE TOGGLE =====
$("onlineToggle").addEventListener("click", async () => {
  online = !online;
  const btn = $("onlineToggle");
  if (online) {
    btn.style.borderColor = "#16a34a";
    btn.style.background = "#dcfce7";
    btn.style.color = "#15803d";
    btn.innerHTML = '<i class="fas fa-toggle-on"></i> Online';
    showToast("You are now online");
  } else {
    btn.style.borderColor = "#94a3b8";
    btn.style.background = "#f1f5f9";
    btn.style.color = "#64748b";
    btn.innerHTML = '<i class="fas fa-toggle-off"></i> Offline';
    showToast("You are now offline");
  }
  try {
    const socket = window.io();
    if (socket && riderUser) {
      socket.emit("rider:online", { riderId: riderUser.id, online });
    }
  } catch {}
});

// ===== ASSIGNED ORDERS =====
async function loadAssignedOrders() {
  try {
    const data = await api("/riders/orders");
    assignedOrders = data.assigned || [];
    renderAssignedOrders(assignedOrders);
  } catch (e) { showToast(e.message, 2200); }
}

const STATUS_LABELS = {
  placed: "Placed", confirmed: "Confirmed", preparing: "Preparing",
  ontheway: "On the way", delivered: "Delivered"
};

function renderAssignedOrders(orders) {
  const el = $("assignedOrders");
  if (!el) return;
  if (orders.length === 0) {
    el.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:3rem;color:#64748b;">
      <i class="fas fa-motorcycle" style="font-size:2rem;opacity:0.4;margin-bottom:0.7rem;display:block;"></i>
      No assigned orders yet
    </div>`;
    return;
  }
  el.innerHTML = orders.map(o => {
    let actionHtml = "";
    if (o.status === "confirmed" || o.status === "preparing") {
      actionHtml = `<button class="status-btn" data-order="${o.id}" data-status="ontheway">🛵 Pick Up & On the Way</button>`;
    } else if (o.status === "ontheway") {
      actionHtml = `<button class="status-btn" data-order="${o.id}" data-status="delivered">✓ Mark Delivered</button>`;
    } else if (o.status === "placed") {
      actionHtml = `<span style="font-size:0.8rem;color:#64748b;">Waiting for owner approval...</span>`;
    } else if (o.status === "delivered") {
      actionHtml = `<span style="font-size:0.8rem;color:#16a34a;font-weight:600;">✓ Delivered</span>`;
    }

    return `
      <div class="order-admin-card">
        <div class="order-admin-top">
          <div>
            <strong>${o.restaurantName}</strong>
            <div class="order-admin-id">${o.id} • ${o.userEmail || "customer"}</div>
          </div>
          <span class="order-badge ${o.status}">${STATUS_LABELS[o.status] || o.status}</span>
        </div>
        <div class="order-admin-items">
          ${(o.items || []).map(i => `${i.name} × ${i.quantity}`).join("<br/>")}
        </div>
        <div class="order-admin-address">
          <strong>${o.address?.name || "Customer"} · ${o.address?.phone || ""}</strong><br/>
          ${o.address?.address || ""}
        </div>
        <div class="order-admin-meta">
          <span>${dt(o.createdAt)}</span>
          <strong>${money(o.grandTotal)}</strong>
        </div>
        <div class="order-status-actions">
          ${actionHtml}
        </div>
      </div>`;
  }).join("");

  el.querySelectorAll(".status-btn[data-order]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/riders/orders/${btn.dataset.order}/status`, {
          method: "PATCH", body: { status: btn.dataset.status }
        });
        showToast(`Order → ${STATUS_LABELS[btn.dataset.status]}`);
        await loadAssignedOrders();
      } catch (e) { showToast(e.message, 2200); }
    });
  });
}

$("refreshAssigned").addEventListener("click", loadAssignedOrders);

// ===== AVAILABLE ORDERS =====
async function loadAvailableOrders() {
  try {
    const data = await api("/riders/orders");
    availableOrders = data.available || [];
    renderAvailableOrders(availableOrders);
  } catch (e) { showToast(e.message, 2200); }
}

function renderAvailableOrders(orders) {
  const el = $("availableOrders");
  if (!el) return;
  if (orders.length === 0) {
    el.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:3rem;color:#64748b;">
      <i class="fas fa-box-open" style="font-size:2rem;opacity:0.4;margin-bottom:0.7rem;display:block;"></i>
      No available orders right now
    </div>`;
    return;
  }
  el.innerHTML = orders.map(o => `
    <div class="order-admin-card">
      <div class="order-admin-top">
        <div>
          <strong>${o.restaurantName}</strong>
          <div class="order-admin-id">${o.id}</div>
        </div>
        <span class="order-badge ${o.status}">${STATUS_LABELS[o.status] || o.status}</span>
      </div>
      <div class="order-admin-items">
        ${(o.items || []).map(i => `${i.name} × ${i.quantity}`).join("<br/>")}
      </div>
      <div class="order-admin-address">
        <strong>${o.address?.name || "Customer"} · ${o.address?.phone || ""}</strong><br/>
        ${o.address?.address || ""}
      </div>
      <div class="order-admin-meta">
        <span>${dt(o.createdAt)}</span>
        <strong>${money(o.grandTotal)}</strong>
      </div>
      <div class="order-status-actions">
        <button class="status-btn" data-accept="${o.id}">Accept Delivery</button>
      </div>
    </div>
  `).join("");

  el.querySelectorAll("[data-accept]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/riders/orders/${btn.dataset.accept}/accept`, { method: "POST" });
        showToast("Order accepted! Check My Deliveries.");
        await Promise.all([loadAssignedOrders(), loadAvailableOrders()]);
      } catch (e) { showToast(e.message, 2200); }
    });
  });
}

// ===== FEEDBACK =====
async function loadRiderFeedback() {
  try {
    const data = await api("/riders/feedback");
    const feedback = data.feedback || [];
    const avg = data.averageRiderRating ?? 0;
    const total = data.totalFeedback ?? feedback.length;

    const statsEl = $("riderFeedbackStats");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-card" style="background:linear-gradient(135deg,#fef3c7,#fde68a);border:1px solid #fcd34d;">
          <div class="stat-icon" style="background:#f59e0b;color:#fff;"><i class="fas fa-star"></i></div>
          <div class="stat-value" style="color:#92400e;">${Number(avg).toFixed(1)}</div>
          <div class="stat-label" style="color:#78350f;">Avg Rider Rating</div>
        </div>
        <div class="stat-card" style="background:linear-gradient(135deg,#dcfce7,#bbf7d0);border:1px solid #86efac;">
          <div class="stat-icon" style="background:#16a34a;color:#fff;"><i class="fas fa-thumbs-up"></i></div>
          <div class="stat-value" style="color:#166534;">${total}</div>
          <div class="stat-label" style="color:#14532d;">Total Reviews</div>
        </div>
        <div class="stat-card" style="background:linear-gradient(135deg,#e0f2fe,#bae6fd);border:1px solid #7dd3fc;">
          <div class="stat-icon" style="background:#0284c7;color:#fff;"><i class="fas fa-smile"></i></div>
          <div class="stat-value" style="color:#075985;">${feedback.length ? Math.round((feedback.filter(f => f.riderRating >= 4).length / feedback.length) * 100) : 0}%</div>
          <div class="stat-label" style="color:#0c4a6e;">4★ & 5★ Rate</div>
        </div>`;
    }

    const listEl = $("riderFeedbackList");
    if (!listEl) return;

    if (feedback.length === 0) {
      listEl.innerHTML = `
        <div style="grid-column:1/-1;text-align:center;padding:3rem 1rem;background:#fff;border:1px dashed #cbd5e1;border-radius:16px;color:#64748b;">
          <i class="fas fa-comment-slash" style="font-size:2.2rem;opacity:0.45;margin-bottom:0.6rem;display:block;color:#94a3b8;"></i>
          <strong style="display:block;color:#334155;margin-bottom:0.25rem;">No feedback yet</strong>
          <small>Customer ratings will appear here after you deliver orders.</small>
        </div>`;
      return;
    }

    listEl.innerHTML = feedback.map(f => {
      const r = Number(f.riderRating) || 0;
      const fr = Number(f.foodRating) || 0;
      const initials = (f.customerName || "C").trim().charAt(0).toUpperCase();
      const tone = r >= 4 ? { bg:"#ecfdf5", border:"#a7f3d0", badge:"#16a34a", text:"#065f46" }
                 : r === 3 ? { bg:"#fffbeb", border:"#fde68a", badge:"#d97706", text:"#78350f" }
                 : { bg:"#fef2f2", border:"#fecaca", badge:"#dc2626", text:"#7f1d1d" };

      return `
        <div class="order-admin-card" style="border:1px solid ${tone.border};background:${tone.bg};border-radius:14px;padding:1rem;box-shadow:0 2px 10px rgba(15,23,42,0.04);">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:0.6rem;margin-bottom:0.5rem;">
            <div style="display:flex;align-items:center;gap:0.55rem;">
              <div style="width:38px;height:38px;border-radius:50%;background:${tone.badge};color:#fff;display:grid;place-items:center;font-weight:700;font-size:0.9rem;flex-shrink:0;">
                ${initials}
              </div>
              <div>
                <strong style="font-size:0.92rem;color:#0f172a;">${f.customerName || "Customer"}</strong>
                <div style="font-size:0.72rem;color:#64748b;">${f.restaurantName || "Order"}</div>
              </div>
            </div>
            <span style="background:${tone.badge};color:#fff;padding:0.2rem 0.6rem;border-radius:20px;font-size:0.75rem;font-weight:700;display:inline-flex;align-items:center;gap:0.25rem;">
              <i class="fas fa-star"></i> ${r}/5
            </span>
          </div>

          <div style="display:flex;gap:0.4rem;margin-bottom:0.5rem;font-size:0.95rem;color:#f59e0b;">
            ${"★".repeat(r)}<span style="color:#cbd5e1;">${"★".repeat(5 - r)}</span>
          </div>

          <p style="font-size:0.84rem;color:#334155;margin:0.35rem 0 0.6rem;line-height:1.45;">
            <i class="fas fa-quote-left" style="color:${tone.badge};opacity:0.6;margin-right:0.3rem;"></i>
            ${f.comment || "<em>No comment left by customer</em>"}
          </p>

          <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid ${tone.border};padding-top:0.5rem;margin-top:0.4rem;font-size:0.72rem;color:#64748b;">
            <span><i class="fas fa-utensils" style="margin-right:0.25rem;"></i>Food: ${fr}/5</span>
            <span><i class="far fa-clock" style="margin-right:0.25rem;"></i>${dt(f.createdAt)}</span>
          </div>
        </div>`;
    }).join("");
  } catch (e) {
    console.warn("Feedback load failed:", e.message);
  }
}

$("refreshFeedback").addEventListener("click", loadRiderFeedback);

// ===== INIT =====
async function initRider() {
  if (token()) {
    try {
      const { user } = await api("/auth/me");
      if (user.role === "rider") return enterRider(user);
      localStorage.removeItem(TOKEN_KEY);
    } catch { localStorage.removeItem(TOKEN_KEY); }
  }
  $("riderAuth").classList.remove("hidden");
  $("riderShell").classList.add("hidden");
}

initRider();