// ===== Seeds restaurants, menu items, admin user, rider user, owner user, and coupons =====
require("dotenv").config();
const path = require("path");
const bcrypt = require("bcryptjs");
const db = require("./db");

const RESTAURANTS = [
  {
    name: "Burger Craft",
    cuisines: ["American", "Burgers", "Fast Food"],
    rating: 4.6,
    deliveryTime: "25-35 min",
    deliveryFee: 2.99,
    isVeg: false, hasOffer: true, offerText: "50% OFF up to $8",
    fastDelivery: false, budgetFriendly: false,
    image: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?w=600&auto=format&fit=crop&q=80",
    lat: 19.0760, lng: 72.8777,
    menu: [
      { name: "Classic Cheeseburger", price: 10.99, type: "Non-veg" },
      { name: "Double Bacon Burger", price: 13.99, type: "Non-veg" },
      { name: "Crispy Veggie Burger", price: 9.49, type: "Veg" },
      { name: "Loaded Fries", price: 4.99, type: "Veg" },
      { name: "Chocolate Milkshake", price: 5.49, type: "Veg" }
    ]
  },
  {
    name: "Sushi Zen",
    cuisines: ["Japanese", "Sushi", "Asian"],
    rating: 4.9, deliveryTime: "30-45 min", deliveryFee: 3.49,
    isVeg: false, hasOffer: false, offerText: "",
    fastDelivery: false, budgetFriendly: false,
    image: "https://images.unsplash.com/photo-1579871494447-9811cf80d66c?w=600&auto=format&fit=crop&q=80",
    lat: 19.0820, lng: 72.8810,
    menu: [
      { name: "Salmon Avocado Roll", price: 11.99, type: "Non-veg" },
      { name: "California Roll", price: 8.99, type: "Non-veg" },
      { name: "Miso Soup", price: 3.50, type: "Veg" },
      { name: "Edamame", price: 4.25, type: "Veg" },
      { name: "Green Tea Ice Cream", price: 4.99, type: "Veg" }
    ]
  },
  {
    name: "Pizza Palace",
    cuisines: ["Italian", "Pizza", "Pasta"],
    rating: 4.4, deliveryTime: "20-30 min", deliveryFee: 1.99,
    isVeg: false, hasOffer: true, offerText: "Buy 1 Get 1 Free",
    fastDelivery: true, budgetFriendly: true,
    image: "https://images.unsplash.com/photo-1513104890138-7c749659a591?w=600&auto=format&fit=crop&q=80",
    lat: 19.0700, lng: 72.8700,
    menu: [
      { name: "Margherita Pizza", price: 11.99, type: "Veg" },
      { name: "Pepperoni Pizza", price: 14.49, type: "Non-veg" },
      { name: "Garlic Bread", price: 4.99, type: "Veg" },
      { name: "Pasta Alfredo", price: 10.49, type: "Veg" },
      { name: "Tiramisu", price: 6.50, type: "Veg" }
    ]
  },
  {
    name: "Taco Fiesta",
    cuisines: ["Mexican", "Tex-Mex", "Street Food"],
    rating: 4.5, deliveryTime: "15-25 min", deliveryFee: 2.49,
    isVeg: false, hasOffer: true, offerText: "Free Nachos on $25+",
    fastDelivery: true, budgetFriendly: true,
    image: "https://images.unsplash.com/photo-1551504734-5ee1c4a1479b?w=600&auto=format&fit=crop&q=80",
    lat: 19.0850, lng: 72.8750,
    menu: [
      { name: "Beef Tacos (3 pcs)", price: 8.25, type: "Non-veg" },
      { name: "Chicken Burrito", price: 9.75, type: "Non-veg" },
      { name: "Loaded Nachos", price: 6.50, type: "Veg" },
      { name: "Guacamole & Chips", price: 4.95, type: "Veg" },
      { name: "Churros", price: 5.25, type: "Veg" }
    ]
  },
  {
    name: "Green Bowl",
    cuisines: ["Healthy", "Salads", "Vegan"],
    rating: 4.3, deliveryTime: "20-30 min", deliveryFee: 2.99,
    isVeg: true, hasOffer: false, offerText: "",
    fastDelivery: true, budgetFriendly: false,
    image: "https://images.unsplash.com/photo-1512621776951-a57141f2eefd?w=600&auto=format&fit=crop&q=80",
    lat: 19.0780, lng: 72.8850,
    menu: [
      { name: "Quinoa Buddha Bowl", price: 12.49, type: "Veg" },
      { name: "Avocado Toast", price: 7.99, type: "Veg" },
      { name: "Greek Salad", price: 8.99, type: "Veg" },
      { name: "Cold Pressed Juice", price: 5.50, type: "Veg" },
      { name: "Acai Bowl", price: 9.75, type: "Veg" }
    ]
  },
  {
    name: "Curry House",
    cuisines: ["Indian", "North Indian", "Biryani"],
    rating: 4.7, deliveryTime: "30-40 min", deliveryFee: 2.49,
    isVeg: false, hasOffer: true, offerText: "20% OFF on $30+",
    fastDelivery: false, budgetFriendly: true,
    image: "https://images.unsplash.com/photo-1585937421612-70a008356fbe?w=600&auto=format&fit=crop&q=80",
    lat: 19.0720, lng: 72.8820,
    menu: [
      { name: "Butter Chicken", price: 13.99, type: "Non-veg" },
      { name: "Paneer Tikka Masala", price: 11.99, type: "Veg" },
      { name: "Hyderabadi Biryani", price: 12.49, type: "Non-veg" },
      { name: "Garlic Naan", price: 2.99, type: "Veg" },
      { name: "Gulab Jamun", price: 4.50, type: "Veg" }
    ]
  }
];

