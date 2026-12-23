const express = require("express");
const db = require("../db");
const { requireAuth } = require("../middleware/auth");
const { emitOrderStatus, emitNewOrder } = require("../socket");

const router = express.Router();
router.use(requireAuth);

const STATUSES = ["placed", "confirmed", "preparing", "ontheway", "delivered"];
const TAX_RATE = 0.05;

function mapOrder(row, items) {
  return {
    id: row.id,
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
}

// POST /api/orders
router.post("/", (req, res) => {
  const userId = req.user.id;
  const {
    name, phone, address, lat, lng,
    payment = "cod",
    couponCode,
    paymentStatus = null,
    paymentTxnId = null
  } = req.body || {};

  if (!name || !phone || !address) {
    return res.status(400).json({ error: "name, phone and address are required" });
  }

  const cartRows = db.prepare(`
    SELECT ci.quantity, ci.menu_item_id, mi.name, mi.price, mi.type,
           mi.restaurant_id, r.name AS restaurant_name,
           r.delivery_fee, r.lat AS rest_lat, r.lng AS rest_lng
    FROM cart_items ci
    JOIN menu_items mi ON mi.id = ci.menu_item_id
    JOIN restaurants r ON r.id = mi.restaurant_id
    WHERE ci.user_id = ?
  `).all(userId);

  if (cartRows.length === 0) return res.status(400).json({ error: "Cart is empty" });

  const first = cartRows[0];
  const itemTotal = cartRows.reduce((s, r) => s + r.price * r.quantity, 0);
  const deliveryFee = first.delivery_fee;
  const taxes = +(itemTotal * TAX_RATE).toFixed(2);

  // Coupon
  let discount = 0;
  let appliedCoupon = null;
  if (couponCode) {
    const c = db.prepare(
      "SELECT * FROM coupons WHERE upper(code) = upper(?) AND active = 1"
    ).get(couponCode.trim());
    const now = Math.floor(Date.now() / 1000);
    if (c && (!c.expires_at || c.expires_at > now) && itemTotal >= c.min_order) {
      if (c.type === "percent") {
        discount = itemTotal * (c.value / 100);
        if (c.max_discount && discount > c.max_discount) discount = c.max_discount;
      } else {
        discount = c.value;
      }
      discount = Math.min(discount, itemTotal);
      discount = +discount.toFixed(2);
      appliedCoupon = c.code;
    }
  }

  // Payment status
  let finalPaymentStatus = "pending";
  let finalTxnId = null;
  if (payment === "card" || payment === "upi") {
    if (paymentStatus === "paid" && paymentTxnId) {
      finalPaymentStatus = "paid";
      finalTxnId = paymentTxnId;
    }
  }

  const grandTotal = +(itemTotal + deliveryFee + taxes - discount).toFixed(2);
  const orderId = "ORD-" + Date.now().toString().slice(-8);

  const insertOrder = db.transaction(() => {
    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, restaurant_lat, restaurant_lng,
        item_total, delivery_fee, taxes, discount, coupon_code, grand_total,
        address_name, address_phone, address_line, address_lat, address_lng,
        payment_method, payment_status, payment_txn_id, status
      ) VALUES (?,?,?,?,?,?, ?,?,?,?,?,?, ?,?,?,?,?, ?,?,?,?)
    `).run(
      orderId, userId, first.restaurant_id, first.restaurant_name,
      first.rest_lat, first.rest_lng,
      itemTotal, deliveryFee, taxes, discount, appliedCoupon, grandTotal,
      name, phone, address,
      lat ?? first.rest_lat, lng ?? first.rest_lng,
      payment, finalPaymentStatus, finalTxnId, "placed"
    );

    const insertItem = db.prepare(
      "INSERT INTO order_items (order_id, name, price, quantity, type) VALUES (?,?,?,?,?)"
    );
    cartRows.forEach(r => insertItem.run(orderId, r.name, r.price, r.quantity, r.type));

    db.prepare("DELETE FROM cart_items WHERE user_id = ?").run(userId);
  });

  insertOrder();

  const orderRow = db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(orderId);

  emitNewOrder(orderRow);

  res.status(201).json({ order: mapOrder(orderRow, items) });
});

// GET /api/orders
router.get("/", (req, res) => {
  const rows = db.prepare(
    "SELECT * FROM orders WHERE user_id = ? ORDER BY created_at DESC"
  ).all(req.user.id);
  const orders = rows.map(row => {
    const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);
    return mapOrder(row, items);
  });
  res.json({ orders });
});

// GET /api/orders/:id
router.get("/:id", (req, res) => {
  const row = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND user_id = ?"
  ).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: "Order not found" });
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);
  res.json({ order: mapOrder(row, items) });
});

// PATCH /api/orders/:id/status
router.patch("/:id/status", (req, res) => {
  const { status } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status" });

  const row = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND user_id = ?"
  ).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: "Order not found" });

  const curIdx = STATUSES.indexOf(row.status);
  const newIdx = STATUSES.indexOf(status);
  if (newIdx < curIdx) return res.status(400).json({ error: "Cannot move status backwards" });

  db.prepare("UPDATE orders SET status = ? WHERE id = ?").run(status, row.id);

  if (status === "delivered" && row.payment_status === "pending") {
    const txn = "COD-" + Date.now().toString().slice(-6);
    db.prepare("UPDATE orders SET payment_status = 'paid', payment_txn_id = ? WHERE id = ?")
      .run(txn, row.id);
  }

  const updated = db.prepare("SELECT * FROM orders WHERE id = ?").get(row.id);
  const items = db.prepare("SELECT * FROM order_items WHERE order_id = ?").all(row.id);

  emitOrderStatus(updated);

  res.json({ order: mapOrder(updated, items) });
});

// POST /api/orders/:id/mark-paid
router.post("/:id/mark-paid", (req, res) => {
  const row = db.prepare(
    "SELECT * FROM orders WHERE id = ? AND user_id = ?"
  ).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: "Order not found" });
  if (row.payment_status === "paid") return res.json({ ok: true });

  const txn = "COD-" + Date.now().toString().slice(-6);
  db.prepare(
    "UPDATE orders SET payment_status = 'paid', payment_txn_id = ? WHERE id = ?"
  ).run(txn, row.id);

  res.json({ ok: true, paymentStatus: "paid", paymentTxnId: txn });
});

module.exports = router;