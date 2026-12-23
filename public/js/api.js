const TOKEN_KEY = (() => {
  if (location.pathname.startsWith("/admin")) return "foodkart_admin_token";
  if (location.pathname.startsWith("/owner")) return "foodkart_owner_token";
  if (location.pathname.startsWith("/rider")) return "foodkart_rider_token";
  return "foodkart_customer_token";
})();

const API_BASE = "/api";

const Api = {
  getToken() { return localStorage.getItem(TOKEN_KEY); },
  setToken(t) { localStorage.setItem(TOKEN_KEY, t); },
  clearToken() { localStorage.removeItem(TOKEN_KEY); },

  async request(path, { method = "GET", body, auth = true } = {}) {
    const headers = { "Content-Type": "application/json" };
    if (auth) {
      const token = this.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(API_BASE + path, {
      method, headers, body: body ? JSON.stringify(body) : undefined
    });
    let data = null;
    try { data = await res.json(); } catch {}
    if (!res.ok) {
      const err = new Error((data && data.error) || `Request failed (${res.status})`);
      err.status = res.status;
      err.data = data;
      throw err;
    }
    return data;
  },

  // Auth
  signup(payload)  { return this.request("/auth/signup", { method: "POST", body: payload, auth: false }); },
  login(payload)   { return this.request("/auth/login",  { method: "POST", body: payload, auth: false }); },
  me()             { return this.request("/auth/me"); },

  // Restaurants
  listRestaurants({ filter, q } = {}) {
    const params = new URLSearchParams();
    if (filter && filter !== "all") params.set("filter", filter);
    if (q) params.set("q", q);
    const qs = params.toString();
    return this.request("/restaurants" + (qs ? `?${qs}` : ""), { auth: false });
  },
  getRestaurant(id) { return this.request(`/restaurants/${id}`, { auth: false }); },

  // Cart
  getCart()                { return this.request("/cart"); },
  addToCart(menuItemId, replace = false) {
    return this.request("/cart", { method: "POST", body: { menuItemId, replace } });
  },
  updateCartQty(menuItemId, delta) {
    return this.request(`/cart/${menuItemId}`, { method: "PATCH", body: { delta } });
  },
  removeFromCart(menuItemId) { return this.request(`/cart/${menuItemId}`, { method: "DELETE" }); },
  clearCart() { return this.request("/cart", { method: "DELETE" }); },

  // Orders
  createOrder(payload) { return this.request("/orders", { method: "POST", body: payload }); },
  listOrders()         { return this.request("/orders"); },
  getOrder(id)         { return this.request(`/orders/${id}`); },
  updateOrderStatus(id, status) {
    return this.request(`/orders/${id}/status`, { method: "PATCH", body: { status } });
  },

  // Coupons
  getActiveCoupons() { return this.request("/coupons/active", { auth: false }); },
  validateCoupon(code, subtotal) {
    return this.request("/coupons/validate", { method: "POST", body: { code, subtotal }, auth: false });
  },

  // Favorites
  getFavorites() { return this.request("/favorites"); },
  addFavorite(restaurantId) {
    return this.request(`/favorites/${restaurantId}`, { method: "POST" });
  },
  removeFavorite(restaurantId) {
    return this.request(`/favorites/${restaurantId}`, { method: "DELETE" });
  },

  // Reviews
  getRestaurantReviews(id) { return this.request(`/reviews/restaurant/${id}`, { auth: false }); },
  createReview(orderId, rating, comment) {
    return this.request("/reviews", { method: "POST", body: { orderId, rating, comment } });
  },
  getMyReview(orderId) { return this.request(`/reviews/my/${orderId}`); },

  // Feedback
  submitFeedback(orderId, foodRating, riderRating, comment) {
    return this.request("/feedback", {
      method: "POST",
      body: { orderId, foodRating, riderRating, comment }
    });
  },
  getMyFeedback(orderId) {
    return this.request(`/feedback/my/${orderId}`);
  }
};