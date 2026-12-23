// ===== Owner Panel logic =====
const TOKEN_KEY = (() => {
  if (location.pathname.startsWith("/admin")) return "foodkart_admin_token";
  if (location.pathname.startsWith("/owner")) return "foodkart_owner_token";
  if (location.pathname.startsWith("/rider")) return "foodkart_rider_token";
  return "foodkart_customer_token";
})();

const $ = (id) => document.getElementById(id);

let myRestaurant = null;
let myMenu = [];
let myOrders = [];
let orderStatusFilter = "all";
let ownerAnalyticsRange = "7d";
let ownerCharts = {};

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

// ===== AUTH FLOW =====
async function initOwner() {
  if (token()) {
    try {
      const { user } = await api("/auth/me");
      if (user.role === "owner" || user.is_admin) return enterOwner(user);
      localStorage.removeItem(TOKEN_KEY);
    } catch { localStorage.removeItem(TOKEN_KEY); }
  }
  $("ownerAuth").classList.remove("hidden");
  $("ownerShell").classList.add("hidden");
}

async function enterOwner(user) {
  $("ownerAuth").classList.add("hidden");
  $("ownerShell").classList.remove("hidden");
  $("ownerName").textContent = user.name || "Owner";

  try {
    const data = await api("/owner/restaurant");
    myRestaurant = data.restaurant;
    myMenu = data.menu || [];
  } catch (e) { showToast(e.message); }

  try {
    const socket = window.io();
    socket.emit("join", user.id);
    socket.on("order:status", () => {
      if (document.querySelector('[data-tab="orders"]').classList.contains("active")) {
        loadOwnerOrders();
      }
    });
    socket.on("order:new", (payload) => {
      if (myRestaurant && payload.restaurantId === myRestaurant.id) {
        showToast(`🔔 New order ${payload.orderId} from ${payload.restaurantName}`, 3000);
        if (document.querySelector('[data-tab="orders"]').classList.contains("active")) {
          loadOwnerOrders();
        }
      }
    });
  } catch {}

  renderOverview();
  renderProfile();
  renderMenu();
}

$("ownerLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("ownerEmail").value.trim();
  const password = $("ownerPassword").value;
  try {
    // FIX: pass expectedRole: "owner" so backend allows owner login (no 403)
    const res = await api("/auth/login", {
      method: "POST",
      body: { email, password, expectedRole: "owner" }
    });
    if (res.user.role !== "owner" && !res.user.is_admin) {
      showToast("Not a restaurant owner account", 2200);
      return;
    }
    localStorage.setItem(TOKEN_KEY, res.token);
    showToast("Welcome back, Owner!");
    await enterOwner(res.user);
  } catch (err) { showToast(err.message, 2200); }
});

$("ownerLogout").addEventListener("click", () => {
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
    if (tab === "overview") { await loadOwnerData(); renderOverview(); }
    else if (tab === "profile") { await loadOwnerData(); renderProfile(); }
    else if (tab === "menu") { await loadOwnerData(); renderMenu(); }
    else if (tab === "orders") { await loadOwnerOrders(); }
    else if (tab === "reports") { await loadOwnerAnalytics(); }
  });
});

async function loadOwnerData() {
  try {
    const data = await api("/owner/restaurant");
    myRestaurant = data.restaurant;
    myMenu = data.menu || [];
  } catch {}
}

