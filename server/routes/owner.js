// ===== Owner routes =====
const express = require("express");
const db = require("../db");
const { requireOwner } = require("../middleware/auth");
const { emitOrderStatus, emitOrderAvailable } = require("../socket");

const router = express.Router();
router.use(requireOwner);

const STATUSES = ["placed", "confirmed", "preparing", "ontheway", "delivered"];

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
    lng: row.lng,
    ownerId: row.owner_id,
    isOpen: row.is_open !== 0
  };
}

function getMyRestaurant(userId) {
  return db.prepare("SELECT * FROM restaurants WHERE owner_id = ?").get(userId);
}

// ===== MY RESTAURANT =====
router.get("/restaurant", (req, res) => {
  const row = getMyRestaurant(req.user.id);
  if (!row) return res.json({ restaurant: null, menu: [] });
  const menu = db.prepare(
    "SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY id"
  ).all(row.id);
  res.json({
    restaurant: mapRestaurant(row),
    menu: menu.map(m => ({ id: m.id, name: m.name, price: m.price, type: m.type, image: m.image }))
  });
});

router.post("/restaurant", (req, res) => {
  const existing = getMyRestaurant(req.user.id);
  if (existing) return res.status(409).json({ error: "You already have a restaurant" });

  const {
    name, cuisines, rating = 4.0, deliveryTime = "25-35 min",
    deliveryFee = 2.99, isVeg = false, hasOffer = false, offerText = "",
    fastDelivery = false, budgetFriendly = false, image = "",
    lat = 19.0760, lng = 72.8777
  } = req.body || {};

  if (!name) return res.status(400).json({ error: "name is required" });
  if (!Array.isArray(cuisines) || cuisines.length === 0) {
    return res.status(400).json({ error: "cuisines must be a non-empty array" });
  }

  const info = db.prepare(`
    INSERT INTO restaurants
    (name, cuisines, rating, delivery_time, delivery_fee, is_veg, has_offer, offer_text,
     fast_delivery, budget_friendly, image, lat, lng, owner_id)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    name.trim(), JSON.stringify(cuisines), rating, deliveryTime, deliveryFee,
    isVeg ? 1 : 0, hasOffer ? 1 : 0, offerText || null,
    fastDelivery ? 1 : 0, budgetFriendly ? 1 : 0,
    image || null, lat, lng, req.user.id
  );
  const row = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ restaurant: mapRestaurant(row) });
});

router.put("/restaurant", (req, res) => {
  const row = getMyRestaurant(req.user.id);
  if (!row) return res.status(404).json({ error: "No restaurant found" });

  const b = req.body || {};
  db.prepare(`
    UPDATE restaurants SET
      name=?, cuisines=?, rating=?, delivery_time=?, delivery_fee=?,
      is_veg=?, has_offer=?, offer_text=?, fast_delivery=?, budget_friendly=?,
      image=?, lat=?, lng=?, is_open=?
    WHERE id=?
  `).run(
    b.name ?? row.name,
    b.cuisines !== undefined ? JSON.stringify(b.cuisines) : row.cuisines,
    b.rating ?? row.rating,
    b.deliveryTime ?? row.delivery_time,
    b.deliveryFee ?? row.delivery_fee,
    b.isVeg !== undefined ? (b.isVeg ? 1 : 0) : row.is_veg,
    b.hasOffer !== undefined ? (b.hasOffer ? 1 : 0) : row.has_offer,
    b.offerText !== undefined ? (b.offerText || null) : row.offer_text,
    b.fastDelivery !== undefined ? (b.fastDelivery ? 1 : 0) : row.fast_delivery,
    b.budgetFriendly !== undefined ? (b.budgetFriendly ? 1 : 0) : row.budget_friendly,
    b.image !== undefined ? b.image : row.image,
    b.lat ?? row.lat,
    b.lng ?? row.lng,
    b.isOpen !== undefined ? (b.isOpen ? 1 : 0) : row.is_open,
    row.id
  );
  const fresh = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(row.id);
  res.json({ restaurant: mapRestaurant(fresh) });
});

// ===== MY MENU =====
router.get("/menu", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) return res.json({ menu: [] });
  const items = db.prepare(
    "SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY id"
  ).all(rest.id);
  res.json({
    menu: items.map(m => ({ id: m.id, name: m.name, price: m.price, type: m.type, image: m.image }))
  });
});

router.post("/menu", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) return res.status(400).json({ error: "Create your restaurant first" });

  const { name, price, type = "Veg", image = "" } = req.body || {};
  if (!name) return res.status(400).json({ error: "name is required" });
  if (price === undefined || isNaN(Number(price))) {
    return res.status(400).json({ error: "price must be a number" });
  }
  const info = db.prepare(
    "INSERT INTO menu_items (restaurant_id, name, price, type, image) VALUES (?,?,?,?,?)"
  ).run(rest.id, name.trim(), Number(price), type, image || null);
  const row = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({
    item: { id: row.id, name: row.name, price: row.price, type: row.type, image: row.image }
  });
});

router.put("/menu/:id", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) return res.status(404).json({ error: "No restaurant" });

  const row = db.prepare(
    "SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?"
  ).get(req.params.id, rest.id);
  if (!row) return res.status(404).json({ error: "Menu item not found in your restaurant" });

  const b = req.body || {};
  db.prepare("UPDATE menu_items SET name=?, price=?, type=?, image=? WHERE id=?")
    .run(
      b.name ?? row.name,
      b.price !== undefined ? Number(b.price) : row.price,
      b.type ?? row.type,
      b.image !== undefined ? b.image : row.image,
      row.id
    );
  const fresh = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(row.id);
  res.json({
    item: { id: fresh.id, name: fresh.name, price: fresh.price, type: fresh.type, image: fresh.image }
  });
});

router.delete("/menu/:id", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) return res.status(404).json({ error: "No restaurant" });

  const row = db.prepare(
    "SELECT * FROM menu_items WHERE id = ? AND restaurant_id = ?"
  ).get(req.params.id, rest.id);
  if (!row) return res.status(404).json({ error: "Menu item not found in your restaurant" });

  db.prepare("DELETE FROM cart_items WHERE menu_item_id = ?").run(row.id);
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(row.id);
  res.json({ ok: true });
});

// ===== MY ORDERS =====
router.get("/orders", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) return res.json({ orders: [] });

  const { status } = req.query;
  let rows;
  if (status && STATUSES.includes(status)) {
    rows = db.prepare(
      "SELECT * FROM orders WHERE restaurant_id = ? AND status = ? ORDER BY created_at DESC"
    ).all(rest.id, status);
  } else {
    rows = db.prepare(
      "SELECT * FROM orders WHERE restaurant_id = ? ORDER BY created_at DESC"
    ).all(rest.id);
  }

  const orders = rows.map(row => {
    const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);
    const user = db.prepare("SELECT email FROM users WHERE id = ?").get(row.user_id);
    return {
      id: row.id,
      userEmail: user?.email,
      restaurantId: row.restaurant_id,
      restaurantName: row.restaurant_name,
      items: items.map(i => ({ name: i.name, price: i.price, quantity: i.quantity, type: i.type })),
      itemTotal: row.item_total,
      deliveryFee: row.delivery_fee,
      taxes: row.taxes,
      discount: row.discount || 0,
      couponCode: row.coupon_code || null,
      grandTotal: row.grand_total,
      address: {
        name: row.address_name, phone: row.address_phone,
        address: row.address_line, lat: row.address_lat, lng: row.address_lng
      },
      payment: row.payment_method,
      paymentStatus: row.payment_status || "pending",
      paymentTxnId: row.payment_txn_id || null,
      riderId: row.rider_id || null,
      riderName: row.rider_name || null,
      riderImage: row.rider_image || null,
      ownerApproved: !!row.owner_approved,
      status: row.status,
      createdAt: row.created_at * 1000
    };
  });
  res.json({ orders });
});

router.patch("/orders/:id/status", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) return res.status(404).json({ error: "No restaurant" });

  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status" });

  const row = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND restaurant_id = ?"
  ).get(req.params.id, rest.id);
  if (!row) return res.status(404).json({ error: "Order not found for your restaurant" });

  const curIdx = STATUSES.indexOf(row.status);
  const newIdx = STATUSES.indexOf(status);
  if (newIdx < curIdx) return res.status(400).json({ error: "Cannot move status backwards" });

  db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, row.id);

  if (status === "confirmed") {
    db.prepare("UPDATE orders SET owner_approved = 1 WHERE id = ?").run(row.id);
    const justConfirmed = db.prepare("SELECT * FROM orders WHERE id = ?").get(row.id);
    emitOrderAvailable(justConfirmed);
  }

  if (status === "delivered" && row.payment_status === "pending") {
    const txn = "COD-" + Date.now().toString().slice(-6);
    db.prepare("UPDATE orders SET payment_status = 'paid', payment_txn_id = ? WHERE id = ?")
      .run(txn, row.id);
  }

  const fresh = db.prepare("SELECT * FROM orders WHERE id = ?").get(row.id);
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);
  const user = db.prepare("SELECT email FROM users WHERE id = ?").get(fresh.user_id);

  emitOrderStatus(fresh);

  res.json({
    order: {
      id: fresh.id,
      userEmail: user?.email,
      restaurantName: fresh.restaurant_name,
      items: items.map(i => ({ name: i.name, price: i.price, quantity: i.quantity, type: i.type })),
      grandTotal: fresh.grand_total,
      payment: fresh.payment_method,
      paymentStatus: fresh.payment_status,
      paymentTxnId: fresh.payment_txn_id,
      riderId: fresh.rider_id,
      riderName: fresh.rider_name,
      riderImage: fresh.rider_image,
      ownerApproved: !!fresh.owner_approved,
      status: fresh.status
    }
  });
});

// ===== OWNER ANALYTICS =====
router.get("/analytics", (req, res) => {
  const rest = getMyRestaurant(req.user.id);
  if (!rest) {
    return res.json({
      kpis: { totalRevenue: 0, avgOrderValue: 0, totalOrders: 0, deliveredOrders: 0, completionRate: 0 },
      dailyOrders: [],
      topItems: [],
      statusMap: { placed: 0, confirmed: 0, preparing: 0, ontheway: 0, delivered: 0 }
    });
  }

  const range = req.query.range === "30d" ? 30 : 7;
  const days = [];
  for (let i = range - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(d.toISOString().slice(0, 10));
  }

  const dailyOrders = days.map(dayStr => {
    const start = Math.floor(new Date(dayStr + "T00:00:00Z").getTime() / 1000);
    const end = start + 86400;
    const row = db.prepare(
      "SELECT COUNT(*) c, COALESCE(SUM(grand_total),0) rev FROM orders WHERE restaurant_id = ? AND created_at >= ? AND created_at < ?"
    ).get(rest.id, start, end);
    return { day: dayStr, orders: row.c, revenue: +row.rev.toFixed(2) };
  });

  const topItems = db.prepare(`
    SELECT oi.name, SUM(oi.quantity) qty, SUM(oi.quantity * oi.price) rev
    FROM order_items oi
    JOIN orders o ON o.id = oi.order_id
    WHERE o.restaurant_id = ?
    GROUP BY oi.name
    ORDER BY qty DESC LIMIT 5
  `).all(rest.id);

  const statusMix = db.prepare(`
    SELECT status, COUNT(*) c FROM orders WHERE restaurant_id = ? GROUP BY status
  `).all(rest.id);
  const statusMap = {};
  STATUSES.forEach(s => statusMap[s] = 0);
  statusMix.forEach(r => { if (statusMap[r.status] !== undefined) statusMap[r.status] = r.c; });

  const totalRevenue = db.prepare(
    "SELECT COALESCE(SUM(grand_total),0) r FROM orders WHERE restaurant_id = ? AND status != 'placed'"
  ).get(rest.id).r;
  const avgOrderValue = db.prepare(
    "SELECT COALESCE(AVG(grand_total),0) a FROM orders WHERE restaurant_id = ?"
  ).get(rest.id).a;
  const totalOrders = db.prepare(
    "SELECT COUNT(*) c FROM orders WHERE restaurant_id = ?"
  ).get(rest.id).c;
  const deliveredOrders = db.prepare(
    "SELECT COUNT(*) c FROM orders WHERE restaurant_id = ? AND status = 'delivered'"
  ).get(rest.id).c;
  const completionRate = totalOrders > 0 ? +((deliveredOrders / totalOrders) * 100).toFixed(1) : 0;

  res.json({
    kpis: {
      totalRevenue: +totalRevenue.toFixed(2),
      avgOrderValue: +avgOrderValue.toFixed(2),
      totalOrders,
      deliveredOrders,
      completionRate
    },
    dailyOrders,
    topItems: topItems.map(t => ({ name: t.name, qty: t.qty, revenue: +t.rev.toFixed(2) })),
    statusMap
  });
});

module.exports = router;