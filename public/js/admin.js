// ===== Admin Panel logic =====
const TOKEN_KEY = (() => {
  if (location.pathname.startsWith("/admin")) return "foodkart_admin_token";
  if (location.pathname.startsWith("/owner")) return "foodkart_owner_token";
  if (location.pathname.startsWith("/rider")) return "foodkart_rider_token";
  return "foodkart_customer_token";
})();

const $ = (id) => document.getElementById(id);

let allOrders = [];
let orderStatusFilter = "all";
let currentMenuRestaurantId = null;
let analyticsRange = "7d";
let charts = {};

function token() { return localStorage.getItem(TOKEN_KEY); }

function showToast(msg, duration = 2000) {
  const el = $("adminToast");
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

// ===== AUTH =====
async function initAdmin() {
  if (token()) {
    try {
      const { user } = await api("/auth/me");
      if (user.is_admin || user.role === "admin") return enterAdmin(user);
      localStorage.removeItem(TOKEN_KEY);
    } catch { localStorage.removeItem(TOKEN_KEY); }
  }
  $("adminAuth").classList.remove("hidden");
  $("adminShell").classList.add("hidden");
}

async function enterAdmin(user) {
  $("adminAuth").classList.add("hidden");
  $("adminShell").classList.remove("hidden");
  $("adminName").textContent = user.name || "Admin";

  try {
    const socket = window.io();
    socket.emit("join", user.id);
    socket.on("order:new", (payload) => {
      showToast(`🔔 New order ${payload.orderId} from ${payload.restaurantName}`, 3000);
      if (document.querySelector('[data-tab="orders"]').classList.contains("active")) loadOrders();
      if (document.querySelector('[data-tab="dashboard"]').classList.contains("active")) loadDashboard();
    });
  } catch {}

  await loadDashboard();
}

$("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("adminEmail").value.trim();
  const password = $("adminPassword").value;
  try {
    const res = await api("/auth/login", { method: "POST", body: { email, password } });
    if (!res.user.is_admin && res.user.role !== "admin") {
      showToast("Not an admin account", 2200);
      return;
    }
    localStorage.setItem(TOKEN_KEY, res.token);
    showToast("Welcome, Admin!");
    await enterAdmin(res.user);
  } catch (err) { showToast(err.message, 2200); }
});

$("adminLogout").addEventListener("click", () => {
  localStorage.removeItem(TOKEN_KEY);
  showToast("Logged out");
  setTimeout(() => location.reload(), 500);
});

// ===== TABS =====
document.querySelectorAll(".nav-item").forEach(btn => {
  btn.addEventListener("click", async () => {
    document.querySelectorAll(".nav-item").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    const tab = btn.dataset.tab;
    document.querySelectorAll(".admin-section").forEach(s => s.classList.add("hidden"));
    $("tab-" + tab).classList.remove("hidden");

    if (tab === "dashboard") await loadDashboard();
    else if (tab === "orders") await loadOrders();
    else if (tab === "restaurants") await loadRestaurants();
    else if (tab === "coupons") await loadCoupons();
    else if (tab === "users") await loadUsers();
    else if (tab === "analytics") await loadAnalytics();
  });
});

// ===== DASHBOARD =====
async function loadDashboard() {
  try {
    const stats = await api("/admin/stats");
    $("statsGrid").innerHTML = `
      <div class="stat-card"><div class="stat-icon red"><i class="fas fa-receipt"></i></div><div class="stat-value">${stats.orders}</div><div class="stat-label">Total Orders</div></div>
      <div class="stat-card"><div class="stat-icon green"><i class="fas fa-dollar-sign"></i></div><div class="stat-value">${money(stats.revenue)}</div><div class="stat-label">Revenue</div></div>
      <div class="stat-card"><div class="stat-icon blue"><i class="fas fa-store"></i></div><div class="stat-value">${stats.restaurants}</div><div class="stat-label">Restaurants</div></div>
      <div class="stat-card"><div class="stat-icon amber"><i class="fas fa-users"></i></div><div class="stat-value">${stats.users}</div><div class="stat-label">Customers</div></div>
    `;

    const max = Math.max(1, ...Object.values(stats.ordersByStatus));
    $("statusBreakdown").innerHTML = `
      <h3>Orders by status</h3>
      <div class="status-bars">
        ${Object.entries(stats.ordersByStatus).map(([s, c]) => `
          <div class="status-bar-row">
            <span class="label">${s.replace("ontheway", "on the way")}</span>
            <div class="status-bar-track"><div class="status-bar-fill" style="width:${(c / max) * 100}%"></div></div>
            <span class="status-bar-count">${c}</span>
          </div>
        `).join("")}
      </div>
    `;
  } catch (e) { showToast(e.message, 2200); }
}

