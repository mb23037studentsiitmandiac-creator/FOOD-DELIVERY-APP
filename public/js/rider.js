// ===== Rider Panel logic =====
const TOKEN_KEY = "foodkart_rider_token";
const $ = (id) => document.getElementById(id);

let currentRider = null;
let gpsWatchId = null;
let isOnline = true;
let socket = null;

function token() { return localStorage.getItem(TOKEN_KEY); }

function showToast(msg, d = 2000) {
  const el = $("adminToast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), d);
}

async function api(path, { method = "GET", body } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token()) headers.Authorization = "Bearer " + token();
  const res = await fetch("/api" + path, {
    method, headers, body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error((data && data.error) || `Error ${res.status}`);
  return data;
}

const money = (n) => `$${Number(n).toFixed(2)}`;
const dt = (ms) => new Date(ms).toLocaleString();

// ===== HELPER: resize + convert image to data URL =====
function fileToDataUrl(file, maxSize = 240) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width, h = img.height;
        if (w > h) { if (w > maxSize) { h = h * maxSize / w; w = maxSize; } }
        else { if (h > maxSize) { w = w * maxSize / h; h = maxSize; } }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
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
  $("riderAuthHint").style.display = "block";
});
$("tabRiderSignup").addEventListener("click", () => {
  $("tabRiderSignup").style.background = "#e23744";
  $("tabRiderSignup").style.color = "#fff";
  $("tabRiderLogin").style.background = "transparent";
  $("tabRiderLogin").style.color = "#64748b";
  $("riderSignupForm").classList.remove("hidden");
  $("riderLoginForm").classList.add("hidden");
  $("riderAuthHint").style.display = "none";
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
  try {
    const res = await api("/auth/login", {
      method: "POST",
      body: { email: $("riderEmail").value.trim(), password: $("riderPassword").value }
    });
    if (res.user.role !== "rider") {
      showToast("Not a rider account", 2200);
      return;
    }
    localStorage.setItem(TOKEN_KEY, res.token);
    showToast("Welcome, Rider!");
    await enterRider(res.user);
  } catch (err) {
    showToast(err.message, 2200);
  }
});

// ===== SIGNUP =====
$("riderSignupForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = $("riderSignupName").value.trim();
  const email = $("riderSignupEmail").value.trim();
  const phone = $("riderSignupPhone").value.trim();
  const password = $("riderSignupPassword").value;
  const vehicleType = $("riderSignupVehicle").value;
  const vehicleNumber = $("riderSignupVehicleNumber").value.trim();

  const photoFile = $("riderSignupPhoto").files[0];
  if (!photoFile) return showToast("Please upload a profile photo", 2200);

  let profileImage = null;
  try {
    profileImage = await fileToDataUrl(photoFile);
  } catch {
    return showToast("Failed to process photo", 2200);
  }

  if (name.length < 2) return showToast("Enter full name", 2000);
  if (!/^\S+@\S+\.\S+$/.test(email)) return showToast("Enter valid email", 2000);
  if (password.length < 6) return showToast("Password must be at least 6 chars", 2000);

  try {
    const res = await api("/auth/signup", {
      method: "POST",
      body: { name, email, phone, password, role: "rider", vehicleType, vehicleNumber, profileImage }
    });
    localStorage.setItem(TOKEN_KEY, res.token);
    showToast("Account created! Welcome, Rider!");
    await enterRider(res.user);
  } catch (err) {
    showToast(err.message, 2200);
  }
});

// ===== ENTER RIDER PANEL =====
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

async function enterRider(user) {
  currentRider = user;
  $("riderAuth").classList.add("hidden");
  $("riderShell").classList.remove("hidden");
  $("riderName").textContent = user.name || "Rider";
  const vt = user.vehicle_type || "Bike";
  const vn = user.vehicle_number ? ` · ${user.vehicle_number}` : "";
  $("riderVehicle").textContent = `${vt}${vn}`;

  const avatarEl = $("riderAvatar");
  if (avatarEl && user.profile_image) {
    avatarEl.style.backgroundImage = `url('${user.profile_image}')`;
    avatarEl.innerHTML = "";
  }

  try {
    socket = window.io();
    socket.emit("join", user.id);

    socket.on("order:status", () => loadOrders());

    socket.on("order:available", (payload) => {
      if (isOnline) {
        showToast(`🔔 New order from ${payload.restaurantName}!`, 3000);
        loadOrders();
      }
    });

    socket.on("riders:count", (c) => {
      $("ridersOnlineCount").textContent = `${c} rider${c === 1 ? "" : "s"} online`;
    });

    goOnline();
  } catch (err) { console.error(err); }

  await loadOrders();
}

