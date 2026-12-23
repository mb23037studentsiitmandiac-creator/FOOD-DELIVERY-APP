// ===== GLOBAL STATE =====
let activeFilter = "all";
let searchQuery = "";
let currentRestaurant = null;
let currentUser = null;
let deliveryMapCtl = null;
let trackingMapCtl = null;
let pinnedLat = 19.0760;
let pinnedLng = 72.8777;
let trackingOrderId = null;
let trackingInterval = null;
let favoriteIds = new Set();
let appliedCoupon = null;
let pendingPayment = null;
let currentFeedbackOrderId = null;
let feedbackSubmitted = false;

// Explore Map state
let currentView = "list";
let exploreMap = null;
let exploreMarkers = {};
let exploreUserMarker = null;
let exploreCluster = null;
let activePinRestaurant = null;
let currentRestaurantList = [];
let maxDistanceKm = null;

// Dynamic Location state
let userLocationName = "Mumbai, 400001";
let userCity = "Mumbai";

const $ = (id) => document.getElementById(id);

const authScreen       = $("authScreen");
const appShell         = $("appShell");
const loginForm        = $("loginForm");
const signupForm       = $("signupForm");
const authTabs         = document.querySelectorAll(".auth-tab");
const restaurantGrid   = $("restaurantGrid");
const resultCount      = $("resultCount");
const sectionTitle     = $("sectionTitle");
const searchInput      = $("searchInput");
const filterRow        = $("filterRow");
const cartBadge        = $("cartBadge");
const cartBtn          = $("cartBtn");
const cartDrawer       = $("cartDrawer");
const cartOverlay      = $("cartOverlay");
const closeCartBtn     = $("closeCartBtn");
const cartItemsEl      = $("cartItems");
const itemTotalEl      = $("itemTotal");
const deliveryFeeEl    = $("deliveryFee");
const taxesEl          = $("taxes");
const grandTotalEl     = $("grandTotal");
const checkoutBtn      = $("checkoutBtn");
const modalOverlay     = $("modalOverlay");
const closeModalBtn    = $("closeModalBtn");
const checkoutOverlay  = $("checkoutOverlay");
const closeCheckoutBtn = $("closeCheckoutBtn");
const placeOrderBtn    = $("placeOrderBtn");
const ordersBtn        = $("ordersBtn");
const ordersDrawer     = $("ordersDrawer");
const ordersOverlay    = $("ordersOverlay");
const closeOrdersBtn   = $("closeOrdersBtn");
const ordersList       = $("ordersList");
const trackingOverlay  = $("trackingOverlay");
const closeTrackingBtn = $("closeTrackingBtn");
const userBtn          = $("userBtn");
const userDropdown     = $("userDropdown");
const userNameEl       = $("userName");
const userEmailEl      = $("userEmail");
const logoutBtn        = $("logoutBtn");
const viewOrdersBtn    = $("viewOrdersBtn");
const toastEl          = $("toast");

const formatPrice = (n) => `$${Number(n).toFixed(2)}`;

function showToast(msg, duration = 2200) {
  toastEl.textContent = msg;
  toastEl.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toastEl.classList.remove("show"), duration);
}

// ===== AUTH UI =====
function initAuthUI() {
  authTabs.forEach(tab => {
    tab.addEventListener("click", () => {
      authTabs.forEach(t => t.classList.remove("active"));
      tab.classList.add("active");
      if (tab.dataset.tab === "login") {
        loginForm.classList.remove("hidden");
        signupForm.classList.add("hidden");
      } else {
        loginForm.classList.add("hidden");
        signupForm.classList.remove("hidden");
      }
    });
  });
  $("goToSignup").addEventListener("click", (e) => { e.preventDefault(); authTabs[1].click(); });
  $("goToLogin").addEventListener("click", (e) => { e.preventDefault(); authTabs[0].click(); });

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const email = $("loginEmail").value.trim();
    const password = $("loginPassword").value;
    const res = await Auth.login(email, password);
    if (!res.ok) return showToast(res.error, 2500);

    // Block non-customer accounts from logging into the customer app
    if (res.user.role === "owner" || res.user.is_admin) {
      showToast("This account is registered as a Restaurant Owner. Redirecting to Owner Dashboard...", 2600);
      setTimeout(() => { location.href = "/owner.html"; }, 900);
      return;
    }
    if (res.user.role === "admin") {
      showToast("This account is an Admin. Redirecting to Admin Panel...", 2600);
      setTimeout(() => { location.href = "/admin.html"; }, 900);
      return;
    }
    if (res.user.role === "rider") {
      showToast("This account is registered as a Rider. Redirecting to Rider Dashboard...", 2600);
      setTimeout(() => { location.href = "/rider.html"; }, 900);
      return;
    }

    showToast(`Welcome back, ${res.user.name}!`);
    await enterApp(res.user);
  });

  signupForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = $("signupName").value.trim();
    const email = $("signupEmail").value.trim();
    const phone = $("signupPhone").value.trim();
    const password = $("signupPassword").value;
    const roleEl = document.querySelector('input[name="signupRole"]:checked');
    const role = roleEl ? roleEl.value : "customer";

    if (name.length < 2) return showToast("Please enter your full name", 2000);
    if (!/^\S+@\S+\.\S+$/.test(email)) return showToast("Please enter a valid email", 2000);
    if (password.length < 6) return showToast("Password must be at least 6 characters", 2000);

    const res = await Auth.signup({ name, email, phone, password, role });
    if (!res.ok) return showToast(res.error, 2500);

    showToast(`Account created! Welcome, ${res.user.name}!`);
    if (role === "owner") {
      setTimeout(() => { location.href = "/owner.html"; }, 600);
      return;
    }
    await enterApp(res.user);
  });
}

async function enterApp(user) {
  currentUser = user;
  authScreen.classList.add("hidden");
  appShell.classList.remove("hidden");
  userNameEl.textContent = user.name;
  userEmailEl.textContent = user.email;

  loadSavedLocation();

  const dropdown = $("userDropdown");
  dropdown.querySelectorAll(".dynamic-link").forEach(el => el.remove());

  if (user.role === "owner" || user.is_admin) {
    const btn = document.createElement("button");
    btn.className = "dynamic-link";
    btn.innerHTML = '<i class="fas fa-store"></i> Owner Dashboard';
    btn.onclick = () => location.href = "/owner.html";
    dropdown.insertBefore(btn, dropdown.querySelector("hr").nextSibling);
  }
  if (user.role === "rider") {
    const btn = document.createElement("button");
    btn.className = "dynamic-link";
    btn.innerHTML = '<i class="fas fa-motorcycle"></i> Rider Dashboard';
    btn.onclick = () => location.href = "/rider.html";
    dropdown.insertBefore(btn, dropdown.querySelector("hr").nextSibling);
  }
  if (user.is_admin || user.role === "admin") {
    const btn = document.createElement("button");
    btn.className = "dynamic-link";
    btn.innerHTML = '<i class="fas fa-user-shield"></i> Admin Panel';
    btn.onclick = () => location.href = "/admin.html";
    dropdown.insertBefore(btn, dropdown.querySelector("hr").nextSibling);
  }

  SocketClient.connect();

  SocketClient.onOrderStatus((payload) => {
    if (trackingOrderId === payload.orderId && trackingOverlay.classList.contains("open")) {
      updateTrackingUI(payload.orderId);
    }
    if (ordersDrawer.classList.contains("open")) renderOrders();
    showToast(`Order ${payload.orderId}: ${payload.status.toUpperCase()}`, 2500);
  });

  SocketClient.onRiderLocation((payload) => {
    if (payload.orderId === trackingOrderId && trackingMapCtl && trackingMapCtl.setRiderLocation) {
      trackingMapCtl.setRiderLocation(payload.lat, payload.lng);
    }
  });

  SocketClient.onOrderAssigned((payload) => {
    showToast(`🛵 ${payload.riderName} accepted your order!`, 3500);
    if (payload.orderId === trackingOrderId && trackingOverlay.classList.contains("open")) {
      updateTrackingUI(payload.orderId);
      const rc = document.getElementById("trackingRiderBlock");
      if (rc) {
        rc.innerHTML = `
          <div class="rider-info-block">
            <div class="rider-avatar" ${payload.riderImage ? `style="background-image:url('${payload.riderImage}')"` : ""}>
              ${payload.riderImage ? "" : '<i class="fas fa-motorcycle"></i>'}
            </div>
            <div style="flex:1;">
              <div style="font-size:0.72rem;color:#94a3b8;text-transform:uppercase;font-weight:600;letter-spacing:0.5px;">Your Delivery Partner</div>
              <strong style="font-size:0.9rem;color:#0f172a;">${payload.riderName}</strong>
            </div>
          </div>`;
      }
    }
    if (ordersDrawer.classList.contains("open")) renderOrders();
  });

  try {
    const { favorites } = await Api.getFavorites();
    favoriteIds = new Set(favorites);
  } catch {}

  await Promise.all([Cart.refresh(), refreshRestaurants()]);
  updateCartUI();
  renderOrders();

  if (currentView === "map") applyLocationToMaps();
}