$("refreshStatsBtn").addEventListener("click", loadDashboard);

// ===== ORDERS =====
const STATUS_FLOW = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
const STATUS_LABELS = {
  placed: "Placed", confirmed: "Confirmed", preparing: "Preparing",
  ontheway: "On the way", delivered: "Delivered"
};

async function loadOrders() {
  try {
    const q = orderStatusFilter === "all" ? "" : `?status=${orderStatusFilter}`;
    const { orders } = await api("/admin/orders" + q);
    allOrders = orders;
    renderOrders(orders);
  } catch (e) { showToast(e.message, 2200); }
}

function renderOrders(orders) {
  const el = $("adminOrdersList");
  if (orders.length === 0) {
    el.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:3rem; color:#64748b;">
      <i class="fas fa-receipt" style="font-size:2rem; opacity:0.4; margin-bottom:0.7rem; display:block;"></i>
      No orders found
    </div>`;
    return;
  }
  el.innerHTML = orders.map(o => {
    const currentIdx = STATUS_FLOW.indexOf(o.status);
    const nextStatuses = STATUS_FLOW.slice(currentIdx + 1);
    const payLabel = o.paymentStatus === "paid" ? "✅ Paid" : (o.payment === "cod" ? "💰 COD" : "⏳ Pending");
    return `
      <div class="order-admin-card" data-id="${o.id}">
        <div class="order-admin-top">
          <div>
            <strong>${o.restaurantName}</strong>
            <div class="order-admin-id">${o.id} • ${o.userEmail || "guest"}</div>
          </div>
          <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
            <span class="order-badge ${o.status}">${STATUS_LABELS[o.status]}</span>
            <span class="pay-badge ${o.paymentStatus === 'paid' ? 'paid' : 'pending'}">${payLabel}</span>
          </div>
        </div>
        <div class="order-admin-items">
          ${o.items.map(i => `${i.name} × ${i.quantity} <span style="color:#1e293b;font-weight:600;">${money(i.price * i.quantity)}</span>`).join("<br/>")}
        </div>
        <div class="order-admin-address">
          <strong>${o.address.name} · ${o.address.phone}</strong>
          ${o.address.address}
        </div>
        <div class="order-admin-meta">
          <span>${dt(o.createdAt)}</span>
          <strong>${money(o.grandTotal)}${o.discount > 0 ? ` <small style="color:#16a34a;">(-${money(o.discount)})</small>` : ""}</strong>
        </div>
        ${nextStatuses.length > 0 ? `
          <div class="order-status-actions">
            ${nextStatuses.map(s => `
              <button class="status-btn" data-order="${o.id}" data-status="${s}">
                ${s === nextStatuses[0] ? "✓ " : ""}${STATUS_LABELS[s]}${s === "confirmed" ? " (Approve)" : ""}
              </button>
            `).join("")}
          </div>
        ` : `<div class="order-status-actions"><button class="status-btn current" disabled>✓ Delivered</button></div>`}
      </div>
    `;
  }).join("");

  el.querySelectorAll(".status-btn[data-order]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/admin/orders/${btn.dataset.order}/status`, {
          method: "PATCH", body: { status: btn.dataset.status }
        });
        showToast(`Order updated → ${STATUS_LABELS[btn.dataset.status]}`);
        await loadOrders();
      } catch (e) { showToast(e.message, 2200); }
    });
  });
}

document.querySelectorAll(".filter-pill").forEach(pill => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    orderStatusFilter = pill.dataset.status;
    loadOrders();
  });
});