function goOnline() {
  isOnline = true;
  $("onlineToggle").style.background = "#dcfce7";
  $("onlineToggle").style.color = "#15803d";
  $("onlineToggle").style.borderColor = "#16a34a";
  $("onlineToggle").innerHTML = '<i class="fas fa-circle" style="font-size:0.6rem;"></i> Online';
  if (socket) socket.emit("rider:online", currentRider.id);
}

function goOffline() {
  isOnline = false;
  $("onlineToggle").style.background = "#f1f5f9";
  $("onlineToggle").style.color = "#64748b";
  $("onlineToggle").style.borderColor = "#cbd5e1";
  $("onlineToggle").innerHTML = '<i class="fas fa-circle" style="font-size:0.6rem;"></i> Offline';
  if (socket) socket.emit("rider:offline");
}

$("onlineToggle").addEventListener("click", () => {
  if (isOnline) goOffline(); else goOnline();
});

$("riderLogout").addEventListener("click", () => {
  goOffline();
  localStorage.removeItem(TOKEN_KEY);
  stopGpsTracking();
  location.reload();
});

document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".admin-section").forEach(s => s.classList.add("hidden"));
    $("tab-" + btn.dataset.tab).classList.remove("hidden");
    if (btn.dataset.tab === "feedback") loadFeedback();
  });
});

async function loadOrders() {
  try {
    const { assigned, available } = await api("/riders/orders");
    renderAssigned(assigned);
    renderAvailable(available);
    if (assigned.length > 0) startGpsTracking(assigned[0].id);
    else stopGpsTracking();
  } catch (e) {
    showToast(e.message, 2200);
  }
}

function renderAssigned(orders) {
  const el = $("assignedOrders");
  if (!orders.length) {
    el.innerHTML = `<div style="padding:2rem;color:#64748b;text-align:center;grid-column:1/-1;font-size:0.9rem;">
      No active deliveries. Accept an order from the "Available Orders" tab.
    </div>`;
    return;
  }

  el.innerHTML = orders.map(o => `
    <div class="order-admin-card">
      <div class="order-admin-top">
        <div>
          <strong>${o.restaurantName}</strong>
          <div class="order-admin-id">${o.id} • ${o.userEmail}</div>
        </div>
        <span class="order-badge ${o.status}">${o.status}</span>
      </div>

      <div class="order-admin-items">
        ${o.items.map(i => `${i.name} × ${i.quantity}`).join(", ")}
      </div>

      <div class="order-admin-address">
        <strong>📍 Drop: ${o.address.name} · ${o.address.phone}</strong>
        ${o.address.address}
      </div>

      <div class="order-admin-meta">
        <span>${dt(o.createdAt)}</span>
        <strong>${money(o.grandTotal)}</strong>
      </div>

      <div class="order-status-actions">
        ${o.status !== "ontheway" ? `<button class="status-btn" data-order="${o.id}" data-status="ontheway"><i class="fas fa-motorcycle"></i> Picked Up / On the Way</button>` : ""}
        ${o.status !== "delivered" ? `<button class="status-btn" data-order="${o.id}" data-status="delivered"><i class="fas fa-check"></i> Delivered</button>` : ""}
      </div>
    </div>
  `).join("");

  el.querySelectorAll(".status-btn[data-order]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/riders/orders/${btn.dataset.order}/status`, {
          method: "PATCH", body: { status: btn.dataset.status }
        });
        showToast(`Order marked as ${btn.dataset.status}`);
        await loadOrders();
      } catch (e) { showToast(e.message, 2200); }
    });
  });
}