const insertRestaurant = db.prepare(`
  INSERT INTO restaurants
  (name, cuisines, rating, delivery_time, delivery_fee, is_veg, has_offer, offer_text,
   fast_delivery, budget_friendly, image, lat, lng)
  VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
`);

const insertMenuItem = db.prepare(
  "INSERT INTO menu_items (restaurant_id, name, price, type) VALUES (?,?,?,?)"
);

// Safely clear all dependent tables first
const clearAll = db.transaction(() => {
  db.prepare("DELETE FROM reviews").run();
  db.prepare("DELETE FROM favorites").run();
  db.prepare("DELETE FROM order_items").run();
  db.prepare("DELETE FROM orders").run();
  db.prepare("DELETE FROM cart_items").run();
  db.prepare("DELETE FROM menu_items").run();
  db.prepare("DELETE FROM restaurants").run();
});

clearAll();

const seedRestaurants = db.transaction(() => {
  for (const r of RESTAURANTS) {
    const info = insertRestaurant.run(
      r.name, JSON.stringify(r.cuisines), r.rating, r.deliveryTime, r.deliveryFee,
      r.isVeg ? 1 : 0, r.hasOffer ? 1 : 0, r.offerText || null,
      r.fastDelivery ? 1 : 0, r.budgetFriendly ? 1 : 0,
      r.image, r.lat, r.lng
    );
    const rid = info.lastInsertRowid;
    for (const m of r.menu) {
      insertMenuItem.run(rid, m.name, m.price, m.type);
    }
  }
});

seedRestaurants();

// ===== Admin user (upsert with role) =====
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@foodkart.com";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "admin123";

const existingAdmin = db.prepare(
  "SELECT id FROM users WHERE lower(email) = lower(?)"
).get(ADMIN_EMAIL);

if (existingAdmin) {
  const hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
  db.prepare(
    "UPDATE users SET password = ?, role = 'admin', is_admin = 1 WHERE id = ?"
  ).run(hash, existingAdmin.id);
  console.log("👑 Admin user updated:", ADMIN_EMAIL, "/", ADMIN_PASSWORD);
} else {
  const hash = bcrypt.hashSync(ADMIN_PASSWORD, 10);
  db.prepare(
    "INSERT INTO users (name, email, phone, password, role, is_admin) VALUES (?,?,?,?,?,1)"
  ).run("Admin", ADMIN_EMAIL, "9999999999", hash, "admin");
  console.log("👑 Admin user created:", ADMIN_EMAIL, "/", ADMIN_PASSWORD);
}

