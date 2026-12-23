const express = require("express");
const db = require("../db");

const router = express.Router();

// GET /api/coupons/active  — public list of active coupons (for UI hints)
router.get("/active", (req, res) => {
  const now = Math.floor(Date.now() / 1000);
  const rows = db.prepare(
    "SELECT code, type, value, min_order, max_discount, expires_at FROM coupons WHERE active = 1 AND (expires_at IS NULL OR expires_at > ?)"
  ).all(now);
  res.json({ coupons: rows });
});

// POST /api/coupons/validate  { code, subtotal }
router.post("/validate", (req, res) => {
  const { code, subtotal = 0 } = req.body || {};
  if (!code) return res.status(400).json({ error: "Coupon code required" });

  const coupon = db.prepare(
    "SELECT * FROM coupons WHERE upper(code) = upper(?) AND active = 1"
  ).get(code.trim());

  if (!coupon) return res.status(404).json({ error: "Invalid coupon code" });

  const now = Math.floor(Date.now() / 1000);
  if (coupon.expires_at && coupon.expires_at < now) {
    return res.status(400).json({ error: "Coupon has expired" });
  }
  if (subtotal < coupon.min_order) {
    return res.status(400).json({
      error: `Minimum order $${coupon.min_order.toFixed(2)} required`
    });
  }

  let discount = 0;
  if (coupon.type === "percent") {
    discount = subtotal * (coupon.value / 100);
    if (coupon.max_discount && discount > coupon.max_discount) {
      discount = coupon.max_discount;
    }
  } else {
    discount = coupon.value;
  }
  discount = Math.min(discount, subtotal);
  discount = +discount.toFixed(2);

  res.json({
    valid: true,
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    discount,
    message: `Coupon applied! You save $${discount.toFixed(2)}`
  });
});

module.exports = router;