// ===== RESTAURANTS =====
async function loadRestaurants() {
  try {
    const { restaurants } = await api("/admin/restaurants");
    const el = $("adminRestaurantsList");
    el.innerHTML = restaurants.map(r => `
      <div class="admin-row">
        <div class="admin-row-img" style="background-image:url('${r.image || ""}');"></div>
        <div class="admin-row-info">
          <strong>${r.name}</strong>
          <small>${r.cuisines.join(", ")} • ⭐ ${r.rating} • ${r.menuCount} menu items${r.ownerId ? " • 🏪 owner-owned" : ""}</small>
        </div>
        <div class="admin-row-actions">
          <button class="row-btn primary" data-menu="${r.id}"><i class="fas fa-list"></i> Menu</button>
          <button class="row-btn" data-edit="${r.id}"><i class="fas fa-pen"></i> Edit</button>
          <button class="row-btn danger" data-delete="${r.id}"><i class="fas fa-trash"></i> Delete</button>
        </div>
      </div>
    `).join("");

    el.querySelectorAll("[data-menu]").forEach(b => {
      b.addEventListener("click", () => openMenuModal(Number(b.dataset.menu)));
    });
    el.querySelectorAll("[data-edit]").forEach(b => {
      b.addEventListener("click", () => {
        const rest = restaurants.find(r => r.id === Number(b.dataset.edit));
        openRestaurantModal(rest);
      });
    });
    el.querySelectorAll("[data-delete]").forEach(b => {
      b.addEventListener("click", async () => {
        if (!confirm("Delete this restaurant and all its menu items?")) return;
        try {
          await api(`/admin/restaurants/${b.dataset.delete}`, { method: "DELETE" });
          showToast("Restaurant deleted");
          await loadRestaurants();
        } catch (e) { showToast(e.message, 2200); }
      });
    });
  } catch (e) { showToast(e.message, 2200); }
}

// ===== RESTAURANT MODAL =====
function openRestaurantModal(rest = null) {
  $("restaurantModalTitle").textContent = rest ? "Edit Restaurant" : "Add Restaurant";
  $("restId").value = rest ? rest.id : "";
  $("restName").value = rest ? rest.name : "";
  $("restCuisines").value = rest ? rest.cuisines.join(", ") : "";
  $("restRating").value = rest ? rest.rating : 4.5;
  $("restFee").value = rest ? rest.deliveryFee : 2.99;
  $("restTime").value = rest ? rest.deliveryTime : "25-35 min";
  $("restLat").value = rest ? rest.lat : 19.0760;
  $("restLng").value = rest ? rest.lng : 72.8777;
  $("restImage").value = rest ? rest.image : "";
  $("restOfferText").value = rest ? rest.offerText : "";
  $("restVeg").checked = rest ? rest.isVeg : false;
  $("restOffer").checked = rest ? rest.hasOffer : false;
  $("restFast").checked = rest ? rest.fastDelivery : false;
  $("restBudget").checked = rest ? rest.budgetFriendly : false;
  $("restaurantModalOverlay").classList.add("open");
}

function closeRestaurantModal() { $("restaurantModalOverlay").classList.remove("open"); }
$("closeRestaurantModal").addEventListener("click", closeRestaurantModal);
$("cancelRestBtn").addEventListener("click", closeRestaurantModal);
$("addRestaurantBtn").addEventListener("click", () => openRestaurantModal(null));

$("restaurantForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("restId").value;
  const payload = {
    name: $("restName").value.trim(),
    cuisines: $("restCuisines").value.split(",").map(c => c.trim()).filter(Boolean),
    rating: Number($("restRating").value),
    deliveryFee: Number($("restFee").value),
    deliveryTime: $("restTime").value.trim(),
    lat: Number($("restLat").value),
    lng: Number($("restLng").value),
    image: $("restImage").value.trim(),
    offerText: $("restOfferText").value.trim(),
    isVeg: $("restVeg").checked,
    hasOffer: $("restOffer").checked,
    fastDelivery: $("restFast").checked,
    budgetFriendly: $("restBudget").checked
  };
  try {
    if (id) {
      await api(`/admin/restaurants/${id}`, { method: "PUT", body: payload });
      showToast("Restaurant updated");
    } else {
      await api("/admin/restaurants", { method: "POST", body: payload });
      showToast("Restaurant added");
    }
    closeRestaurantModal();
    await loadRestaurants();
  } catch (err) { showToast(err.message, 2200); }
});