function showAuth() {
  appShell.classList.add("hidden");
  authScreen.classList.remove("hidden");
}

// ===== RESTAURANTS =====
async function refreshRestaurants() {
  try {
    const { restaurants } = await Api.listRestaurants({ filter: activeFilter, q: searchQuery });
    let list = restaurants;
    if (activeFilter === "favorites") list = list.filter(r => favoriteIds.has(r.id));
    renderRestaurants(list);
  } catch (e) { showToast("Failed to load restaurants", 2000); }
}

function renderRestaurants(list) {
  currentRestaurantList = list;
  resultCount.textContent = `${list.length} restaurant${list.length !== 1 ? "s" : ""}`;

  if (currentView === "map") {
    if (exploreMap) renderMapPins(list);
  }

  if (list.length === 0) {
    restaurantGrid.innerHTML = `
      <div style="grid-column:1/-1; text-align:center; padding:3rem 1rem; color:#64748b;">
        <i class="fas fa-store-slash" style="font-size:2.5rem; opacity:0.4; margin-bottom:1rem; display:block;"></i>
        <p style="font-weight:600; color:#1e293b;">No restaurants found</p>
        <small>Try changing your filters or search term</small>
      </div>`;
    return;
  }

  restaurantGrid.innerHTML = list.map(r => {
    const isFav = favoriteIds.has(r.id);
    return `
      <div class="restaurant-card" data-id="${r.id}">
        <div class="card-img" style="background-image:url('${r.image || ""}');">
          ${r.hasOffer ? `<span class="offer-tag">${r.offerText}</span>` : ""}
          <span class="card-rating"><i class="fas fa-star"></i> ${r.rating}</span>
          <button class="fav-btn ${isFav ? "active" : ""}" data-fav="${r.id}" title="Favorite">
            <i class="fas fa-heart"></i>
          </button>
        </div>
        <div class="card-body">
          <div class="card-name">${r.name}</div>
          <div class="card-cuisine">${r.cuisines.join(" • ")}</div>
          <div class="card-meta">
            <span><i class="far fa-clock"></i> ${r.deliveryTime}</span>
            <span><i class="fas fa-motorcycle"></i> ${formatPrice(r.deliveryFee)}</span>
          </div>
        </div>
      </div>`;
  }).join("");

  restaurantGrid.querySelectorAll(".restaurant-card").forEach(card => {
    card.addEventListener("click", (e) => {
      if (e.target.closest(".fav-btn")) return;
      openMenuModal(Number(card.dataset.id));
    });
  });

  restaurantGrid.querySelectorAll(".fav-btn").forEach(btn => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const rid = Number(btn.dataset.fav);
      try {
        if (favoriteIds.has(rid)) {
          await Api.removeFavorite(rid);
          favoriteIds.delete(rid);
          btn.classList.remove("active");
          showToast("Removed from favorites", 1500);
        } else {
          await Api.addFavorite(rid);
          favoriteIds.add(rid);
          btn.classList.add("active");
          showToast("Added to favorites ❤️", 1500);
        }
        if (activeFilter === "favorites") refreshRestaurants();
      } catch (err) { showToast(err.message, 2000); }
    });
  });
}

// ===== EXPLORE MAP VIEW =====
function initExploreMap() {
  if (exploreMap) return;
  const mapEl = $("exploreMap");
  if (!mapEl) return;

  exploreMap = L.map("exploreMap").setView([pinnedLat, pinnedLng], 13);
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    attribution: "© OpenStreetMap contributors",
    maxZoom: 19
  }).addTo(exploreMap);

  if (window.L.markerClusterGroup) {
    exploreCluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 50,
      spiderfyOnMaxZoom: true
    });
    exploreMap.addLayer(exploreCluster);
  } else {
    exploreCluster = null;
  }

  exploreUserMarker = L.marker([pinnedLat, pinnedLng], {
    icon: L.divIcon({
      className: "user-map-pin",
      html: '<div class="user-map-pin"></div>',
      iconSize: [22, 22]
    })
  }).addTo(exploreMap).bindPopup("📍 Your delivery location");
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const toRad = (x) => x * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
            Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function renderMapPins(list) {
  if (!exploreMap) return;

  if (exploreCluster) exploreCluster.clearLayers();
  Object.values(exploreMarkers).forEach(m => {
    if (exploreCluster) exploreCluster.removeLayer(m);
    else exploreMap.removeLayer(m);
  });
  exploreMarkers = {};

  let filtered = list.filter(r => r.lat != null && r.lng != null);
  if (maxDistanceKm) {
    filtered = filtered.filter(r => {
      const d = haversineKm(pinnedLat, pinnedLng, r.lat, r.lng);
      return d <= maxDistanceKm;
    });
  }

  if (filtered.length === 0) {
    $("mapPreviewCard").classList.add("hidden");
    const carousel = $("mapCarousel");
    if (carousel) carousel.innerHTML = `<div style="padding:1rem;color:#64748b;font-size:0.82rem;background:#fff;border-radius:12px;">
      No restaurants within this distance. Try a larger range.
    </div>`;
    return;
  }

  filtered.forEach(r => {
    const pinHtml = `
      <div class="price-pin ${r.isOpen === false ? 'closed' : ''}" data-pin="${r.id}">
        <span class="pin-dot" style="background:${r.isOpen === false ? '#94a3b8' : '#16a34a'}"></span>
        ${formatPrice(r.deliveryFee)}
      </div>`;
    const icon = L.divIcon({
      className: "price-pin-wrapper",
      html: pinHtml,
      iconSize: [60, 26],
      iconAnchor: [30, 13]
    });
    const marker = L.marker([r.lat, r.lng], { icon });
    marker.on("click", () => openMapPreview(r.id));
    if (exploreCluster) exploreCluster.addLayer(marker);
    else marker.addTo(exploreMap);
    exploreMarkers[r.id] = marker;
  });

  const coords = filtered.map(r => [r.lat, r.lng]);
  coords.push([pinnedLat, pinnedLng]);
  exploreMap.fitBounds(coords, { padding: [50, 50], maxZoom: 15 });

  renderMapCarousel(filtered);
}

