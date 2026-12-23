// ===== Admin routes =====
const express = require("express");
const db = require("../db");
const { requireAdmin } = require("../middleware/auth");
const { emitOrderStatus, emitOrderAvailable } = require("../socket");

const router = express.Router();
router.use(requireAdmin);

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
    ownerId: row.owner_id || null,
    isOpen: row.is_open !== 0
  };
}

function mapOrder(row, items, userEmail) {
  return {
    id: row.id,
    userId: row.user_id,
    userEmail: userEmail || null,
    restaurantId: row.restaurant_id,
    restaurantName: row.restaurant_name,
    items: items.map(i => ({
      name: i.name, price: i.price, quantity: i.quantity, type: i.type
    })),
    itemTotal: row.item_total,
    deliveryFee: row.delivery_fee,
    taxes: row.taxes,
    discount: row.discount || 0,
    couponCode: row.coupon_code || null,
    grandTotal: row.grand_total,
    address: {
      name: row.address_name,
      phone: row.address_phone,
      address: row.address_line,
      lat: row.address_lat,
      lng: row.address_lng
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
}

// ===== DASHBOARD =====
router.get("/stats", (req, res) => {
  const usersCount = db.prepare("SELECT COUNT(*) c FROM users").get().c;
  const restaurantsCount = db.prepare("SELECT COUNT(*) c FROM restaurants").get().c;
  const ordersCount = db.prepare("SELECT COUNT(*) c FROM orders").get().c;
  const menuCount = db.prepare("SELECT COUNT(*) c FROM menu_items").get().c;
  const revenue = db.prepare(
    "SELECT COALESCE(SUM(grand_total),0) r FROM orders WHERE status != 'placed'"
  ).get().r;

  const byStatus = {};
  STATUSES.forEach(s => {
    byStatus[s] = db.prepare("SELECT COUNT(*) c FROM orders WHERE status = ?").get(s).c;
  });

  res.json({
    users: usersCount,
    restaurants: restaurantsCount,
    menuItems: menuCount,
    orders: ordersCount,
    revenue: +revenue.toFixed(2),
    ordersByStatus: byStatus
  });
});

// ===== RESTAURANTS =====
router.get("/restaurants", (req, res) => {
  const rows = db.prepare("SELECT * FROM restaurants ORDER BY id").all();
  const withCounts = rows.map(r => {
    const menuCount = db.prepare(
      "SELECT COUNT(*) c FROM menu_items WHERE restaurant_id = ?"
    ).get(r.id).c;
    return { ...mapRestaurant(r), menuCount };
  });
  res.json({ restaurants: withCounts });
});

router.post("/restaurants", (req, res) => {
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
     fast_delivery, budget_friendly, image, lat, lng)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    name.trim(), JSON.stringify(cuisines), rating, deliveryTime, deliveryFee,
    isVeg ? 1 : 0, hasOffer ? 1 : 0, offerText || null,
    fastDelivery ? 1 : 0, budgetFriendly ? 1 : 0,
    image || null, lat, lng
  );
  const row = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({ restaurant: mapRestaurant(row) });
});