// ===== MENU MODAL =====
async function openMenuModal(restaurantId) {
  currentMenuRestaurantId = restaurantId;
  try {
    const { restaurant, menu } = await api(`/admin/restaurants/${restaurantId}/menu`);
    $("menuModalTitle").textContent = `Menu — ${restaurant.name}`;
    renderMenuItems(menu);
    $("menuModalOverlay").classList.add("open");
  } catch (e) { showToast(e.message, 2200); }
}

function renderMenuItems(menu) {
  const el = $("menuItemsList");
  if (menu.length === 0) {
    el.innerHTML = `<div style="text-align:center; color:#94a3b8; padding:1rem;">No menu items yet.</div>`;
    return;
  }
  el.innerHTML = menu.map(m => `
    <div class="menu-manage-item">
      <div>
        <strong>${m.name}</strong>
        <small>${m.type}</small>
        <strong style="margin-left:0.6rem;">${money(m.price)}</strong>
      </div>
      <div class="menu-item-actions">
        <button class="row-btn" data-edit-item="${m.id}"><i class="fas fa-pen"></i></button>
        <button class="row-btn danger" data-del-item="${m.id}"><i class="fas fa-trash"></i></button>
      </div>
    </div>
  `).join("");

  el.querySelectorAll("[data-del-item]").forEach(b => {
    b.addEventListener("click", async () => {
      if (!confirm("Delete this item?")) return;
      try {
        await api(`/admin/menu/${b.dataset.delItem}`, { method: "DELETE" });
        showToast("Item deleted");
        await refreshMenuModal();
      } catch (e) { showToast(e.message, 2000); }
    });
  });
  el.querySelectorAll("[data-edit-item]").forEach(b => {
    b.addEventListener("click", async () => {
      const item = menu.find(m => m.id === Number(b.dataset.editItem));
      if (!item) return;
      const name = prompt("Item name", item.name);
      if (name === null) return;
      const price = prompt("Price ($)", item.price);
      if (price === null) return;
      const type = confirm("Is this item Veg? (OK = Veg, Cancel = Non-veg)") ? "Veg" : "Non-veg";
      try {
        await api(`/admin/menu/${item.id}`, {
          method: "PUT", body: { name, price: Number(price), type }
        });
        showToast("Item updated");
        await refreshMenuModal();
      } catch (e) { showToast(e.message, 2000); }
    });
  });
}

async function refreshMenuModal() {
  if (!currentMenuRestaurantId) return;
  const { restaurant, menu } = await api(`/admin/restaurants/${currentMenuRestaurantId}/menu`);
  $("menuModalTitle").textContent = `Menu — ${restaurant.name}`;
  renderMenuItems(menu);
}

$("menuItemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentMenuRestaurantId) return;
  const name = $("menuItemName").value.trim();
  const price = Number($("menuItemPrice").value);
  const type = $("menuItemType").value;
  try {
    await api(`/admin/restaurants/${currentMenuRestaurantId}/menu`, {
      method: "POST", body: { name, price, type }
    });
    showToast("Item added");
    $("menuItemName").value = "";
    $("menuItemPrice").value = "";
    await refreshMenuModal();
  } catch (err) { showToast(err.message, 2200); }
});

$("closeMenuModal").addEventListener("click", () => {
  $("menuModalOverlay").classList.remove("open");
  currentMenuRestaurantId = null;
});

