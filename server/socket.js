// ===== Socket.io real-time server =====
const { Server } = require("socket.io");

let io = null;

function initSocket(httpServer) {
  io = new Server(httpServer, {
    cors: { origin: "*", methods: ["GET", "POST"] }
  });

  io.on("connection", (socket) => {
    // Personal room (order status notifications for a user)
    socket.on("join", (userId) => {
      if (userId) socket.join(`user:${userId}`);
    });

    // Order room (tracking modal for a specific order)
    socket.on("joinOrder", (orderId) => {
      if (orderId) socket.join(`order:${orderId}`);
    });
    socket.on("leaveOrder", (orderId) => {
      if (orderId) socket.leave(`order:${orderId}`);
    });

    // Riders go online/offline → shared "riders" room
    socket.on("rider:online", (riderId) => {
      if (riderId) socket.join("riders");
      const count = (io.sockets.adapter.rooms.get("riders") || { size: 0 }).size;
      io.emit("riders:count", count);
    });
    socket.on("rider:offline", () => {
      socket.leave("riders");
      const count = (io.sockets.adapter.rooms.get("riders") || { size: 0 }).size;
      io.emit("riders:count", count);
    });

    socket.on("disconnect", () => {});
  });

  return io;
}

function getIO() {
  return io;
}

// Order status update to customer + order room
function emitOrderStatus(order) {
  if (!io) return;
  const payload = {
    orderId: order.id,
    status: order.status,
    restaurantName: order.restaurant_name || order.restaurantName,
    updatedAt: Date.now()
  };
  io.to(`order:${order.id}`).emit("order:status", payload);
  if (order.user_id) io.to(`user:${order.user_id}`).emit("order:status", payload);
}

// Live rider GPS to customer tracking modal
function emitRiderLocation(orderId, lat, lng) {
  if (!io) return;
  io.to(`order:${orderId}`).emit("rider:location", { orderId, lat, lng, t: Date.now() });
}

// Notify all online owners/admins about a newly placed order
function emitNewOrder(order) {
  if (!io) return;
  const payload = {
    orderId: order.id,
    restaurantId: order.restaurant_id,
    restaurantName: order.restaurant_name,
    grandTotal: order.grand_total,
    status: order.status,
    createdAt: Date.now()
  };
  io.emit("order:new", payload);
}

// When owner confirms, notify all online riders
function emitOrderAvailable(order) {
  if (!io) return;
  const payload = {
    orderId: order.id,
    restaurantName: order.restaurant_name,
    grandTotal: order.grand_total,
    status: order.status,
    createdAt: Date.now()
  };
  io.to("riders").emit("order:available", payload);
}

// When a rider accepts, notify the customer
function emitOrderAssigned(order, riderName) {
  if (!io) return;
  const payload = {
    orderId: order.id,
    riderName,
    status: order.status
  };
  io.to(`order:${order.id}`).emit("order:assigned", payload);
  if (order.user_id) io.to(`user:${order.user_id}`).emit("order:assigned", payload);
}

module.exports = {
  initSocket,
  getIO,
  emitOrderStatus,
  emitRiderLocation,
  emitNewOrder,
  emitOrderAvailable,
  emitOrderAssigned
};