// ===== Rider user (upsert with role='rider') =====
const RIDER_EMAIL = process.env.RIDER_EMAIL || "rider@foodkart.com";
const RIDER_PASSWORD = process.env.RIDER_PASSWORD || "Rider#2026!Fk";

const existingRider = db.prepare(
  "SELECT id FROM users WHERE lower(email) = lower(?)"
).get(RIDER_EMAIL);

if (existingRider) {
  const hash = bcrypt.hashSync(RIDER_PASSWORD, 10);
  db.prepare(
    "UPDATE users SET password = ?, role = 'rider', is_admin = 0 WHERE id = ?"
  ).run(hash, existingRider.id);
  console.log("🛵 Rider user updated:", RIDER_EMAIL, "/", RIDER_PASSWORD);
} else {
  const hash = bcrypt.hashSync(RIDER_PASSWORD, 10);
  db.prepare(
    "INSERT INTO users (name, email, phone, password, role) VALUES (?,?,?,?,?)"
  ).run("Rider Bob", RIDER_EMAIL, "8888888888", hash, "rider");
  console.log("🛵 Rider user created:", RIDER_EMAIL, "/", RIDER_PASSWORD);
}

// ===== Owner user (upsert with role='owner') =====
const OWNER_EMAIL = process.env.OWNER_EMAIL || "owner@foodkart.com";
const OWNER_PASSWORD = process.env.OWNER_PASSWORD || "owner123";

const existingOwner = db.prepare(
  "SELECT id FROM users WHERE lower(email) = lower(?)"
).get(OWNER_EMAIL);

if (existingOwner) {
  const hash = bcrypt.hashSync(OWNER_PASSWORD, 10);
  db.prepare(
    "UPDATE users SET password = ?, role = 'owner', is_admin = 0 WHERE id = ?"
  ).run(hash, existingOwner.id);
  console.log("🍽️ Owner user updated:", OWNER_EMAIL, "/", OWNER_PASSWORD);
} else {
  const hash = bcrypt.hashSync(OWNER_PASSWORD, 10);
  db.prepare(
    "INSERT INTO users (name, email, phone, password, role) VALUES (?,?,?,?,?)"
  ).run("Restaurant Owner", OWNER_EMAIL, "7777777777", hash, "owner");
  console.log("🍽️ Owner user created:", OWNER_EMAIL, "/", OWNER_PASSWORD);
}

// ===== Seed sample coupons (only if table empty) =====
const couponCount = db.prepare("SELECT COUNT(*) c FROM coupons").get().c;
if (couponCount === 0) {
  const now = Math.floor(Date.now() / 1000);
  const expires = now + 30 * 24 * 60 * 60;

  db.prepare(`
    INSERT INTO coupons (code, type, value, min_order, max_discount, expires_at, active)
    VALUES (?,?,?,?,?,?,1)
  `).run("WELCOME50", "percent", 50, 15, 10, expires);

  db.prepare(`
    INSERT INTO coupons (code, type, value, min_order, max_discount, expires_at, active)
    VALUES (?,?,?,?,?,?,1)
  `).run("FREEDEL", "flat", 3.00, 10, null, expires);

  db.prepare(`
    INSERT INTO coupons (code, type, value, min_order, max_discount, expires_at, active)
    VALUES (?,?,?,?,?,?,1)
  `).run("SAVE20", "percent", 20, 20, 8, expires);

  console.log("🎟️  Seeded 3 sample coupons: WELCOME50, FREEDEL, SAVE20");
} else {
  console.log("🎟️  Coupons already exist, skipping");
}

console.log("✅ Seeded", RESTAURANTS.length, "restaurants and their menus.");
console.log(
  "   Database ready at:",
  path.resolve(__dirname, process.env.DB_PATH || "../database/foodkart.db")
);