// ===== COUPONS =====
async function loadCoupons() {
  try {
    const { coupons } = await api("/admin/coupons");
    const el = $("adminCouponsList");
    if (coupons.length === 0) {
      el.innerHTML = `<div style="text-align:center;padding:2rem;color:#64748b;">No coupons yet</div>`;
      return;
    }
    el.innerHTML = coupons.map(c => `
      <div class="admin-row">
        <div class="admin-row-info">
          <strong>${c.code}</strong>
          <small>${c.type === "percent" ? c.value + "% off" : "$" + c.value + " off"} · min $${c.minOrder}${c.maxDiscount ? " · max $" + c.maxDiscount : ""} · ${c.active ? "✅ active" : "⛔ inactive"}</small>
        </div>
        <div class="admin-row-actions">
          <button class="row-btn ${c.active ? '' : 'primary'}" data-toggle="${c.id}" data-active="${c.active ? '0' : '1'}">
            ${c.active ? "Deactivate" : "Activate"}
          </button>
          <button class="row-btn danger" data-del-coupon="${c.id}"><i class="fas fa-trash"></i></button>
        </div>
      </div>
    `).join("");

    el.querySelectorAll("[data-toggle]").forEach(b => {
      b.addEventListener("click", async () => {
        try {
          await api(`/admin/coupons/${b.dataset.toggle}`, {
            method: "PATCH", body: { active: b.dataset.active === "1" }
          });
          await loadCoupons();
        } catch (e) { showToast(e.message, 2000); }
      });
    });
    el.querySelectorAll("[data-del-coupon]").forEach(b => {
      b.addEventListener("click", async () => {
        if (!confirm("Delete coupon?")) return;
        try {
          await api(`/admin/coupons/${b.dataset.delCoupon}`, { method: "DELETE" });
          showToast("Coupon deleted");
          await loadCoupons();
        } catch (e) { showToast(e.message, 2000); }
      });
    });
  } catch (e) { showToast(e.message, 2000); }
}

$("addCouponBtn").addEventListener("click", () => $("couponModalOverlay").classList.add("open"));
$("closeCouponModal").addEventListener("click", () => $("couponModalOverlay").classList.remove("open"));
$("cancelCoupon").addEventListener("click", () => $("couponModalOverlay").classList.remove("open"));

$("couponForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  try {
    await api("/admin/coupons", {
      method: "POST",
      body: {
        code: $("cCode").value.trim(),
        type: $("cType").value,
        value: Number($("cValue").value),
        minOrder: Number($("cMin").value),
        maxDiscount: $("cMax").value ? Number($("cMax").value) : null
      }
    });
    showToast("Coupon created");
    $("couponModalOverlay").classList.remove("open");
    $("couponForm").reset();
    await loadCoupons();
  } catch (err) { showToast(err.message, 2200); }
});

// ===== USERS =====
async function loadUsers() {
  try {
    const { users } = await api("/admin/users");
    const el = $("adminUsersList");
    el.innerHTML = users.map(u => `
      <div class="admin-row">
        <div class="admin-row-img" style="background:#f1f5f9; display:grid; place-items:center; color:#94a3b8;">
          <i class="fas fa-user" style="font-size:1.2rem;"></i>
        </div>
        <div class="admin-row-info">
          <strong>${u.name} ${u.isAdmin ? '👑' : (u.role === "owner" ? '🏪' : (u.role === "rider" ? '🛵' : ''))}</strong>
          <small>${u.email} · ${u.phone || "no phone"} · ${u.role || "customer"} · joined ${dt(u.createdAt)}</small>
        </div>
      </div>
    `).join("");
  } catch (e) { showToast(e.message, 2200); }
}

