// ===== Chatbot route (rule-based + DB aware) =====
const express = require("express");
const db = require("../db");

const router = express.Router();

const INTENTS = [
  {
    name: "greeting",
    patterns: [/^(hi|hello|hey|hola|namaste)/i],
    reply: () => "Hi! 👋 I'm your FoodKart assistant. Ask me about restaurants, coupons, orders, or delivery."
  },
  {
    name: "coupons",
    patterns: [/coupon|promo|discount|offer code|promo code/i],
    reply: () => {
      const now = Math.floor(Date.now() / 1000);
      const rows = db.prepare(
        "SELECT code, type, value, min_order FROM coupons WHERE active = 1 AND (expires_at IS NULL OR expires_at > ?)"
      ).all(now);
      if (!rows.length) return "No active coupons right now. 😕";
      const list = rows.map(c =>
        c.type === "percent"
          ? `• ${c.code} — ${c.value}% off (min $${c.min_order})`
          : `• ${c.code} — $${c.value} off (min $${c.min_order})`
      ).join("\n");
      return `Here are active coupons 🎟️:\n${list}\n\nApply them at checkout.`;
    }
  },
  {
    name: "top_rated",
    patterns: [/top rated|best restaurant|highest rating|best food/i],
    reply: () => {
      const rows = db.prepare(
        "SELECT name, rating, delivery_time FROM restaurants ORDER BY rating DESC LIMIT 3"
      ).all();
      return "Top-rated restaurants ⭐:\n" + rows.map(r => `• ${r.name} (${r.rating}★, ${r.delivery_time})`).join("\n");
    }
  },
  {
    name: "fast_delivery",
    patterns: [/fast|quick|fastest|quickest/i],
    reply: () => {
      const rows = db.prepare(
        "SELECT name, delivery_time FROM restaurants WHERE fast_delivery = 1 LIMIT 3"
      ).all();
      if (!rows.length) return "No fast-delivery restaurants configured yet.";
      return "Fastest delivery options ⚡:\n" + rows.map(r => `• ${r.name} (${r.delivery_time})`).join("\n");
    }
  },
  {
    name: "veg",
    patterns: [/veg|vegetarian|pure veg/i],
    reply: () => {
      const rows = db.prepare("SELECT name, rating FROM restaurants WHERE is_veg = 1 LIMIT 5").all();
      if (!rows.length) return "No pure-veg restaurants found.";
      return "Pure veg restaurants 🌿:\n" + rows.map(r => `• ${r.name} (${r.rating}★)`).join("\n");
    }
  },
  {
    name: "order_status",
    patterns: [/order status|where is my order|track order|my order/i],
    reply: () => "To check your order status:\n1. Click the 🧾 receipt icon in the header.\n2. Open **My Orders** → **Track**.\nOr tell me your order ID like `ORD-12345678`."
  },
  {
    name: "order_lookup",
    patterns: [/ORD-\w+/i],
    reply: (text) => {
      const match = text.match(/ORD-\w+/i);
      if (!match) return "Please provide a valid order ID like ORD-12345678.";
      const row = db.prepare("SELECT id, status, grand_total FROM orders WHERE id = ?").get(match[0].toUpperCase());
      if (!row) return "I couldn't find that order. Please double-check the ID.";
      return `Order ${row.id} is currently **${row.status}** — total $${row.grand_total.toFixed(2)}.`;
    }
  },
  {
    name: "payment",
    patterns: [/payment|pay|card|upi|cod|cash on delivery/i],
    reply: () => "We support:\n• 💵 Cash on Delivery\n• 💳 Card (Visa/Mastercard)\n• 📱 UPI\nPick your method at checkout."
  },
  {
    name: "delivery_fee",
    patterns: [/delivery fee|delivery charge|shipping/i],
    reply: () => "Delivery fee depends on the restaurant — usually $1.99–$3.49. It's shown on each restaurant card before you order."
  },
  {
    name: "contact",
    patterns: [/contact|support|help|human|agent/i],
    reply: () => "Need human support? Email us at support@foodkart.com or use the in-app chat. Our team replies within 24h."
  },
  {
    name: "thanks",
    patterns: [/thank|thanks|great|awesome/i],
    reply: () => "You're welcome! 😊 Enjoy your meal!"
  }
];

function matchIntent(text) {
  for (const intent of INTENTS) {
    for (const p of intent.patterns) {
      if (p.test(text)) return intent;
    }
  }
  return null;
}

// POST /api/chat  { message }
router.post("/", (req, res) => {
  const { message } = req.body || {};
  if (!message || !message.trim()) {
    return res.status(400).json({ error: "message is required" });
  }

  const intent = matchIntent(message);
  if (intent) {
    const reply = typeof intent.reply === "function" ? intent.reply(message) : intent.reply;
    return res.json({ reply, intent: intent.name });
  }

  // Fallback
  res.json({
    reply: "I'm not sure about that yet 🤔. Try asking about **coupons**, **top-rated restaurants**, **order status**, or **payment methods**.",
    intent: "fallback"
  });
});

module.exports = router;