function renderAvailable(orders) {
  const el = $("availableOrders");
  if (!orders.length) {
    el.innerHTML = `<div style="padding:2rem;color:#64748b;text-align:center;grid-column:1/-1;font-size:0.9rem;">
      No available orders right now.
    </div>`;
    return;
  }

  el.innerHTML = orders.map(o => `
    <div class="order-admin-card">
      <div class="order-admin-top">
        <div>
          <strong>${o.restaurantName}</strong>
          <div class="order-admin-id">${o.id} • ${o.userEmail}</div>
        </div>
        <span class="order-badge ${o.status}">${o.status}</span>
      </div>

      <div class="order-admin-address">
        <strong>📍 Drop: ${o.address.name} · ${o.address.phone}</strong>
        ${o.address.address}
      </div>

      <div class="order-admin-meta">
        <span>${dt(o.createdAt)}</span>
        <strong>${money(o.grandTotal)}</strong>
      </div>

      <div class="order-status-actions">
        <button class="status-btn" data-accept="${o.id}">
          <i class="fas fa-hand-paper"></i> Accept Order
        </button>
      </div>
    </div>
  `).join("");

  el.querySelectorAll("[data-accept]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/riders/orders/${btn.dataset.accept}/accept`, { method: "POST" });
        showToast("Order accepted! Go to My Deliveries.");
        await loadOrders();
        document.querySelector('.nav-item[data-tab="assigned"]').click();
      } catch (e) {
        showToast(e.message, 2500);
        await loadOrders();
      }
    });
  });
}

// ===== LOAD FEEDBACK =====
async function loadFeedback() {
  try {
    const { feedback, averageRiderRating, totalFeedback } = await api("/riders/feedback");
    renderFeedbackStats(totalFeedback, averageRiderRating);
    renderFeedbackList(feedback);
  } catch (e) {
    showToast(e.message || "Failed to load feedback", 2200);
  }
}

function renderFeedbackStats(total, avg) {
  $("riderFeedbackStats").innerHTML = `
    <div class="stat-card">
      <div class="stat-icon amber"><i class="fas fa-star"></i></div>
      <div class="stat-value">${avg ? avg.toFixed(1) : "—"}</div>
      <div class="stat-label">Average Rider Rating</div>
    </div>
    <div class="stat-card">
      <div class="stat-icon blue"><i class="fas fa-comments"></i></div>
      <div class="stat-value">${total}</div>
      <div class="stat-label">Total Feedbacks</div>
    </div>
  `;
}

function renderFeedbackList(feedback) {
  const el = $("riderFeedbackList");
  if (!feedback.length) {
    el.innerHTML = `<div style="padding:2rem;color:#64748b;text-align:center;grid-column:1/-1;font-size:0.9rem;">
      No feedback yet. Complete a delivery to start receiving ratings!
    </div>`;
    return;
  }

  el.innerHTML = feedback.map(f => `
    <div class="order-admin-card">
      <div class="order-admin-top">
        <div>
          <strong>${f.customerName}</strong>
          <div class="order-admin-id">${f.orderId} • ${f.customerEmail}</div>
        </div>
        <span class="order-badge delivered">${f.riderRating} ★ Rider</span>
      </div>

      <div class="order-admin-items">
        <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
          <span>🍔 Food: <strong>${f.foodRating} ★</strong></span>
          <span>🛵 Rider: <strong>${f.riderRating} ★</strong></span>
        </div>
        <div style="margin-top:0.4rem;color:#334155;">📞 ${f.customerPhone || "—"}</div>
        <div style="margin-top:0.2rem;color:#64748b;font-size:0.75rem;">🏪 ${f.restaurantName}</div>
      </div>

      <div class="order-admin-address">
        <strong>💬 "${f.comment || "(no comment)"}"</strong>
      </div>

      <div class="order-admin-meta">
        <span>${new Date(f.createdAt).toLocaleString()}</span>
        <strong>${f.riderRating}.0 / 5.0</strong>
      </div>
    </div>
  `).join("");
}

$("refreshFeedback").addEventListener("click", loadFeedback);

// ===== LIVE GPS PUSH =====
function startGpsTracking(orderId) {
  if (!navigator.geolocation) return;
  if (gpsWatchId !== null) return;

  gpsWatchId = navigator.geolocation.watchPosition(
    async (pos) => {
      try {
        await api("/riders/location", {
          method: "POST",
          body: {
            orderId,
            lat: pos.coords.latitude,
            lng: pos.coords.longitude
          }
        });
      } catch {}
    },
    () => {},
    { enableHighAccuracy: true, maximumAge: 3000, timeout: 5000 }
  );
}

function stopGpsTracking() {
  if (gpsWatchId !== null) {
    navigator.geolocation.clearWatch(gpsWatchId);
    gpsWatchId = null;
  }
}

$("refreshAssigned").addEventListener("click", loadOrders);

initRider();