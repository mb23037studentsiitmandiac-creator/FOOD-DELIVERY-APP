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
    // Pass expectedRole: "rider" so backend enforces rider role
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
    const { orders } = await api("/riders/orders");
    assignedOrders = orders || [];
    renderAssignedOrders(assignedOrders);
  } catch (e) { showToast(e.message, 2200); }
}

const STATUS_FLOW = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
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
    const currentIdx = STATUS_FLOW.indexOf(o.status);
    const nextStatuses = STATUS_FLOW.slice(currentIdx + 1);
    return `
      <div class="order-admin-card">
        <div class="order-admin-top">
          <div>
            <strong>${o.restaurantName}</strong>
            <div class="order-admin-id">${o.id} • ${o.userEmail || "customer"}</div>
          </div>
          <span class="order-badge ${o.status}">${STATUS_LABELS[o.status]}</span>
        </div>
        <div class="order-admin-items">
          ${o.items.map(i => `${i.name} × ${i.quantity}`).join("<br/>")}
        </div>
        <div class="order-admin-address">
          <strong>${o.address.name} · ${o.address.phone}</strong><br/>
          ${o.address.address}
        </div>
        <div class="order-admin-meta">
          <span>${dt(o.createdAt)}</span>
          <strong>${money(o.grandTotal)}</strong>
        </div>
        <div class="order-status-actions">
          ${nextStatuses.map(s => `
            <button class="status-btn" data-order="${o.id}" data-status="${s}">
              ${s === nextStatuses[0] ? "✓ " : ""}${STATUS_LABELS[s]}
            </button>
          `).join("")}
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
        <span class="order-badge ${o.status}">${STATUS_LABELS[o.status]}</span>
      </div>
      <div class="order-admin-items">
        ${o.items.map(i => `${i.name} × ${i.quantity}`).join("<br/>")}
      </div>
      <div class="order-admin-address">
        <strong>${o.address.name} · ${o.address.phone}</strong><br/>
        ${o.address.address}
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
        showToast("Order accepted!");
        await Promise.all([loadAssignedOrders(), loadAvailableOrders()]);
      } catch (e) { showToast(e.message, 2200); }
    });
  });
}

// ===== FEEDBACK =====
async function loadRiderFeedback() {
  try {
    const { feedback, stats } = await api("/riders/feedback");
    const statsEl = $("riderFeedbackStats");
    if (statsEl) {
      statsEl.innerHTML = `
        <div class="stat-card">
          <div class="stat-icon blue"><i class="fas fa-star"></i></div>
          <div class="stat-value">${stats?.avgRating ?? "0.0"}</div>
          <div class="stat-label">Avg Rating</div>
        </div>
        <div class="stat-card">
          <div class="stat-icon green"><i class="fas fa-thumbs-up"></i></div>
          <div class="stat-value">${stats?.total ?? 0}</div>
          <div class="stat-label">Total Reviews</div>
        </div>`;
    }
    const listEl = $("riderFeedbackList");
    if (listEl) {
      if (!feedback || feedback.length === 0) {
        listEl.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:2rem;color:#64748b;">No feedback yet</div>`;
      } else {
        listEl.innerHTML = feedback.map(f => `
          <div class="order-admin-card">
            <div class="order-admin-top">
              <strong>${f.restaurantName || "Order"}</strong>
              <span>${"★".repeat(f.rider_rating)}${"☆".repeat(5 - f.rider_rating)}</span>
            </div>
            <p style="font-size:0.85rem;color:#475569;">${f.comment || "(no comment)"}</p>
            <div class="order-admin-meta"><span>${dt(f.created_at * 1000)}</span></div>
          </div>`).join("");
      }
    }
  } catch (e) { /* ignore if endpoint not implemented */ }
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