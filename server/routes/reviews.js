const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();

// GET /api/reviews/restaurant/:id — public
router.get("/restaurant/:id", (req, res) => {
  const rid = Number(req.params.id);
  const rows = db.prepare(`
    SELECT r.id, r.rating, r.comment, r.created_at, u.name AS user_name
    FROM reviews r
    JOIN users u ON u.id = r.user_id
    WHERE r.restaurant_id = ?
    ORDER BY r.created_at DESC
  `).all(rid);

  const avg = db.prepare(
    "SELECT AVG(rating) AS avg, COUNT(*) AS count FROM reviews WHERE restaurant_id = ?"
  ).get(rid);

  res.json({
    reviews: rows.map(r => ({
      id: r.id,
      rating: r.rating,
      comment: r.comment,
      userName: r.user_name,
      createdAt: r.created_at * 1000
    })),
    average: avg.avg ? +avg.avg.toFixed(1) : null,
    count: avg.count
  });
});

// POST /api/reviews  { orderId, rating, comment } — auth required
router.post("/", requireAuth, (req, res) => {
  const { orderId, rating, comment } = req.body || {};
  if (!orderId) return res.status(400).json({ error: "orderId required" });
  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({ error: "rating must be 1-5" });
  }

  const order = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND user_id = ?"
  ).get(orderId, req.user.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.status !== "delivered") {
    return res.status(400).json({ error: "You can only review delivered orders" });
  }

  const existing = db.prepare("SELECT id FROM reviews WHERE order_id = ?").get(orderId);
  if (existing) return res.status(409).json({ error: "You already reviewed this order" });

  const info = db.prepare(
    "INSERT INTO reviews (user_id, restaurant_id, order_id, rating, comment) VALUES (?,?,?,?,?)"
  ).run(req.user.id, order.restaurant_id, orderId, Number(rating), comment || "");

  // Recalculate restaurant average rating
  const avg = db.prepare(
    "SELECT AVG(rating) AS avg FROM reviews WHERE restaurant_id = ?"
  ).get(order.restaurant_id);
  db.prepare("UPDATE restaurants SET rating = ? WHERE id = ?")
    .run(+avg.avg.toFixed(1), order.restaurant_id);

  res.status(201).json({ ok: true, reviewId: info.lastInsertRowid });
});

// GET /api/reviews/my/:orderId — check if user reviewed an order
router.get("/my/:orderId", requireAuth, (req, res) => {
  const row = db.prepare(
    "SELECT id, rating, comment FROM reviews WHERE order_id = ? AND user_id = ?"
  ).get(req.params.orderId, req.user.id);
  res.json({ review: row || null });
});

module.exports = router;