// ===== ANALYTICS =====
async function loadAnalytics() {
  try {
    const data = await api("/admin/analytics?range=" + analyticsRange);

    const k = data.kpis;
    $("analyticsKpis").innerHTML = `
      <div class="stat-card">
        <div class="stat-icon green"><i class="fas fa-dollar-sign"></i></div>
        <div class="stat-value">${money(k.totalRevenue)}</div>
        <div class="stat-label">Total Revenue</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon blue"><i class="fas fa-chart-line"></i></div>
        <div class="stat-value">${money(k.avgOrderValue)}</div>
        <div class="stat-label">Avg Order Value</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon red"><i class="fas fa-receipt"></i></div>
        <div class="stat-value">${k.totalOrders}</div>
        <div class="stat-label">Total Orders</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon amber"><i class="fas fa-users"></i></div>
        <div class="stat-value">${k.totalCustomers}</div>
        <div class="stat-label">Customers</div>
      </div>
      <div class="stat-card">
        <div class="stat-icon green"><i class="fas fa-check-circle"></i></div>
        <div class="stat-value">${k.completionRate}%</div>
        <div class="stat-label">Completion Rate</div>
      </div>
    `;

    const labels = data.dailyOrders.map(d => d.day.slice(5));

    renderChart("chartRevenue", "line", labels, [{
      label: "Revenue ($)",
      data: data.dailyOrders.map(d => d.revenue),
      borderColor: "#16a34a",
      backgroundColor: "rgba(22,163,74,0.12)",
      tension: 0.35, fill: true, borderWidth: 2, pointRadius: 3
    }]);

    renderChart("chartOrders", "bar", labels, [{
      label: "Orders",
      data: data.dailyOrders.map(d => d.orders),
      backgroundColor: "#e23744",
      borderRadius: 6
    }]);

    renderChart("chartPayment", "doughnut",
      data.paymentMix.map(p => p.method.toUpperCase()),
      [{
        data: data.paymentMix.map(p => p.count),
        backgroundColor: ["#fc8019", "#e23744", "#2563eb", "#16a34a"],
        borderWidth: 0
      }],
      { plugins: { legend: { position: "bottom" } } }
    );

    const statusLabels = ["Placed", "Confirmed", "Preparing", "On the way", "Delivered"];
    const statusKeys = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
    renderChart("chartStatus", "bar",
      statusLabels,
      [{
        label: "Orders",
        data: statusKeys.map(k => data.statusMap[k] || 0),
        backgroundColor: ["#3b82f6", "#f59e0b", "#f97316", "#10b981", "#16a34a"],
        borderRadius: 6
      }],
      { indexAxis: "y" }
    );

    renderChart("chartTopItems", "bar",
      data.topItems.map(t => t.name),
      [{
        label: "Qty Sold",
        data: data.topItems.map(t => t.qty),
        backgroundColor: "#fc8019",
        borderRadius: 6
      }],
      { indexAxis: "y" }
    );

    const topRestEl = $("topRestaurantsList");
    if (!data.topRestaurants.length) {
      topRestEl.innerHTML = `<p style="color:#94a3b8;font-size:0.82rem;">No restaurant data yet.</p>`;
    } else {
      topRestEl.innerHTML = data.topRestaurants.map(r => `
        <div class="top-rest-row">
          <div>
            <div class="name">${r.name}</div>
            <div class="meta">${r.orders} order${r.orders !== 1 ? "s" : ""}</div>
          </div>
          <div class="rev">${money(r.revenue)}</div>
        </div>
      `).join("");
    }
  } catch (e) { showToast(e.message, 2200); }
}

function renderChart(canvasId, type, labels, datasets, extraOptions = {}) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  if (charts[canvasId]) charts[canvasId].destroy();

  charts[canvasId] = new Chart(ctx, {
    type,
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: type === "doughnut", position: "bottom" },
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const val = ctx.parsed.y !== undefined ? ctx.parsed.y : ctx.parsed;
              return `${ctx.dataset.label || ctx.label}: ${typeof val === "number" ? val.toFixed(2) : val}`;
            }
          }
        }
      },
      scales: type === "doughnut" || type === "pie" ? {} : {
        y: { beginAtZero: true, grid: { color: "#eef2f6" } },
        x: { grid: { display: false } }
      },
      ...extraOptions
    }
  });
}

if ($("analyticsRange")) {
  $("analyticsRange").addEventListener("change", (e) => {
    analyticsRange = e.target.value;
    loadAnalytics();
  });
}
if ($("refreshAnalyticsBtn")) {
  $("refreshAnalyticsBtn").addEventListener("click", loadAnalytics);
}

// close modals on overlay click
["restaurantModalOverlay", "menuModalOverlay", "couponModalOverlay"].forEach(id => {
  const ov = $(id);
  if (ov) ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.remove("open"); });
});

initAdmin();