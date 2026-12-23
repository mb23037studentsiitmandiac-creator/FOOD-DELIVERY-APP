// ===== Customer feedback routes =====
const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

// POST /api/feedback
// Body: { orderId, foodRating, riderRating, comment }
router.post("/", (req, res) => {
  const { orderId, foodRating, riderRating, comment } = req.body || {};

  if (!orderId) return res.status(400).json({ error: "orderId required" });
  if (!foodRating || foodRating < 1 || foodRating > 5) {
    return res.status(400).json({ error: "foodRating must be 1-5" });
  }
  if (!riderRating || riderRating < 1 || riderRating > 5) {
    return res.status(400).json({ error: "riderRating must be 1-5" });
  }

  const order = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND user_id = ?"
  ).get(orderId, req.user.id);
  if (!order) return res.status(404).json({ error: "Order not found" });
  if (order.status !== "delivered") {
    return res.status(400).json({ error: "You can only rate delivered orders" });
  }

  const existing = db.prepare(
    "SELECT id FROM feedback WHERE order_id = ?"
  ).get(orderId);
  if (existing) return res.status(409).json({ error: "Feedback already submitted for this order" });

  const info = db.prepare(`
    INSERT INTO feedback (
      order_id, user_id, rider_id, rider_name, restaurant_id, restaurant_name,
      food_rating, rider_rating, comment
    ) VALUES (?,?,?,?,?,?,?,?,?)
  `).run(
    orderId,
    req.user.id,
    order.rider_id || null,
    order.rider_name || null,
    order.restaurant_id,
    order.restaurant_name,
    foodRating,
    riderRating,
    comment || ""
  );

  res.status(201).json({
    ok: true,
    feedbackId: info.lastInsertRowid,
    message: "Thanks for your feedback! ⭐"
  });
});

// GET /api/feedback/my/:orderId — check if user already submitted
router.get("/my/:orderId", (req, res) => {
  const row = db.prepare(
    "SELECT id, food_rating, rider_rating, comment FROM feedback WHERE order_id = ? AND user_id = ?"
  ).get(req.params.orderId, req.user.id);
  res.json({ feedback: row || null });
});

module.exports = router;