function renderMapCarousel(list) {
  const el = $("mapCarousel");
  if (!el) return;
  el.innerHTML = list.map(r => {
    const dist = haversineKm(pinnedLat, pinnedLng, r.lat, r.lng).toFixed(1);
    return `
      <div class="carousel-card ${activePinRestaurant?.id === r.id ? "active" : ""}" data-carousel="${r.id}">
        <div class="cc-img" style="background-image:url('${r.image || ""}')"></div>
        <div class="cc-body">
          <div class="cc-name">${r.name}</div>
          <div class="cc-meta">
            <span>⭐ ${r.rating}</span>
            <span>${dist} km</span>
          </div>
        </div>
      </div>`;
  }).join("");

  el.querySelectorAll("[data-carousel]").forEach(card => {
    card.addEventListener("click", () => {
      const id = Number(card.dataset.carousel);
      openMapPreview(id);
    });
  });
}

function openMapPreview(restaurantId) {
  const r = currentRestaurantList.find(x => x.id === restaurantId);
  if (!r) return;
  activePinRestaurant = r;
  $("mapPreviewCard").classList.remove("hidden");
  $("previewImg").style.backgroundImage = `url('${r.image || ""}')`;
  $("previewName").textContent = r.name;
  $("previewRating").textContent = `★ ${r.rating}`;
  $("previewCuisine").textContent = r.cuisines.join(" • ");
  $("previewTime").textContent = r.deliveryTime;
  $("previewFee").textContent = formatPrice(r.deliveryFee);
  const favBtn = $("previewFavBtn");
  favBtn.classList.toggle("active", favoriteIds.has(r.id));
  Object.entries(exploreMarkers).forEach(([id, marker]) => {
    const el = marker.getElement()?.querySelector(".price-pin");
    if (el) el.classList.toggle("active", Number(id) === restaurantId);
  });
  if (r.lat != null && r.lng != null) exploreMap.panTo([r.lat, r.lng], { animate: true });
  document.querySelectorAll(".carousel-card").forEach(c => {
    c.classList.toggle("active", Number(c.dataset.carousel) === restaurantId);
  });
}

function closeMapPreview() {
  $("mapPreviewCard").classList.add("hidden");
  activePinRestaurant = null;
  Object.values(exploreMarkers).forEach(marker => {
    const el = marker.getElement()?.querySelector(".price-pin");
    if (el) el.classList.remove("active");
  });
}

function switchView(view) {
  currentView = view;
  const grid = $("restaurantGrid");
  const mapContainer = $("mapViewContainer");
  const listBtn = $("listViewBtn");
  const mapBtn = $("mapViewBtn");

  if (view === "map") {
    grid.classList.add("hidden");
    mapContainer.classList.remove("hidden");
    listBtn.classList.remove("active");
    mapBtn.classList.add("active");
    setTimeout(() => {
      initExploreMap();
      if (exploreMap) exploreMap.invalidateSize();
      renderMapPins(currentRestaurantList);
      applyLocationToMaps();
    }, 100);
  } else {
    mapContainer.classList.add("hidden");
    grid.classList.remove("hidden");
    mapBtn.classList.remove("active");
    listBtn.classList.add("active");
    closeMapPreview();
  }
}

// ===== LOCATION PICKER LOGIC =====
const LOCATION_STORAGE_KEY = "foodkart_location";

function loadSavedLocation() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCATION_STORAGE_KEY));
    if (saved && saved.lat != null && saved.lng != null) {
      pinnedLat = saved.lat;
      pinnedLng = saved.lng;
      userLocationName = saved.name || "Selected Location";
      userCity = saved.city || "";
    }
  } catch {}
  updateLocationHeader();
}

function saveLocation(loc) {
  pinnedLat = loc.lat;
  pinnedLng = loc.lng;
  userLocationName = loc.name;
  userCity = loc.city || "";
  localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
  updateLocationHeader();
}

function updateLocationHeader() {
  const el = $("currentLocation");
  if (el) el.textContent = userLocationName;
}

function openLocationModal() {
  $("locationSearchInput").value = "";
  $("locationSearchResults").innerHTML = "";
  $("locationModalOverlay").classList.add("open");
  setTimeout(() => $("locationSearchInput").focus(), 150);
}

function closeLocationModal() {
  $("locationModalOverlay").classList.remove("open");
}

async function searchLocations(query) {
  const resultsEl = $("locationSearchResults");
  if (!query || query.trim().length < 2) {
    resultsEl.innerHTML = `<div style="color:#94a3b8;font-size:0.8rem;text-align:center;padding:1rem;">Type at least 2 characters...</div>`;
    return;
  }
  resultsEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem;text-align:center;padding:1rem;"><i class="fas fa-spinner fa-spin"></i> Searching...</div>`;

  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&q=${encodeURIComponent(query)}`;
    const res = await fetch(url, { headers: { "Accept-Language": "en" } });
    const data = await res.json();
    if (!data || data.length === 0) {
      resultsEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem;text-align:center;padding:1rem;">No places found. Try a different city or area.</div>`;
      return;
    }
    resultsEl.innerHTML = data.map(item => {
      const main = item.display_name.split(",")[0];
      const rest = item.display_name.split(",").slice(1).join(",");
      const city = (item.address && (item.address.city || item.address.town || item.address.state || item.address.country)) || "";
      return `
        <button class="location-result-item" data-lat="${item.lat}" data-lng="${item.lon}" data-name="${item.display_name.split(",").slice(0,2).join(", ")}" data-city="${city}">
          <i class="fas fa-map-pin"></i>
          <div>
            <strong>${main}</strong>
            <small>${rest}</small>
          </div>
        </button>`;
    }).join("");

    resultsEl.querySelectorAll(".location-result-item").forEach(btn => {
      btn.addEventListener("click", () => {
        const loc = {
          lat: parseFloat(btn.dataset.lat),
          lng: parseFloat(btn.dataset.lng),
          name: btn.dataset.name,
          city: btn.dataset.city
        };
        saveLocation(loc);
        closeLocationModal();
        applyLocationToMaps();
        showToast(`📍 Delivery location set to ${loc.name}`);
      });
    });
  } catch (e) {
    resultsEl.innerHTML = `<div style="color:#e23744;font-size:0.8rem;text-align:center;padding:1rem;">Failed to search locations. Check your internet connection.</div>`;
  }
}

function applyLocationToMaps() {
  if (exploreMap && exploreUserMarker) {
    exploreUserMarker.setLatLng([pinnedLat, pinnedLng]);
    exploreMap.setView([pinnedLat, pinnedLng], 13);
    if (currentView === "map") renderMapPins(currentRestaurantList);
  }
  if (deliveryMapCtl) {
    deliveryMapCtl.map.setView([pinnedLat, pinnedLng], 14);
    deliveryMapCtl.setUserLocation(pinnedLat, pinnedLng);
  }
}