// ===== OVERVIEW =====
function renderOverview() {
  const el = $("ownerOverview");
  if (!myRestaurant) {
    el.innerHTML = `
      <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:2rem;text-align:center;">
        <i class="fas fa-store" style="font-size:2.5rem;color:#e23744;margin-bottom:1rem;"></i>
        <h2>You don't have a restaurant yet</h2>
        <p style="color:#64748b;margin:0.5rem 0 1.2rem;">Set up your restaurant to start receiving orders.</p>
        <button class="primary-btn" id="createRestBtn"><i class="fas fa-plus"></i> Create Restaurant</button>
      </div>`;
    $("createRestBtn").addEventListener("click", () => openRestModal(null));
    return;
  }
  el.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card"><div class="stat-icon red"><i class="fas fa-utensils"></i></div><div class="stat-value">${myMenu.length}</div><div class="stat-label">Menu Items</div></div>
      <div class="stat-card"><div class="stat-icon green"><i class="fas fa-receipt"></i></div><div class="stat-value">${myOrders.length}</div><div class="stat-label">Total Orders</div></div>
      <div class="stat-card"><div class="stat-icon blue"><i class="fas fa-star"></i></div><div class="stat-value">${myRestaurant.rating}</div><div class="stat-label">Rating</div></div>
      <div class="stat-card"><div class="stat-icon amber"><i class="fas fa-motorcycle"></i></div><div class="stat-value">${money(myRestaurant.deliveryFee)}</div><div class="stat-label">Delivery Fee</div></div>
    </div>
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:1.2rem;">
      <h3 style="margin-bottom:0.8rem;">${myRestaurant.name}</h3>
      <p style="color:#64748b;font-size:0.85rem;line-height:1.6;">
        ${myRestaurant.cuisines.join(" • ")}<br/>
        Delivery: ${myRestaurant.deliveryTime} · Fee: ${money(myRestaurant.deliveryFee)}
      </p>
    </div>`;
}

$("refreshOwnerStats").addEventListener("click", async () => {
  await loadOwnerData();
  await loadOwnerOrders();
  renderOverview();
});

// ===== PROFILE =====
function renderProfile() {
  const el = $("ownerRestaurantArea");
  if (!myRestaurant) {
    el.innerHTML = `<button class="primary-btn" id="createRestBtn2"><i class="fas fa-plus"></i> Create Restaurant</button>`;
    $("createRestBtn2").addEventListener("click", () => openRestModal(null));
    return;
  }
  el.innerHTML = `
    <div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:1.4rem;">
      <div style="display:flex;gap:1rem;align-items:center;flex-wrap:wrap;">
        <div style="width:80px;height:80px;border-radius:12px;background:url('${myRestaurant.image||""}') center/cover #f1f5f9;"></div>
        <div style="flex:1;min-width:200px;">
          <strong style="font-size:1.1rem;">${myRestaurant.name}</strong>
          <p style="color:#64748b;font-size:0.82rem;margin-top:0.3rem;">
            ${myRestaurant.cuisines.join(" • ")} · ⭐ ${myRestaurant.rating}
          </p>
        </div>
        <button class="primary-btn" id="editRestBtn"><i class="fas fa-pen"></i> Edit</button>
      </div>
    </div>`;
  $("editRestBtn").addEventListener("click", () => openRestModal(myRestaurant));
}

function openRestModal(rest) {
  $("ownerRestModalTitle").textContent = rest ? "Edit Restaurant" : "Create Restaurant";
  $("oRestName").value = rest ? rest.name : "";
  $("oRestCuisines").value = rest ? rest.cuisines.join(", ") : "";
  $("oRestFee").value = rest ? rest.deliveryFee : 2.99;
  $("oRestTime").value = rest ? rest.deliveryTime : "25-35 min";
  $("oRestLat").value = rest ? rest.lat : 19.0760;
  $("oRestLng").value = rest ? rest.lng : 72.8777;
  $("oRestImage").value = rest ? rest.image : "";
  $("oRestOfferText").value = rest ? rest.offerText : "";
  $("oRestVeg").checked = rest ? rest.isVeg : false;
  $("oRestOffer").checked = rest ? rest.hasOffer : false;
  $("oRestFast").checked = rest ? rest.fastDelivery : false;
  $("oRestBudget").checked = rest ? rest.budgetFriendly : false;
  $("ownerRestModalOverlay").classList.add("open");
}

function closeOwnerRestModal() { $("ownerRestModalOverlay").classList.remove("open"); }
$("closeOwnerRestModal").addEventListener("click", closeOwnerRestModal);
$("cancelOwnerRest").addEventListener("click", closeOwnerRestModal);

$("ownerRestForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    name: $("oRestName").value.trim(),
    cuisines: $("oRestCuisines").value.split(",").map(c => c.trim()).filter(Boolean),
    deliveryFee: Number($("oRestFee").value),
    deliveryTime: $("oRestTime").value.trim(),
    lat: Number($("oRestLat").value),
    lng: Number($("oRestLng").value),
    image: $("oRestImage").value.trim(),
    offerText: $("oRestOfferText").value.trim(),
    isVeg: $("oRestVeg").checked,
    hasOffer: $("oRestOffer").checked,
    fastDelivery: $("oRestFast").checked,
    budgetFriendly: $("oRestBudget").checked
  };
  try {
    if (myRestaurant) {
      await api("/owner/restaurant", { method: "PUT", body: payload });
      showToast("Restaurant updated");
    } else {
      await api("/owner/restaurant", { method: "POST", body: payload });
      showToast("Restaurant created");
    }
    closeOwnerRestModal();
    await loadOwnerData();
    renderProfile();
    renderOverview();
  } catch (err) { showToast(err.message, 2200); }
});

// ===== MENU =====
function renderMenu() {
  const el = $("ownerMenuArea");
  if (!myRestaurant) {
    el.innerHTML = `<p style="color:#64748b;">Create your restaurant first to add menu items.</p>`;
    return;
  }
  if (myMenu.length === 0) {
    el.innerHTML = `<div style="background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:2rem;text-align:center;color:#64748b;">
      No menu items yet. Click "Add Item" above.
    </div>`;
    return;
  }
  el.innerHTML = `<div class="restaurants-table">
    ${myMenu.map(m => `
      <div class="admin-row">
        <div class="admin-row-info">
          <strong>${m.name}</strong>
          <small>${m.type} · ${money(m.price)}</small>
        </div>
        <div class="admin-row-actions">
          <button class="row-btn" data-edit="${m.id}"><i class="fas fa-pen"></i></button>
          <button class="row-btn danger" data-del="${m.id}"><i class="fas fa-trash"></i></button>
        </div>
      </div>
    `).join("")}
  </div>`;

  el.querySelectorAll("[data-edit]").forEach(b => {
    b.addEventListener("click", () => {
      const item = myMenu.find(m => m.id === Number(b.dataset.edit));
      openMenuItemModal(item);
    });
  });
  el.querySelectorAll("[data-del]").forEach(b => {
    b.addEventListener("click", async () => {
      if (!confirm("Delete this item?")) return;
      try {
        await api(`/owner/menu/${b.dataset.del}`, { method: "DELETE" });
        showToast("Item deleted");
        await loadOwnerData();
        renderMenu();
      } catch (e) { showToast(e.message); }
    });
  });
}

$("openAddMenuBtn").addEventListener("click", () => {
  if (!myRestaurant) return showToast("Create your restaurant first");
  openMenuItemModal(null);
});

function openMenuItemModal(item) {
  $("ownerMenuModalTitle").textContent = item ? "Edit Item" : "Add Item";
  $("oMenuItemId").value = item ? item.id : "";
  $("oMenuName").value = item ? item.name : "";
  $("oMenuPrice").value = item ? item.price : "";
  $("oMenuType").value = item ? item.type : "Veg";
  $("ownerMenuModalOverlay").classList.add("open");
}
function closeOwnerMenuModal() { $("ownerMenuModalOverlay").classList.remove("open"); }
$("closeOwnerMenuModal").addEventListener("click", closeOwnerMenuModal);
$("cancelOwnerMenu").addEventListener("click", closeOwnerMenuModal);

$("ownerMenuItemForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const id = $("oMenuItemId").value;
  const payload = {
    name: $("oMenuName").value.trim(),
    price: Number($("oMenuPrice").value),
    type: $("oMenuType").value
  };
  try {
    if (id) {
      await api(`/owner/menu/${id}`, { method: "PUT", body: payload });
      showToast("Item updated");
    } else {
      await api("/owner/menu", { method: "POST", body: payload });
      showToast("Item added");
    }
    closeOwnerMenuModal();
    await loadOwnerData();
    renderMenu();
  } catch (err) { showToast(err.message, 2200); }
});

// ===== ORDERS =====
const STATUS_FLOW = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
const STATUS_LABELS = {
  placed: "Placed", confirmed: "Confirmed", preparing: "Preparing",
  ontheway: "On the way", delivered: "Delivered"
};

async function loadOwnerOrders() {
  try {
    const q = orderStatusFilter === "all" ? "" : `?status=${orderStatusFilter}`;
    const { orders } = await api("/owner/orders" + q);
    myOrders = orders;
    renderOwnerOrders(orders);
  } catch (e) { showToast(e.message); }
}

function renderOwnerOrders(orders) {
  const el = $("ownerOrdersList");
  if (orders.length === 0) {
    el.innerHTML = `<div style="grid-column:1/-1;text-align:center;padding:3rem;color:#64748b;">
      <i class="fas fa-receipt" style="font-size:2rem;opacity:0.4;margin-bottom:0.7rem;display:block;"></i>
      No orders yet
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
          </div>` : `<div class="order-status-actions"><button class="status-btn current" disabled>✓ Delivered</button></div>`}
      </div>`;
  }).join("");

  el.querySelectorAll(".status-btn[data-order]").forEach(btn => {
    btn.addEventListener("click", async () => {
      try {
        await api(`/owner/orders/${btn.dataset.order}/status`, {
          method: "PATCH", body: { status: btn.dataset.status }
        });
        showToast(`Order → ${STATUS_LABELS[btn.dataset.status]}`);
        await loadOwnerOrders();
      } catch (e) { showToast(e.message); }
    });
  });
}

