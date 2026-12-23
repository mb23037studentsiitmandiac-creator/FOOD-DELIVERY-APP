const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

// GET /api/favorites
router.get("/", (req, res) => {
  const rows = db.prepare(
    "SELECT restaurant_id FROM favorites WHERE user_id = ?"
  ).all(req.user.id);
  res.json({ favorites: rows.map(r => r.restaurant_id) });
});

// POST /api/favorites/:restaurantId
router.post("/:restaurantId", (req, res) => {
  const rid = Number(req.params.restaurantId);
  const exists = db.prepare("SELECT 1 FROM restaurants WHERE id = ?").get(rid);
  if (!exists) return res.status(404).json({ error: "Restaurant not found" });

  db.prepare(
    "INSERT OR IGNORE INTO favorites (user_id, restaurant_id) VALUES (?, ?)"
  ).run(req.user.id, rid);
  res.json({ ok: true, favorited: true });
});

// DELETE /api/favorites/:restaurantId
router.delete("/:restaurantId", (req, res) => {
  const rid = Number(req.params.restaurantId);
  db.prepare(
    "DELETE FROM favorites WHERE user_id = ? AND restaurant_id = ?"
  ).run(req.user.id, rid);
  res.json({ ok: true, favorited: false });
});

module.exports = router;