async function useGpsLocation() {
  const resultsEl = $("locationSearchResults");
  if (!navigator.geolocation) return showToast("Geolocation not supported by this browser", 2200);
  resultsEl.innerHTML = `<div style="color:#64748b;font-size:0.8rem;text-align:center;padding:1rem;"><i class="fas fa-spinner fa-spin"></i> Detecting your location...</div>`;
  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      const lat = pos.coords.latitude;
      const lng = pos.coords.longitude;
      let name = `${lat.toFixed(3)}, ${lng.toFixed(3)}`;
      let city = "";
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`);
        const data = await res.json();
        if (data && data.display_name) {
          const parts = data.display_name.split(",");
          name = parts.slice(0, 2).join(", ");
          city = data.address && (data.address.city || data.address.town || data.address.state) || "";
        }
      } catch {}
      saveLocation({ lat, lng, name, city });
      closeLocationModal();
      applyLocationToMaps();
      showToast(`📍 Location set to ${name}`);
    },
    () => {
      resultsEl.innerHTML = `<div style="color:#e23744;font-size:0.8rem;text-align:center;padding:1rem;">Could not get GPS location. Please allow location access or search manually.</div>`;
    },
    { enableHighAccuracy: true, timeout: 8000 }
  );
}

// ===== MENU MODAL =====
async function openMenuModal(restaurantId) {
  try {
    const { restaurant } = await Api.getRestaurant(restaurantId);
    currentRestaurant = restaurant;

    $("modalBanner").style.backgroundImage = `url('${restaurant.image || ""}')`;
    $("modalRestaurantName").textContent = restaurant.name;
    $("modalRating").textContent = `★ ${restaurant.rating}`;
    $("modalCuisine").textContent = restaurant.cuisines.join(" • ");
    $("modalTime").textContent = restaurant.deliveryTime;
    $("modalFee").textContent = formatPrice(restaurant.deliveryFee);

    $("menuList").innerHTML = restaurant.menu.map(item => {
      const existing = Cart.items.find(c => c.menuItemId === item.id);
      return `
        <div class="menu-item">
          <div class="menu-item-left">
            <span class="menu-item-name">${item.name}</span>
            <span class="menu-item-type">${item.type}</span>
            <span class="menu-item-price">${formatPrice(item.price)}</span>
          </div>
          <button class="add-btn ${existing ? "added" : ""}" data-id="${item.id}">
            ${existing ? "ADDED ✓" : "ADD +"}
          </button>
        </div>`;
    }).join("");

    document.querySelectorAll("#menuList .add-btn").forEach(btn => {
      btn.addEventListener("click", async (e) => {
        e.stopPropagation();
        const id = Number(btn.dataset.id);
        const res = await Cart.add(id);
        if (res.ok) {
          btn.classList.add("added");
          btn.textContent = "ADDED ✓";
          updateCartUI();
          showToast("Added to cart");
        } else if (res.error) {
          showToast(res.error, 2000);
        }
      });
    });

    try {
      const { reviews, average, count } = await Api.getRestaurantReviews(restaurantId);
      renderReviewsBlock(reviews, average, count);
    } catch {}

    modalOverlay.classList.add("open");
    document.body.style.overflow = "hidden";
  } catch (e) { showToast("Failed to load menu", 2000); }
}

function renderReviewsBlock(reviews, average, count) {
  let container = document.getElementById("reviewsBlock");
  if (!container) {
    container = document.createElement("div");
    container.id = "reviewsBlock";
    container.className = "reviews-block";
    $("menuList").parentNode.insertBefore(container, $("menuList"));
  }
  if (count === 0) {
    container.innerHTML = `<h4 class="menu-heading" style="margin-top:1rem;"><i class="fas fa-star"></i> Reviews</h4>
      <p style="color:#64748b;font-size:0.85rem;">No reviews yet. Be the first to review after ordering!</p>`;
    return;
  }
  container.innerHTML = `
    <h4 class="menu-heading" style="margin-top:1rem;"><i class="fas fa-star"></i> Reviews (${count}) — ${average} ★</h4>
    <div class="reviews-list">
      ${reviews.slice(0, 4).map(r => `
        <div class="review-item">
          <div class="review-head">
            <strong>${r.userName}</strong>
            <span class="review-stars">${"★".repeat(r.rating)}${"☆".repeat(5 - r.rating)}</span>
          </div>
          <p class="review-comment">${r.comment || "(no comment)"}</p>
          <small style="color:#94a3b8;">${new Date(r.createdAt).toLocaleDateString()}</small>
        </div>
      `).join("")}
    </div>`;
}

function closeModal() {
  modalOverlay.classList.remove("open");
  document.body.style.overflow = "";
  currentRestaurant = null;
}

// ===== CART UI =====
function updateCartUI() {
  const totalItems = Cart.count();
  cartBadge.textContent = totalItems;
  cartBadge.style.display = totalItems === 0 ? "none" : "grid";

  if (Cart.items.length === 0) {
    cartItemsEl.innerHTML = `
      <div class="empty-cart">
        <i class="fas fa-shopping-basket"></i>
        <p>Your cart is empty</p>
        <small>Add items from a restaurant to get started</small>
      </div>`;
  } else {
    cartItemsEl.innerHTML = Cart.items.map(item => `
      <div class="cart-item">
        <div class="cart-item-info">
          <div class="cart-item-name">${item.name}</div>
          <div class="cart-item-price">${formatPrice(item.price)} × ${item.quantity} = <strong>${formatPrice(item.price * item.quantity)}</strong></div>
        </div>
        <div class="cart-item-right">
          <div class="qty-control">
            <button class="qty-btn" data-action="dec" data-id="${item.menuItemId}">−</button>
            <span class="qty-num">${item.quantity}</span>
            <button class="qty-btn" data-action="inc" data-id="${item.menuItemId}">+</button>
          </div>
          <button class="remove-btn" data-id="${item.menuItemId}"><i class="fas fa-trash-alt"></i></button>
        </div>
      </div>
    `).join("");

    cartItemsEl.querySelectorAll(".qty-btn").forEach(btn => {
      btn.addEventListener("click", async () => {
        const delta = btn.dataset.action === "inc" ? 1 : -1;
        await Cart.updateQty(Number(btn.dataset.id), delta);
        updateCartUI();
      });
    });
    cartItemsEl.querySelectorAll(".remove-btn").forEach(btn => {
      btn.addEventListener("click", async () => {
        await Cart.remove(Number(btn.dataset.id));
        updateCartUI();
        showToast("Item removed", 1500);
      });
    });
  }

  itemTotalEl.textContent = formatPrice(Cart.itemTotal);
  deliveryFeeEl.textContent = formatPrice(Cart.deliveryFee);
  taxesEl.textContent = formatPrice(Cart.taxes);
  grandTotalEl.textContent = formatPrice(Cart.grandTotal);

  if (currentRestaurant && modalOverlay.classList.contains("open")) {
    document.querySelectorAll("#menuList .add-btn").forEach(btn => {
      const existing = Cart.items.find(c => c.menuItemId === Number(btn.dataset.id));
      btn.classList.toggle("added", !!existing);
      btn.textContent = existing ? "ADDED ✓" : "ADD +";
    });
  }
}

// ===== DRAWERS =====
function openCart() {
  cartDrawer.classList.add("open");
  cartOverlay.classList.add("open");
  document.body.style.overflow = "hidden";
}
function closeCart() {
  cartDrawer.classList.remove("open");
  cartOverlay.classList.remove("open");
  document.body.style.overflow = "";
}
function openOrders() {
  ordersDrawer.classList.add("open");
  ordersOverlay.classList.add("open");
  document.body.style.overflow = "hidden";
  renderOrders();
}
function closeOrders() {
  ordersDrawer.classList.remove("open");
  ordersOverlay.classList.remove("open");
  document.body.style.overflow = "";
}

// ===== CHECKOUT =====
function openCheckout() {
  if (Cart.items.length === 0) return showToast("Your cart is empty", 1800);
  closeCart();
  $("checkoutItemTotal").textContent = formatPrice(Cart.itemTotal);
  $("checkoutDeliveryFee").textContent = formatPrice(Cart.deliveryFee);
  $("checkoutTaxes").textContent = formatPrice(Cart.taxes);
  if ($("checkoutDiscount")) {
    $("checkoutDiscount").textContent = formatPrice(appliedCoupon ? appliedCoupon.discount : 0);
  }
  $("checkoutGrandTotal").textContent = formatPrice(
    Cart.itemTotal + Cart.deliveryFee + Cart.taxes - (appliedCoupon ? appliedCoupon.discount : 0)
  );

  if (currentUser) {
    $("deliveryName").value = $("deliveryName").value || currentUser.name || "";
    $("deliveryPhone").value = $("deliveryPhone").value || currentUser.phone || "";
  }

  checkoutOverlay.classList.add("open");
  document.body.style.overflow = "hidden";

  setTimeout(() => {
    if (!deliveryMapCtl) {
      deliveryMapCtl = MapHelper.createDeliveryMap("map", (lat, lng) => {
        pinnedLat = lat;
        pinnedLng = lng;
      });
    } else {
      deliveryMapCtl.map.invalidateSize();
    }

    // Automatically detect user's current location for the delivery pin
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          pinnedLat = lat;
          pinnedLng = lng;

          if (deliveryMapCtl) deliveryMapCtl.movePin(lat, lng);

          const addrInput = $("deliveryAddress");
          if (addrInput && !addrInput.value.trim()) {
            try {
              const res = await fetch(
                `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
              );
              const data = await res.json();
              if (data && data.display_name) {
                addrInput.value = data.display_name.split(",").slice(0, 3).join(", ");
              }
            } catch {}
          }
        },
        () => {
          deliveryMapCtl.setUserLocation(pinnedLat, pinnedLng);
          showToast("Location permission denied — click the map to pin manually", 3000);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    } else {
      deliveryMapCtl.setUserLocation(pinnedLat, pinnedLng);
    }
  }, 150);
}

