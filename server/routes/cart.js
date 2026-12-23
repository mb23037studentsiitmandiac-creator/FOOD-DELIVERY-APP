const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth); // all cart routes require login

function getCartForUser(userId) {
  const rows = db.prepare(`
    SELECT ci.id, ci.quantity, ci.menu_item_id, mi.name, mi.price, mi.type,
           mi.restaurant_id, r.name AS restaurant_name, r.delivery_fee
    FROM cart_items ci
    JOIN menu_items mi ON mi.id = ci.menu_item_id
    JOIN restaurants r ON r.id = mi.restaurant_id
    WHERE ci.user_id = ?
    ORDER BY ci.id
  `).all(userId);

  const items = rows.map(r => ({
    id: r.id,
    restaurantId: r.restaurant_id,
    restaurantName: r.restaurant_name,
    menuItemId: r.menu_item_id,
    name: r.name,
    price: r.price,
    type: r.type,
    quantity: r.quantity
  }));

  const deliveryFee = rows.length ? rows[0].delivery_fee : 0;
  const itemTotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const taxes = itemTotal * 0.05;
  const grandTotal = itemTotal + deliveryFee + taxes;

  return {
    items,
    itemTotal,
    deliveryFee,
    taxes,
    grandTotal,
    count: items.reduce((s, i) => s + i.quantity, 0)
  };
}

// GET /api/cart
router.get("/", (req, res) => {
  res.json(getCartForUser(req.user.id));
});

// POST /api/cart  { menuItemId, quantity? }
router.post("/", (req, res) => {
  const { menuItemId, quantity = 1 } = req.body || {};
  if (!menuItemId) return res.status(400).json({ error: "menuItemId is required" });

  const menuItem = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(menuItemId);
  if (!menuItem) return res.status(404).json({ error: "Menu item not found" });

  // Enforce single-restaurant cart
  const existingCart = db.prepare(`
    SELECT mi.restaurant_id
    FROM cart_items ci
    JOIN menu_items mi ON mi.id = ci.menu_item_id
    WHERE ci.user_id = ?
    LIMIT 1
  `).get(req.user.id);

  if (existingCart && existingCart.restaurant_id !== menuItem.restaurant_id) {
    if (!req.body.replace) {
      return res.status(409).json({
        error: "CART_RESTAURANT_CONFLICT",
        message: "Your cart has items from another restaurant. Send replace:true to clear it."
      });
    }
    db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(req.user.id);
  }

  // Insert or increment
  const existing = db.prepare(
    "SELECT * FROM cart_items WHERE user_id = ? AND menu_item_id = ?"
  ).get(req.user.id, menuItemId);

  if (existing) {
    db.prepare("UPDATE cart_items SET quantity = quantity + ? WHERE id = ?")
      .run(quantity, existing.id);
  } else {
    db.prepare(
      "INSERT INTO cart_items (user_id, restaurant_id, menu_item_id, quantity) VALUES (?, ?, ?, ?)"
    ).run(req.user.id, menuItem.restaurant_id, menuItemId, quantity);
  }

  res.json(getCartForUser(req.user.id));
});

// PATCH /api/cart/:menuItemId  { delta: +1 | -1 }
router.patch("/:menuItemId", (req, res) => {
  const { delta } = req.body || {};
  if (delta !== 1 && delta !== -1) {
    return res.status(400).json({ error: "delta must be 1 or -1" });
  }
  const row = db.prepare(
    "SELECT * FROM cart_items WHERE user_id = ? AND menu_item_id = ?"
  ).get(req.user.id, req.params.menuItemId);
  if (!row) return res.status(404).json({ error: "Item not in cart" });

  const newQty = row.quantity + delta;
  if (newQty <= 0) {
    db.prepare("DELETE FROM cart_items WHERE id = ?").run(row.id);
  } else {
    db.prepare("UPDATE cart_items SET quantity = ? WHERE id = ?").run(newQty, row.id);
  }
  res.json(getCartForUser(req.user.id));
});

// DELETE /api/cart/:menuItemId
router.delete("/:menuItemId", (req, res) => {
  db.prepare("DELETE FROM cart_items WHERE user_id = ? AND menu_item_id = ?")
    .run(req.user.id, req.params.menuItemId);
  res.json(getCartForUser(req.user.id));
});

// DELETE /api/cart  (clear all)
router.delete("/", (req, res) => {
  db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(req.user.id);
  res.json(getCartForUser(req.user.id));
});

module.exports = router;