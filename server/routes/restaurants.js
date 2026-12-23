const express = require("express");
const db = require("../db");

const router = express.Router();

function mapRestaurant(row) {
  return {
    id: row.id,
    name: row.name,
    cuisines: JSON.parse(row.cuisines),
    rating: row.rating,
    deliveryTime: row.delivery_time,
    deliveryFee: row.delivery_fee,
    isVeg: !!row.is_veg,
    hasOffer: !!row.has_offer,
    offerText: row.offer_text || "",
    fastDelivery: !!row.fast_delivery,
    budgetFriendly: !!row.budget_friendly,
    image: row.image,
    lat: row.lat,
    lng: row.lng
  };
}

function mapMenuItem(row) {
  return { id: row.id, name: row.name, price: row.price, type: row.type };
}

// GET /api/restaurants?filter=&q=
router.get("/", (req, res) => {
  const { filter, q } = req.query;
  let rows = db.prepare("SELECT * FROM restaurants").all();

  if (filter === "rating") rows = rows.filter(r => r.rating >= 4.0);
  else if (filter === "fast") rows = rows.filter(r => r.fast_delivery);
  else if (filter === "offer") rows = rows.filter(r => r.has_offer);
  else if (filter === "veg") rows = rows.filter(r => r.is_veg);
  else if (filter === "budget") rows = rows.filter(r => r.budget_friendly);

  if (q && q.trim()) {
    const needle = q.trim().toLowerCase();
    rows = rows.filter(r => {
      const cuisines = JSON.parse(r.cuisines).join(" ").toLowerCase();
      return r.name.toLowerCase().includes(needle) || cuisines.includes(needle);
    });
  }

  res.json({ restaurants: rows.map(mapRestaurant) });
});

// GET /api/restaurants/:id  (includes menu)
router.get("/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Restaurant not found" });

  const items = db.prepare(
    "SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY id"
  ).all(row.id);

  res.json({ restaurant: { ...mapRestaurant(row), menu: items.map(mapMenuItem) } });
});

module.exports = router;