router.put("/restaurants/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Restaurant not found" });

  const b = req.body || {};
  db.prepare(`
    UPDATE restaurants SET
      name=?, cuisines=?, rating=?, delivery_time=?, delivery_fee=?,
      is_veg=?, has_offer=?, offer_text=?, fast_delivery=?, budget_friendly=?,
      image=?, lat=?, lng=?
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
    row.id
  );
  const fresh = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(row.id);
  res.json({ restaurant: mapRestaurant(fresh) });
});

router.delete("/restaurants/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Restaurant not found" });

  db.prepare("DELETE FROM order_items WHERE order_id IN (SELECT id FROM orders WHERE restaurant_id = ?)").run(row.id);
  db.prepare("DELETE FROM orders WHERE restaurant_id = ?").run(row.id);
  db.prepare("DELETE FROM cart_items WHERE restaurant_id = ?").run(row.id);
  db.prepare("DELETE FROM restaurants WHERE id = ?").run(row.id);

  res.json({ ok: true });
});

// ===== MENU ITEMS =====
router.get("/restaurants/:id/menu", (req, res) => {
  const restaurant = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(req.params.id);
  if (!restaurant) return res.status(404).json({ error: "Restaurant not found" });

  const items = db.prepare(
    "SELECT * FROM menu_items WHERE restaurant_id = ? ORDER BY id"
  ).all(restaurant.id);

  res.json({
    restaurant: mapRestaurant(restaurant),
    menu: items.map(i => ({ id: i.id, name: i.name, price: i.price, type: i.type, image: i.image }))
  });
});

router.post("/restaurants/:id/menu", (req, res) => {
  const restaurant = db.prepare("SELECT * FROM restaurants WHERE id = ?").get(req.params.id);
  if (!restaurant) return res.status(404).json({ error: "Restaurant not found" });

  const { name, price, type = "Veg", image = "" } = req.body || {};
  if (!name) return res.status(400).json({ error: "name is required" });
  if (price === undefined || isNaN(Number(price))) {
    return res.status(400).json({ error: "price must be a number" });
  }

  const info = db.prepare(
    "INSERT INTO menu_items (restaurant_id, name, price, type, image) VALUES (?,?,?,?,?)"
  ).run(restaurant.id, name.trim(), Number(price), type, image || null);

  const row = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(info.lastInsertRowid);
  res.status(201).json({
    item: { id: row.id, name: row.name, price: row.price, type: row.type, image: row.image }
  });
});

router.put("/menu/:menuItemId", (req, res) => {
  const row = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(req.params.menuItemId);
  if (!row) return res.status(404).json({ error: "Menu item not found" });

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

router.delete("/menu/:menuItemId", (req, res) => {
  const row = db.prepare("SELECT * FROM menu_items WHERE id = ?").get(req.params.menuItemId);
  if (!row) return res.status(404).json({ error: "Menu item not found" });
  db.prepare("DELETE FROM cart_items WHERE menu_item_id = ?").run(row.id);
  db.prepare("DELETE FROM menu_items WHERE id = ?").run(row.id);
  res.json({ ok: true });
});

// ===== ORDERS =====
router.get("/orders", (req, res) => {
  const { status } = req.query;
  let rows;
  if (status && STATUSES.includes(status)) {
    rows = db.prepare("SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC").all(status);
  } else {
    rows = db.prepare("SELECT * FROM orders ORDER BY created_at DESC").all();
  }

  const orders = rows.map(row => {
    const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);
    const user = db.prepare("SELECT email FROM users WHERE id = ?").get(row.user_id);
    return mapOrder(row, items, user?.email);
  });
  res.json({ orders });
});

router.patch("/orders/:id/status", (req, res) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status" });

  const row = db.prepare("SELECT * FROM orders WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Order not found" });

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

  res.json({ order: mapOrder(fresh, items, user?.email) });
});

// ===== USERS =====
router.get("/users", (req, res) => {
  const rows = db.prepare(
    "SELECT id, name, email, phone, role, is_admin, vehicle_type, vehicle_number, profile_image, created_at FROM users ORDER BY id DESC"
  ).all();
  res.json({
    users: rows.map(u => ({
      id: u.id,
      name: u.name,
      email: u.email,
      phone: u.phone,
      role: u.role || "customer",
      isAdmin: !!u.is_admin,
      vehicleType: u.vehicle_type || null,
      vehicleNumber: u.vehicle_number || null,
      profileImage: u.profile_image || null,
      createdAt: u.created_at * 1000
    }))
  });
});

// ===== COUPONS =====
router.get("/coupons", (req, res) => {
  const rows = db.prepare("SELECT * FROM coupons ORDER BY id DESC").all();
  res.json({
    coupons: rows.map(c => ({
      id: c.id, code: c.code, type: c.type, value: c.value,
      minOrder: c.min_order, maxDiscount: c.max_discount,
      active: !!c.active, expiresAt: c.expires_at ? c.expires_at * 1000 : null
    }))
  });
});

router.post("/coupons", (req, res) => {
  const { code, type = "percent", value, minOrder = 0, maxDiscount = null, expiresAt = null } = req.body || {};
  if (!code || value === undefined) {
    return res.status(400).json({ error: "code and value are required" });
  }
  try {
    const info = db.prepare(`
      INSERT INTO coupons (code, type, value, min_order, max_discount, expires_at, active)
      VALUES (?,?,?,?,?,?,1)
    `).run(
      code.trim().toUpperCase(), type, Number(value), Number(minOrder),
      maxDiscount ? Number(maxDiscount) : null,
      expiresAt ? Math.floor(new Date(expiresAt).getTime() / 1000) : null
    );
    const c = db.prepare("SELECT * FROM coupons WHERE id = ?").get(info.lastInsertRowid);
    res.status(201).json({
      coupon: {
        id: c.id, code: c.code, type: c.type, value: c.value,
        minOrder: c.min_order, maxDiscount: c.max_discount, active: !!c.active
      }
    });
  } catch (e) {
    res.status(409).json({ error: "Coupon code already exists" });
  }
});

router.patch("/coupons/:id", (req, res) => {
  const row = db.prepare("SELECT * FROM coupons WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Coupon not found" });
  const { active } = req.body || {};
  db.prepare("UPDATE coupons SET active = ? WHERE id = ?").run(active ? 1 : 0, row.id);
  res.json({ ok: true });
});

router.delete("/coupons/:id", (req, res) => {
  db.prepare("DELETE FROM coupons WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ===== ANALYTICS =====
router.get("/analytics", (req, res) => {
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
      "SELECT COUNT(*) c, COALESCE(SUM(grand_total),0) rev FROM orders WHERE created_at >= ? AND created_at < ?"
    ).get(start, end);
    return { day: dayStr, orders: row.c, revenue: +row.rev.toFixed(2) };
  });

  const topItems = db.prepare(`
    SELECT oi.name, SUM(oi.quantity) qty, SUM(oi.quantity * oi.price) rev
    FROM order_items oi
    GROUP BY oi.name
    ORDER BY qty DESC LIMIT 5
  `).all();

  const paymentMix = db.prepare(`
    SELECT payment_method AS method, COUNT(*) c, COALESCE(SUM(grand_total),0) rev
    FROM orders
    GROUP BY payment_method
  `).all();

  const statusMix = db.prepare(`
    SELECT status, COUNT(*) c FROM orders GROUP BY status
  `).all();
  const statusMap = {};
  STATUSES.forEach(s => statusMap[s] = 0);
  statusMix.forEach(r => { if (statusMap[r.status] !== undefined) statusMap[r.status] = r.c; });

  const topRestaurants = db.prepare(`
    SELECT restaurant_name, COUNT(*) orders, COALESCE(SUM(grand_total),0) revenue
    FROM orders
    GROUP BY restaurant_name
    ORDER BY revenue DESC LIMIT 5
  `).all().map(r => ({
    name: r.restaurant_name,
    orders: r.orders,
    revenue: +r.revenue.toFixed(2)
  }));

  const totalRevenue = db.prepare(
    "SELECT COALESCE(SUM(grand_total),0) r FROM orders WHERE status != 'placed'"
  ).get().r;
  const avgOrderValue = db.prepare(
    "SELECT COALESCE(AVG(grand_total),0) a FROM orders"
  ).get().a;
  const totalOrders = db.prepare("SELECT COUNT(*) c FROM orders").get().c;
  const totalCustomers = db.prepare(
    "SELECT COUNT(*) c FROM users WHERE role = 'customer'"
  ).get().c;
  const deliveredOrders = db.prepare(
    "SELECT COUNT(*) c FROM orders WHERE status = 'delivered'"
  ).get().c;
  const completionRate = totalOrders > 0 ? +((deliveredOrders / totalOrders) * 100).toFixed(1) : 0;

  res.json({
    dailyOrders,
    topItems: topItems.map(t => ({
      name: t.name, qty: t.qty, revenue: +t.rev.toFixed(2)
    })),
    paymentMix: paymentMix.map(p => ({
      method: p.method, count: p.c, revenue: +p.rev.toFixed(2)
    })),
    statusMap,
    topRestaurants,
    kpis: {
      totalRevenue: +totalRevenue.toFixed(2),
      avgOrderValue: +avgOrderValue.toFixed(2),
      totalOrders,
      totalCustomers,
      deliveredOrders,
      completionRate
    }
  });
});

// ===== FEEDBACK OVERVIEW =====
router.get("/feedback", (req, res) => {
  const rows = db.prepare(`
    SELECT f.*, u.name AS user_name, u.email AS user_email
    FROM feedback f
    JOIN users u ON u.id = f.user_id
    ORDER BY f.created_at DESC
    LIMIT 100
  `).all();
  res.json({
    feedback: rows.map(f => ({
      id: f.id,
      orderId: f.order_id,
      customerName: f.user_name,
      customerEmail: f.user_email,
      riderName: f.rider_name,
      restaurantName: f.restaurant_name,
      foodRating: f.food_rating,
      riderRating: f.rider_rating,
      comment: f.comment || "",
      createdAt: f.created_at * 1000
    })),
    total: rows.length
  });
});

module.exports = router;