function closeCheckout() {
  checkoutOverlay.classList.remove("open");
  document.body.style.overflow = "";
  appliedCoupon = null;
  if ($("couponCodeInput")) $("couponCodeInput").value = "";
  if ($("couponMsg")) { $("couponMsg").textContent = ""; $("couponMsg").className = "coupon-msg"; }
}

// ===== COUPON =====
async function applyCoupon() {
  const input = $("couponCodeInput");
  const msgEl = $("couponMsg");
  if (!input || !msgEl) return;
  const code = input.value.trim();
  if (!code) { msgEl.textContent = "Enter a coupon code"; msgEl.className = "coupon-msg error"; return; }
  try {
    const res = await Api.validateCoupon(code, Cart.itemTotal);
    appliedCoupon = { code: res.code, discount: res.discount };
    msgEl.textContent = res.message;
    msgEl.className = "coupon-msg success";
    if ($("checkoutDiscount")) $("checkoutDiscount").textContent = formatPrice(res.discount);
    $("checkoutGrandTotal").textContent = formatPrice(
      Cart.itemTotal + Cart.deliveryFee + Cart.taxes - res.discount
    );
    showToast(`Coupon ${res.code} applied!`);
  } catch (err) {
    appliedCoupon = null;
    msgEl.textContent = err.message;
    msgEl.className = "coupon-msg error";
    if ($("checkoutDiscount")) $("checkoutDiscount").textContent = formatPrice(0);
    $("checkoutGrandTotal").textContent = formatPrice(
      Cart.itemTotal + Cart.deliveryFee + Cart.taxes
    );
  }
}

// ===== PAYMENT HELPERS =====
function getGrandTotalForCheckout() {
  return Cart.itemTotal + Cart.deliveryFee + Cart.taxes - (appliedCoupon ? appliedCoupon.discount : 0);
}

function openCardModal() {
  $("cardAmount").textContent = formatPrice(getGrandTotalForCheckout());
  $("cardNumber").value = "";
  $("cardName").value = "";
  $("cardExpiry").value = "";
  $("cardCvv").value = "";
  $("cardModalOverlay").classList.add("open");
}

function openUpiModal() {
  $("upiAmount").textContent = formatPrice(getGrandTotalForCheckout());
  $("upiId").value = "";
  $("upiModalOverlay").classList.add("open");
}

async function processCardPayment() {
  const number = $("cardNumber").value.replace(/\s/g, "");
  const name = $("cardName").value.trim();
  const expiry = $("cardExpiry").value.trim();
  const cvv = $("cardCvv").value.trim();

  if (number.length < 12) return showToast("Enter a valid card number", 2000);
  if (name.length < 2) return showToast("Enter name on card", 2000);
  if (!/^\d{2}\/\d{2}$/.test(expiry)) return showToast("Enter expiry as MM/YY", 2000);
  if (cvv.length < 3) return showToast("Enter CVV", 2000);

  $("cardPayBtn").disabled = true;
  $("cardPayBtn").innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

  await new Promise(r => setTimeout(r, 1500));

  const txnId = "CARD-" + Date.now().toString().slice(-8);
  pendingPayment = { method: "card", status: "paid", txnId };
  $("cardModalOverlay").classList.remove("open");
  $("cardPayBtn").disabled = false;
  $("cardPayBtn").innerHTML = '<i class="fas fa-lock"></i> Pay Now';
  showToast("✅ Card payment successful!");
  await finalizeOrder();
}

async function processUpiPayment() {
  const upi = $("upiId").value.trim();
  if (!/^[\w.\-]+@[\w]+$/.test(upi)) {
    return showToast("Enter a valid UPI ID (e.g. name@upi)", 2000);
  }

  $("upiPayBtn").disabled = true;
  $("upiPayBtn").innerHTML = '<i class="fas fa-spinner fa-spin"></i> Processing...';

  await new Promise(r => setTimeout(r, 1500));

  const txnId = "UPI-" + Date.now().toString().slice(-8);
  pendingPayment = { method: "upi", status: "paid", txnId };
  $("upiModalOverlay").classList.remove("open");
  $("upiPayBtn").disabled = false;
  $("upiPayBtn").innerHTML = '<i class="fas fa-bolt"></i> Pay Now';
  showToast("✅ UPI payment successful!");
  await finalizeOrder();
}

// ===== PLACE ORDER =====
async function placeOrder() {
  const name = $("deliveryName").value.trim();
  const phone = $("deliveryPhone").value.trim();
  const address = $("deliveryAddress").value.trim();
  const payment = document.querySelector('input[name="payment"]:checked')?.value || "cod";

  if (name.length < 2) return showToast("Please enter your full name", 2000);
  if (phone.length < 8) return showToast("Please enter a valid phone number", 2000);
  if (address.length < 5) return showToast("Please enter your delivery address", 2000);
  if (Cart.items.length === 0) return showToast("Cart is empty", 1500);

  window.__pendingDelivery = { name, phone, address };

  if (payment === "card") { openCardModal(); return; }
  if (payment === "upi")  { openUpiModal(); return; }

  pendingPayment = { method: "cod", status: "pending", txnId: null };
  await finalizeOrder();
}

async function finalizeOrder() {
  const d = window.__pendingDelivery;
  if (!d) return showToast("Missing delivery info", 2000);

  const payment = pendingPayment ? pendingPayment.method : "cod";
  const couponCode = appliedCoupon ? appliedCoupon.code : null;

  try {
    const { order } = await Api.createOrder({
      name: d.name,
      phone: d.phone,
      address: d.address,
      lat: pinnedLat,
      lng: pinnedLng,
      payment,
      couponCode,
      paymentStatus: pendingPayment ? pendingPayment.status : "pending",
      paymentTxnId: pendingPayment ? pendingPayment.txnId : null
    });
    await Cart.refresh();
    updateCartUI();
    pendingPayment = null;
    window.__pendingDelivery = null;
    closeCheckout();

    const msg = payment === "cod"
      ? `🎉 Order placed! Pay $${order.grandTotal.toFixed(2)} on delivery`
      : `🎉 Order placed! Payment received (${order.paymentTxnId})`;
    showToast(msg, 3200);

    setTimeout(() => openTracking(order.id), 600);
  } catch (e) {
    showToast(e.message || "Failed to place order", 2500);
  }
}