document.querySelectorAll(".filter-pill").forEach(pill => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".filter-pill").forEach(p => p.classList.remove("active"));
    pill.classList.add("active");
    orderStatusFilter = pill.dataset.status;
    loadOwnerOrders();
  });
});

// ===== OWNER ANALYTICS =====
async function loadOwnerAnalytics() {
  try {
    const data = await api("/owner/analytics?range=" + ownerAnalyticsRange);
    const k = data.kpis;

    $("ownerAnalyticsKpis").innerHTML = `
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
        <div class="stat-icon amber"><i class="fas fa-check-circle"></i></div>
        <div class="stat-value">${k.completionRate}%</div>
        <div class="stat-label">Completion Rate</div>
      </div>
    `;

    renderOwnerChart("ownerChartRevenue", "line",
      data.dailyOrders.map(d => d.day.slice(5)),
      [{
        label: "Revenue ($)",
        data: data.dailyOrders.map(d => d.revenue),
        borderColor: "#16a34a",
        backgroundColor: "rgba(22,163,74,0.12)",
        tension: 0.35, fill: true, borderWidth: 2, pointRadius: 3
      }]
    );

    const statusLabels = ["Placed", "Confirmed", "Preparing", "On the way", "Delivered"];
    const statusKeys = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
    renderOwnerChart("ownerChartStatus", "doughnut",
      statusLabels,
      [{
        data: statusKeys.map(k => data.statusMap[k] || 0),
        backgroundColor: ["#3b82f6", "#f59e0b", "#f97316", "#10b981", "#16a34a"],
        borderWidth: 0
      }],
      { plugins: { legend: { position: "bottom" } } }
    );

    renderOwnerChart("ownerChartTopItems", "bar",
      data.topItems.map(t => t.name),
      [{
        label: "Qty Sold",
        data: data.topItems.map(t => t.qty),
        backgroundColor: "#fc8019",
        borderRadius: 6
      }],
      { indexAxis: "y" }
    );
  } catch (e) {
    showToast(e.message || "Failed to load analytics", 2200);
  }
}

function renderOwnerChart(canvasId, type, labels, datasets, extraOptions = {}) {
  const ctx = document.getElementById(canvasId);
  if (!ctx) return;
  if (ownerCharts[canvasId]) ownerCharts[canvasId].destroy();
  ownerCharts[canvasId] = new Chart(ctx, {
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

if ($("ownerAnalyticsRange")) {
  $("ownerAnalyticsRange").addEventListener("change", (e) => {
    ownerAnalyticsRange = e.target.value;
    loadOwnerAnalytics();
  });
}
if ($("refreshOwnerAnalytics")) {
  $("refreshOwnerAnalytics").addEventListener("click", loadOwnerAnalytics);
}

["ownerRestModalOverlay", "ownerMenuModalOverlay"].forEach(id => {
  const ov = $(id);
  if (ov) ov.addEventListener("click", (e) => { if (e.target === ov) ov.classList.remove("open"); });
});

initOwner();