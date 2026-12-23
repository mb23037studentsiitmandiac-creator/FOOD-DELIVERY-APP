// ===== Rider routes =====
const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");
const { emitOrderStatus, emitRiderLocation, emitOrderAssigned } = require("../socket");

const router = express.Router();
router.use(requireAuth);

function requireRider(req, res, next) {
  const row = db.prepare("SELECT role FROM users WHERE id = ?").get(req.user.id);
  if (!row || row.role !== "rider") {
    return res.status(403).json({ error: "Rider access required" });
  }
  next();
}

function mapRiderOrder(row) {
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);
  return {
    id: row.id,
    userEmail: row.user_email,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    restaurantLat: row.restaurant_lat,
    restaurantLng: row.restaurant_lng,
    items: items.map(i => ({
      name: i.name, price: i.price, quantity: i.quantity, type: i.type
    })),
    itemTotal: row.item_total,
    deliveryFee: row.delivery_fee,
    taxes: row.taxes,
    grandTotal: row.grand_total,
    payment: row.payment_method,
    paymentStatus: row.payment_status,
    status: row.status,
    ownerApproved: !!row.owner_approved,
    riderName: row.rider_name || null,
    riderImage: row.rider_image || null,
    address: {
      name: row.address_name,
      phone: row.address_phone,
      address: row.address_line,
      lat: row.address_lat,
      lng: row.address_lng
    },
    createdAt: row.created_at * 1000
  };
}

// GET /api/riders/orders
router.get("/orders", requireRider, (req, res) => {
  const assigned = db.prepare(`
    SELECT o.*, u.email AS user_email
    FROM orders o JOIN users u ON u.id = o.user_id
    WHERE o.rider_id = ? AND o.status != 'delivered'
    ORDER BY o.created_at DESC
  `).all(req.user.id);

  const available = db.prepare(`
    SELECT o.*, u.email AS user_email
    FROM orders o JOIN users u ON u.id = o.user_id
    WHERE o.rider_id IS NULL
      AND o.owner_approved = 1
      AND o.status IN ('confirmed', 'preparing')
    ORDER BY o.created_at DESC
  `).all();

  res.json({
    assigned: assigned.map(mapRiderOrder),
    available: available.map(mapRiderOrder)
  });
});

// POST /api/riders/orders/:id/accept  (race-safe)
router.post("/orders/:id/accept", requireRider, (req, res) => {
  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Order not found" });

  if (!row.owner_approved) {
    return res.status(409).json({ error: "Order has not been approved by the restaurant yet" });
  }
  if (!["confirmed", "preparing"].includes(row.status)) {
    return res.status(409).json({ error: "Order is not in an acceptable state" });
  }
  if (row.rider_id && row.rider_id !== req.user.id) {
    return res.status(409).json({ error: "Another rider already accepted this order" });
  }

  const rider = db.prepare("SELECT name, profile_image FROM users WHERE id = ?").get(req.user.id);
  const riderName = rider?.name || "Delivery Partner";
  const riderImage = rider?.profile_image || null;

  const info = db.prepare(
    "UPDATE orders SET rider_id = ?, rider_name = ?, rider_image = ? WHERE id = ? AND rider_id IS NULL"
  ).run(req.user.id, riderName, riderImage, row.id);

  if (info.changes === 0) {
    return res.status(409).json({ error: "Too late — another rider just took this order" });
  }

  const fresh = db.prepare("SELECT * FROM orders WHERE id = ?").get(row.id);
  emitOrderAssigned(fresh, riderName, riderImage);

  res.json({ ok: true, orderId: row.id });
});

// PATCH /api/riders/orders/:id/status
router.patch("/orders/:id/status", requireRider, (req, res) => {
  const { status } = req.body || {};
  if (!["ontheway", "delivered"].includes(status)) {
    return res.status(400).json({ error: "Invalid status (allowed: ontheway, delivered)" });
  }

  const row = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND rider_id = ?"
  ).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: "Order not found or not assigned to you" });

  const order = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
  const curIdx = order.indexOf(row.status);
  const newIdx = order.indexOf(status);
  if (newIdx < curIdx) return res.status(400).json({ error: "Cannot move status backwards" });

  db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, row.id);

  if (status === "delivered" && row.payment_status === "pending") {
    const txn = "COD-" + Date.now().toString().slice(-6);
    db.prepare(
      "UPDATE orders SET payment_status = 'paid', payment_txn_id = ? WHERE id = ?"
    ).run(txn, row.id);
  }

  const fresh = db.prepare("SELECT * FROM orders WHERE id = ?").get(row.id);
  emitOrderStatus(fresh);

  res.json({ ok: true, orderId: row.id, status });
});

// POST /api/riders/location
router.post("/location", requireRider, (req, res) => {
  const { orderId, lat, lng } = req.body || {};
  if (!orderId || lat == null || lng == null) {
    return res.status(400).json({ error: "orderId, lat, lng are required" });
  }
  const row = db.prepare(
    "SELECT id FROM orders WHERE id = ? AND rider_id = ?"
  ).get(orderId, req.user.id);
  if (!row) return res.status(403).json({ error: "Not your order" });

  emitRiderLocation(orderId, lat, lng);
  res.json({ ok: true });
});

// ===== Rider sees feedback for their deliveries =====
router.get("/feedback", requireRider, (req, res) => {
  const rows = db.prepare(`
    SELECT f.*, u.name AS user_name, u.email AS user_email, u.phone AS user_phone
    FROM feedback f
    JOIN users u ON u.id = f.user_id
    WHERE f.rider_id = ?
    ORDER BY f.created_at DESC
  `).all(req.user.id);

  res.json({
    feedback: rows.map(f => ({
      id: f.id,
      orderId: f.order_id,
      customerName: f.user_name,
      customerEmail: f.user_email,
      customerPhone: f.user_phone,
      riderName: f.rider_name,
      restaurantName: f.restaurant_name,
      foodRating: f.food_rating,
      riderRating: f.rider_rating,
      comment: f.comment || "",
      createdAt: f.created_at * 1000
    })),
    averageRiderRating: rows.length
      ? +(rows.reduce((s, r) => s + r.rider_rating, 0) / rows.length).toFixed(1)
      : 0,
    totalFeedback: rows.length
  });
});

module.exports = router;