// ===== ORDERS =====
async function renderOrders() {
  try {
    const { orders } = await Api.listOrders();
    if (orders.length === 0) {
      ordersList.innerHTML = `
        <div class="empty-cart">
          <i class="fas fa-receipt"></i>
          <p>No orders yet</p>
          <small>Your past orders will appear here</small>
        </div>`;
      return;
    }
    const STATUS_LABELS = {
      placed: "Order Placed", confirmed: "Confirmed", preparing: "Preparing",
      ontheway: "On the way", delivered: "Delivered"
    };
    ordersList.innerHTML = orders.map(o => `
      <div class="order-card">
        <div class="order-card-head">
          <strong>${o.restaurantName}</strong>
          <div style="display:flex;gap:0.3rem;flex-wrap:wrap;">
            <span class="order-status ${o.status}">${STATUS_LABELS[o.status]}</span>
            <span class="pay-badge ${o.paymentStatus === 'paid' ? 'paid' : 'pending'}">
              ${o.paymentStatus === 'paid' ? '✅ Paid' : (o.payment === 'cod' ? '💰 COD' : '⏳ Pending')}
            </span>
          </div>
        </div>
        <div class="order-items-summary">
          ${o.items.map(i => `${i.name} × ${i.quantity}`).join(", ")}
        </div>
        <div class="order-footer">
          <span>${new Date(o.createdAt).toLocaleString()}</span>
          <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
            ${o.status === "delivered" ? `<button class="invoice-btn" data-invoice="${o.id}">🧾 Invoice</button>` : ""}
            ${o.status === "delivered" ? `<button class="review-btn" data-order="${o.id}" data-rest="${o.restaurantId}">⭐ Review</button>` : ""}
            <button class="track-btn" data-order="${o.id}">Track</button>
          </div>
        </div>
      </div>
    `).join("");

    ordersList.querySelectorAll(".track-btn").forEach(btn => {
      btn.addEventListener("click", () => { closeOrders(); openTracking(btn.dataset.order); });
    });
    ordersList.querySelectorAll(".review-btn").forEach(btn => {
      btn.addEventListener("click", () => { closeOrders(); openReviewModal(btn.dataset.order, btn.dataset.rest); });
    });
    ordersList.querySelectorAll(".invoice-btn").forEach(btn => {
      btn.addEventListener("click", () => downloadInvoice(btn.dataset.invoice));
    });
  } catch (e) {
    ordersList.innerHTML = `<div class="empty-cart"><p>Failed to load orders</p></div>`;
  }
}

// ===== PDF INVOICE =====
async function downloadInvoice(orderId) {
  try {
    const { order } = await Api.getOrder(orderId);
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "pt", format: "a4" });

    const W = doc.internal.pageSize.getWidth();
    const H = doc.internal.pageSize.getHeight();
    const margin = 40;
    let y = 55;

    // Header bar
    doc.setFillColor(226, 55, 68);
    doc.rect(0, 0, W, 60, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(22);
    doc.text("FoodKart", margin, 38);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Tax Invoice / Receipt", W - margin, 38, { align: "right" });

    doc.setTextColor(30, 30, 30);
    y = 90;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(`Invoice #${order.id}`, margin, y);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(`Date: ${new Date(order.createdAt).toLocaleString()}`, W - margin, y, { align: "right" });
    y += 22;

    doc.setFillColor(240, 249, 255);
    doc.roundedRect(margin, y - 12, 110, 22, 4, 4, "F");
    doc.setTextColor(3, 105, 161);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(`Status: ${order.status.toUpperCase()}`, margin + 6, y + 2);
    y += 26;

    doc.setTextColor(30, 30, 30);

    const colW = (W - margin * 2) / 2 - 10;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("FROM", margin, y);
    doc.text("DELIVER TO", margin + colW + 20, y);
    y += 14;

    doc.setFont("helvetica", "normal");
    doc.text(order.restaurantName, margin, y);
    doc.text(order.address.name, margin + colW + 20, y);
    y += 14;

    doc.text("Restaurant Partner", margin, y);
    doc.text(order.address.phone, margin + colW + 20, y);
    y += 14;

    const addrLines = doc.splitTextToSize(order.address.address, colW);
    addrLines.forEach(line => {
      doc.text(line, margin + colW + 20, y);
      y += 14;
    });

    y += 10;

    doc.setDrawColor(226, 232, 240);
    doc.line(margin, y, W - margin, y);
    y += 16;

    doc.setFont("helvetica", "bold");
    doc.text("ITEM", margin, y);
    doc.text("QTY", margin + 300, y, { align: "right" });
    doc.text("PRICE", margin + 380, y, { align: "right" });
    doc.text("TOTAL", W - margin, y, { align: "right" });
    y += 8;
    doc.line(margin, y, W - margin, y);
    y += 14;

    doc.setFont("helvetica", "normal");
    order.items.forEach(item => {
      doc.text(item.name, margin, y);
      doc.text(String(item.quantity), margin + 300, y, { align: "right" });
      doc.text(formatPrice(item.price), margin + 380, y, { align: "right" });
      doc.text(formatPrice(item.price * item.quantity), W - margin, y, { align: "right" });
      y += 16;
    });

    y += 6;
    doc.line(margin, y, W - margin, y);
    y += 18;

    const totalsX = W - margin;
    const labelX = W - margin - 160;
    const addRow = (label, value, bold = false) => {
      doc.setFont("helvetica", bold ? "bold" : "normal");
      doc.setFontSize(bold ? 11 : 10);
      doc.text(label, labelX, y);
      doc.text(value, totalsX, y, { align: "right" });
      y += 16;
    };

    addRow("Item Total", formatPrice(order.itemTotal));
    addRow("Delivery Fee", formatPrice(order.deliveryFee));
    addRow("Taxes", formatPrice(order.taxes));
    if (order.discount > 0) {
      doc.setTextColor(22, 163, 74);
      addRow(`Discount${order.couponCode ? " (" + order.couponCode + ")" : ""}`, `- ${formatPrice(order.discount)}`);
      doc.setTextColor(30, 30, 30);
    }

    y += 4;
    doc.setDrawColor(30, 30, 30);
    doc.line(labelX, y, W - margin, y);
    y += 16;
    addRow("GRAND TOTAL", formatPrice(order.grandTotal), true);

    y += 12;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("Payment:", margin, y);
    doc.setFont("helvetica", "normal");
    const payLabel = order.payment === "cod"
      ? `Cash on Delivery (${order.paymentStatus === "paid" ? "Paid" : "Pending"})`
      : `${order.payment.toUpperCase()} (${order.paymentStatus === "paid" ? "Paid" : "Pending"})`;
    doc.text(payLabel, margin + 60, y);
    if (order.paymentTxnId) {
      y += 14;
      doc.setFontSize(9);
      doc.setTextColor(100, 100, 100);
      doc.text(`Txn ID: ${order.paymentTxnId}`, margin, y);
      doc.setTextColor(30, 30, 30);
    }

    if (order.riderName) {
      y += 18;
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.text("Delivery Partner:", margin, y);
      doc.setFont("helvetica", "normal");
      doc.text(order.riderName, margin + 120, y);
    }

    doc.setFontSize(8);
    doc.setTextColor(140, 140, 140);
    doc.text(
      "Thank you for ordering from FoodKart. This is a computer-generated receipt.",
      W / 2, H - 30, { align: "center" }
    );

    doc.save(`FoodKart-Invoice-${order.id}.pdf`);
    showToast("📄 Invoice downloaded!");
  } catch (e) {
    showToast(e.message || "Could not generate invoice", 2500);
  }
}

// ===== REVIEW MODAL =====
function openReviewModal(orderId, restaurantId) {
  $("reviewOrderId").value = orderId;
  $("reviewRating").value = 5;
  $("reviewComment").value = "";
  renderStarPicker(5);
  $("reviewModalOverlay").classList.add("open");
}

function renderStarPicker(value) {
  const container = $("starPicker");
  container.innerHTML = [1,2,3,4,5].map(i =>
    `<span class="star-btn ${i <= value ? "active" : ""}" data-star="${i}">★</span>`
  ).join("");
  container.querySelectorAll(".star-btn").forEach(s => {
    s.addEventListener("click", () => {
      const v = Number(s.dataset.star);
      $("reviewRating").value = v;
      renderStarPicker(v);
    });
  });
}

