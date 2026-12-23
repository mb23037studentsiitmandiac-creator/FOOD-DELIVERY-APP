// ===== Socket.io client helper =====
const SocketClient = {
  socket: null,
  listeners: [],
  riderListeners: [],
  newOrderListeners: [],
  availableListeners: [],
  assignedListeners: [],

  connect() {
    if (this.socket) return this.socket;
    if (typeof io === "undefined") {
      console.warn("Socket.io script not loaded");
      return null;
    }
    this.socket = io();

    const key = (() => {
      if (location.pathname.startsWith("/admin")) return "foodkart_admin_token";
      if (location.pathname.startsWith("/owner")) return "foodkart_owner_token";
      if (location.pathname.startsWith("/rider")) return "foodkart_rider_token";
      return "foodkart_customer_token";
    })();
    const token = localStorage.getItem(key);
    
    
    try {
      if (token) {
        const payload = JSON.parse(atob(token.split(".")[1]));
        if (payload.id) this.socket.emit("join", payload.id);
      }
    } catch {}

    this.socket.on("order:status", (p) => this.listeners.forEach(fn => { try { fn(p); } catch {} }));
    this.socket.on("rider:location", (p) => this.riderListeners.forEach(fn => { try { fn(p); } catch {} }));
    this.socket.on("order:new", (p) => this.newOrderListeners.forEach(fn => { try { fn(p); } catch {} }));
    this.socket.on("order:available", (p) => this.availableListeners.forEach(fn => { try { fn(p); } catch {} }));
    this.socket.on("order:assigned", (p) => this.assignedListeners.forEach(fn => { try { fn(p); } catch {} }));

    return this.socket;
  },

  joinOrder(orderId) {
    if (!this.socket) this.connect();
    if (this.socket) this.socket.emit("joinOrder", orderId);
  },

  leaveOrder(orderId) {
    if (this.socket) this.socket.emit("leaveOrder", orderId);
  },

  onOrderStatus(cb) { this.listeners.push(cb); },
  onRiderLocation(cb) { this.riderListeners.push(cb); },
  onNewOrder(cb) { this.newOrderListeners.push(cb); },
  onOrderAvailable(cb) { this.availableListeners.push(cb); },
  onOrderAssigned(cb) { this.assignedListeners.push(cb); },

  riderGoOnline(riderId) {
    if (!this.socket) this.connect();
    if (this.socket) this.socket.emit("rider:online", riderId);
  },

  riderGoOffline() {
    if (this.socket) this.socket.emit("rider:offline");
  }
};