async function submitReview() {
  const orderId = $("reviewOrderId").value;
  const rating = Number($("reviewRating").value);
  const comment = $("reviewComment").value.trim();
  try {
    await Api.createReview(orderId, rating, comment);
    showToast("Thanks for your review! ⭐");
    $("reviewModalOverlay").classList.remove("open");
    if (currentRestaurant) {
      const { restaurant } = await Api.getRestaurant(currentRestaurant.id);
      currentRestaurant = restaurant;
      $("modalRating").textContent = `★ ${restaurant.rating}`;
    }
  } catch (e) { showToast(e.message, 2200); }
}

// ===== FEEDBACK FORM =====
function initFeedbackStars() {
  document.querySelectorAll(".feedback-stars").forEach(container => {
    const type = container.dataset.type;
    const inputId = type === "food" ? "foodRating" : "riderRating";
    container.querySelectorAll("span").forEach(star => {
      star.addEventListener("click", () => {
        const value = Number(star.dataset.star);
        document.getElementById(inputId).value = value;
        container.querySelectorAll("span").forEach(s => {
          s.classList.toggle("active", Number(s.dataset.star) <= value);
        });
      });
    });
  });
}

async function showFeedbackIfDelivered(orderId) {
  feedbackSubmitted = false;
  const section = $("feedbackSection");
  const thanks = $("feedbackThanks");
  const controls = section.querySelectorAll(".feedback-row, .form-group, button");

  try {
    const { feedback } = await Api.getMyFeedback(orderId);
    if (feedback) {
      section.classList.remove("hidden");
      controls.forEach(el => el.classList.add("hidden"));
      thanks.classList.remove("hidden");
      return;
    }
  } catch {}

  section.classList.remove("hidden");
  thanks.classList.add("hidden");
  controls.forEach(el => el.classList.remove("hidden"));

  $("foodRating").value = 0;
  $("riderRating").value = 0;
  $("feedbackComment").value = "";
  document.querySelectorAll(".feedback-stars span").forEach(s => s.classList.remove("active"));
}

async function submitFeedback() {
  const orderId = currentFeedbackOrderId;
  if (!orderId) return;
  const foodRating = Number($("foodRating").value);
  const riderRating = Number($("riderRating").value);
  const comment = $("feedbackComment").value.trim();

  if (foodRating < 1) return showToast("Please rate the food ⭐", 2000);
  if (riderRating < 1) return showToast("Please rate the rider 🛵", 2000);

  try {
    await Api.submitFeedback(orderId, foodRating, riderRating, comment);
    $("feedbackSection").querySelectorAll(".feedback-row, .form-group, button")
      .forEach(el => el.classList.add("hidden"));
    $("feedbackThanks").classList.remove("hidden");
    showToast("⭐ Thanks for your feedback!");
    feedbackSubmitted = true;
  } catch (e) {
    showToast(e.message || "Failed to submit feedback", 2500);
  }
}

// ===== TRACKING =====
async function openTracking(orderId) {
  try {
    const { order } = await Api.getOrder(orderId);
    trackingOrderId = orderId;
    currentFeedbackOrderId = orderId;
    SocketClient.joinOrder(orderId);

    $("feedbackSection").classList.add("hidden");
    $("feedbackThanks").classList.add("hidden");

    $("trackingOrderId").textContent = `Order ID: ${order.id}`;
    const payLabel = order.paymentStatus === "paid"
      ? `✅ Paid (${order.paymentTxnId || order.payment.toUpperCase()})`
      : `💰 ${order.payment === "cod" ? "Cash on Delivery" : "Payment Pending"}`;

    const riderBlock = order.riderName
      ? `
        <div class="rider-info-block">
          <div class="rider-avatar" ${order.riderImage ? `style="background-image:url('${order.riderImage}')"` : ""}>
            ${order.riderImage ? "" : '<i class="fas fa-motorcycle"></i>'}
          </div>
          <div style="flex:1;">
            <div style="font-size:0.72rem;color:#94a3b8;text-transform:uppercase;font-weight:600;letter-spacing:0.5px;">Your Delivery Partner</div>
            <strong style="font-size:0.9rem;color:#0f172a;">${order.riderName}</strong>
          </div>
        </div>`
      : "";

    $("trackingRestaurant").innerHTML = `
      <i class="fas fa-store"></i>
      <div>
        <strong>${order.restaurantName}</strong>
        <div style="font-size:0.75rem;color:#64748b;">
          ${order.items.length} item(s) • ${formatPrice(order.grandTotal)} • ${payLabel}
        </div>
      </div>`;

    let riderContainer = document.getElementById("trackingRiderBlock");
    if (!riderContainer) {
      riderContainer = document.createElement("div");
      riderContainer.id = "trackingRiderBlock";
      $("trackingRestaurant").parentNode.insertBefore(
        riderContainer,
        $("trackingRestaurant").nextSibling
      );
    }
    riderContainer.innerHTML = riderBlock;

    trackingOverlay.classList.add("open");
    document.body.style.overflow = "hidden";

    setTimeout(async () => {
      if (!trackingMapCtl) {
        trackingMapCtl = MapHelper.createTrackingMap(
          "trackingMap",
          { id: order.restaurantId, name: order.restaurantName, lat: order.restaurantLat, lng: order.restaurantLng },
          order.address.lat, order.address.lng
        );
      } else {
        trackingMapCtl.map.invalidateSize();
      }

      // Load real OSRM route + ETA
      const route = await trackingMapCtl.loadRoute();
      if (route) {
        const etaEl = $("trackingEta");
        if (etaEl) {
          if (order.status === "delivered") {
            etaEl.textContent = "Delivered ✅";
          } else {
            etaEl.textContent = `~${route.durationMin} min (${route.distanceKm} km)`;
          }
          etaEl.title = route.isFallback
            ? "Approximate ETA (route service unavailable)"
            : "Live OSRM driving route";
        }
      }

      updateTrackingUI(orderId);
    }, 150);

    if (order.status === "delivered") {
      setTimeout(() => showFeedbackIfDelivered(orderId), 300);
    }

    clearInterval(trackingInterval);
    trackingInterval = setInterval(() => {
      if (trackingOrderId === orderId && trackingOverlay.classList.contains("open")) {
        updateTrackingUI(orderId);
      }
    }, 3000);
  } catch (e) { showToast("Order not found", 2000); }
}

const ORDER_STATUSES = ["placed", "confirmed", "preparing", "ontheway", "delivered"];

async function updateTrackingUI(orderId) {
  try {
    const { order } = await Api.getOrder(orderId);
    const currentIdx = ORDER_STATUSES.indexOf(order.status);
    document.querySelectorAll("#trackingSteps .step").forEach((el, idx) => {
      el.classList.remove("active", "current");
      if (idx < currentIdx) el.classList.add("active");
      if (idx === currentIdx) { el.classList.add("active", "current"); }
    });
    if (!$("trackingEta").dataset.routeEta) {
      const etaMap = { placed: "~35 min", confirmed: "~30 min", preparing: "~25 min", ontheway: "~10 min", delivered: "Delivered" };
      $("trackingEta").textContent = etaMap[order.status] || "--";
    }
    if (order.status === "delivered") {
      $("trackingEta").textContent = "Delivered ✅";
      showFeedbackIfDelivered(orderId);
    }
    if (order.status === "ontheway" && trackingMapCtl) trackingMapCtl.startRider();
  } catch {}
}

function closeTracking() {
  trackingOverlay.classList.remove("open");
  document.body.style.overflow = "";
  clearInterval(trackingInterval);
  trackingInterval = null;
  if (trackingOrderId) SocketClient.leaveOrder(trackingOrderId);
  if (trackingMapCtl) {
    trackingMapCtl.stopRider();
    trackingMapCtl.clearRoute();
    trackingMapCtl.map.remove();
    trackingMapCtl = null;
  }
  trackingOrderId = null;
}

// ===== EVENTS =====
function bindEvents() {
  searchInput.addEventListener("input", (e) => {
    searchQuery = e.target.value;
    refreshRestaurants();
  });

  filterRow.querySelectorAll(".filter-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      filterRow.querySelectorAll(".filter-chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      activeFilter = chip.dataset.filter;
      const titles = {
        all: '<i class="fas fa-fire"></i> Popular Restaurants',
        rating: '<i class="fas fa-star"></i> Top Rated',
        fast: '<i class="fas fa-bolt"></i> Fast Delivery',
        offer: '<i class="fas fa-tags"></i> Best Offers',
        veg: '<i class="fas fa-leaf"></i> Pure Veg',
        budget: '<i class="fas fa-wallet"></i> Budget Friendly',
        favorites: '<i class="fas fa-heart"></i> Your Favorites'
      };
      sectionTitle.innerHTML = titles[activeFilter] || titles.all;
      refreshRestaurants();
    });
  });

  if ($("listViewBtn")) $("listViewBtn").addEventListener("click", () => switchView("list"));
  if ($("mapViewBtn"))  $("mapViewBtn").addEventListener("click", () => switchView("map"));

  if ($("closePreviewBtn")) $("closePreviewBtn").addEventListener("click", closeMapPreview);
  if ($("previewMenuBtn")) {
    $("previewMenuBtn").addEventListener("click", () => {
      if (activePinRestaurant) {
        const id = activePinRestaurant.id;
        closeMapPreview();
        openMenuModal(id);
      }
    });
  }
  if ($("previewFavBtn")) {
    $("previewFavBtn").addEventListener("click", async () => {
      if (!activePinRestaurant) return;
      const r = activePinRestaurant;
      const favBtn = $("previewFavBtn");
      try {
        if (favoriteIds.has(r.id)) {
          await Api.removeFavorite(r.id);
          favoriteIds.delete(r.id);
          favBtn.classList.remove("active");
          showToast("Removed from favorites", 1500);
        } else {
          await Api.addFavorite(r.id);
          favoriteIds.add(r.id);
          favBtn.classList.add("active");
          showToast("Added to favorites ❤️", 1500);
        }
        refreshRestaurants();
      } catch (err) { showToast(err.message, 2000); }
    });
  }

  if ($("locationBox")) $("locationBox").addEventListener("click", openLocationModal);
  if ($("closeLocationModal")) $("closeLocationModal").addEventListener("click", closeLocationModal);
  if ($("locationModalOverlay")) $("locationModalOverlay").addEventListener("click", (e) => {
    if (e.target === $("locationModalOverlay")) closeLocationModal();
  });
  if ($("locationSearchBtn")) $("locationSearchBtn").addEventListener("click", () => {
    searchLocations($("locationSearchInput").value);
  });
  if ($("locationSearchInput")) $("locationSearchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      searchLocations($("locationSearchInput").value);
    }
  });
  if ($("useGpsBtn")) $("useGpsBtn").addEventListener("click", useGpsLocation);

  cartBtn.addEventListener("click", openCart);
  closeCartBtn.addEventListener("click", closeCart);
  cartOverlay.addEventListener("click", closeCart);
  closeModalBtn.addEventListener("click", closeModal);
  modalOverlay.addEventListener("click", (e) => { if (e.target === modalOverlay) closeModal(); });
  checkoutBtn.addEventListener("click", openCheckout);
  closeCheckoutBtn.addEventListener("click", closeCheckout);
  checkoutOverlay.addEventListener("click", (e) => { if (e.target === checkoutOverlay) closeCheckout(); });
  placeOrderBtn.addEventListener("click", placeOrder);

  ordersBtn.addEventListener("click", openOrders);
  viewOrdersBtn.addEventListener("click", () => { userDropdown.classList.remove("open"); openOrders(); });
  closeOrdersBtn.addEventListener("click", closeOrders);
  ordersOverlay.addEventListener("click", closeOrders);

  closeTrackingBtn.addEventListener("click", closeTracking);
  trackingOverlay.addEventListener("click", (e) => { if (e.target === trackingOverlay) closeTracking(); });

  userBtn.addEventListener("click", (e) => { e.stopPropagation(); userDropdown.classList.toggle("open"); });
  document.addEventListener("click", () => userDropdown.classList.remove("open"));

  logoutBtn.addEventListener("click", () => {
    Auth.logout();
    userDropdown.classList.remove("open");
    Cart.items = [];
    Cart.itemTotal = 0; Cart.deliveryFee = 0; Cart.taxes = 0; Cart.grandTotal = 0;
    updateCartUI();
    showAuth();
    showToast("Logged out", 1500);
  });

  if ($("applyCouponBtn")) $("applyCouponBtn").addEventListener("click", applyCoupon);
  if ($("closeReviewModal")) $("closeReviewModal").addEventListener("click", () => $("reviewModalOverlay").classList.remove("open"));
  if ($("submitReviewBtn")) $("submitReviewBtn").addEventListener("click", submitReview);
  if ($("reviewModalOverlay")) $("reviewModalOverlay").addEventListener("click", (e) => {
    if (e.target === $("reviewModalOverlay")) $("reviewModalOverlay").classList.remove("open");
  });

  if ($("closeCardModal")) $("closeCardModal").addEventListener("click", () => $("cardModalOverlay").classList.remove("open"));
  if ($("cardModalOverlay")) $("cardModalOverlay").addEventListener("click", (e) => {
    if (e.target === $("cardModalOverlay")) $("cardModalOverlay").classList.remove("open");
  });
  if ($("cardPayBtn")) $("cardPayBtn").addEventListener("click", processCardPayment);

  if ($("closeUpiModal")) $("closeUpiModal").addEventListener("click", () => $("upiModalOverlay").classList.remove("open"));
  if ($("upiModalOverlay")) $("upiModalOverlay").addEventListener("click", (e) => {
    if (e.target === $("upiModalOverlay")) $("upiModalOverlay").classList.remove("open");
  });
  if ($("upiPayBtn")) $("upiPayBtn").addEventListener("click", processUpiPayment);

  if (!filterRow.querySelector('[data-filter="favorites"]')) {
    const favChip = document.createElement("button");
    favChip.className = "filter-chip";
    favChip.dataset.filter = "favorites";
    favChip.textContent = "Favorites";
    filterRow.appendChild(favChip);
    favChip.addEventListener("click", () => {
      filterRow.querySelectorAll(".filter-chip").forEach(c => c.classList.remove("active"));
      favChip.classList.add("active");
      activeFilter = "favorites";
      sectionTitle.innerHTML = '<i class="fas fa-heart"></i> Your Favorites';
      refreshRestaurants();
    });
  }

  initFeedbackStars();
  if ($("submitFeedbackBtn")) {
    $("submitFeedbackBtn").addEventListener("click", submitFeedback);
  }

  // Map distance filter chips
  document.querySelectorAll("#mapDistanceFilter .distance-chip").forEach(chip => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#mapDistanceFilter .distance-chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      const val = chip.dataset.distance;
      maxDistanceKm = val === "any" ? null : Number(val);
      if (currentView === "map") renderMapPins(currentRestaurantList);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeModal(); closeCart(); closeOrders(); closeCheckout(); closeTracking();
      closeMapPreview();
      closeLocationModal();
      if ($("reviewModalOverlay")) $("reviewModalOverlay").classList.remove("open");
      if ($("cardModalOverlay")) $("cardModalOverlay").classList.remove("open");
      if ($("upiModalOverlay")) $("upiModalOverlay").classList.remove("open");
    }
  });
}

// ===== INIT =====
async function init() {
  initAuthUI();
  bindEvents();
  const user = await Auth.restore();
  if (user) await enterApp(user);
  else showAuth();
}
init();