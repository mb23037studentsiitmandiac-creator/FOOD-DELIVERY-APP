// ===== SQLite database setup =====
const Database = require("better-sqlite3");
const path = require("path");
const fs = require("fs");
require("dotenv").config();

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.resolve(__dirname, "../database/foodkart.db");

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

const db = new Database(DB_PATH);
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT    NOT NULL,
    email          TEXT    NOT NULL UNIQUE,
    phone          TEXT,
    password       TEXT    NOT NULL,
    role           TEXT    NOT NULL DEFAULT 'customer',
    is_admin       INTEGER NOT NULL DEFAULT 0,
    vehicle_type   TEXT,
    vehicle_number TEXT,
    profile_image  TEXT,
    created_at     INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS restaurants (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT    NOT NULL,
    cuisines        TEXT    NOT NULL,
    rating          REAL    NOT NULL DEFAULT 4.0,
    delivery_time   TEXT    NOT NULL,
    delivery_fee    REAL    NOT NULL DEFAULT 2.99,
    is_veg          INTEGER NOT NULL DEFAULT 0,
    has_offer       INTEGER NOT NULL DEFAULT 0,
    offer_text      TEXT,
    fast_delivery   INTEGER NOT NULL DEFAULT 0,
    budget_friendly INTEGER NOT NULL DEFAULT 0,
    image           TEXT,
    lat             REAL    NOT NULL,
    lng             REAL    NOT NULL,
    owner_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
    is_open         INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    name          TEXT    NOT NULL,
    price         REAL    NOT NULL,
    type          TEXT    NOT NULL DEFAULT 'Veg',
    image         TEXT
  );

  CREATE TABLE IF NOT EXISTS cart_items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    menu_item_id  INTEGER NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    quantity      INTEGER NOT NULL DEFAULT 1,
    UNIQUE(user_id, menu_item_id)
  );

  CREATE TABLE IF NOT EXISTS orders (
    id                    TEXT PRIMARY KEY,
    user_id               INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id         INTEGER NOT NULL REFERENCES restaurants(id),
    restaurant_name       TEXT    NOT NULL,
    restaurant_lat        REAL    NOT NULL,
    restaurant_lng        REAL    NOT NULL,
    item_total            REAL    NOT NULL,
    delivery_fee          REAL    NOT NULL,
    taxes                 REAL    NOT NULL,
    discount              REAL    NOT NULL DEFAULT 0,
    coupon_code           TEXT,
    grand_total           REAL    NOT NULL,
    address_name          TEXT    NOT NULL,
    address_phone         TEXT    NOT NULL,
    address_line          TEXT    NOT NULL,
    address_lat           REAL    NOT NULL,
    address_lng           REAL    NOT NULL,
    payment_method        TEXT    NOT NULL DEFAULT 'cod',
    payment_status        TEXT    NOT NULL DEFAULT 'pending',
    payment_txn_id        TEXT,
    stripe_payment_intent TEXT,
    rider_id              INTEGER REFERENCES users(id) ON DELETE SET NULL,
    rider_name            TEXT,
    rider_image           TEXT,
    owner_approved        INTEGER NOT NULL DEFAULT 0,
    status                TEXT    NOT NULL DEFAULT 'placed',
    created_at            INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS order_items (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id TEXT    NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    name     TEXT    NOT NULL,
    price    REAL    NOT NULL,
    quantity INTEGER NOT NULL,
    type     TEXT
  );

  CREATE TABLE IF NOT EXISTS favorites (
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    created_at    INTEGER NOT NULL DEFAULT (strftime('%s','now')),
    PRIMARY KEY (user_id, restaurant_id)
  );

  CREATE TABLE IF NOT EXISTS reviews (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    restaurant_id INTEGER NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
    order_id      TEXT REFERENCES orders(id) ON DELETE SET NULL,
    rating        INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
    comment       TEXT,
    created_at    INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS coupons (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    code         TEXT    NOT NULL UNIQUE,
    type         TEXT    NOT NULL DEFAULT 'percent',
    value        REAL    NOT NULL,
    min_order    REAL    NOT NULL DEFAULT 0,
    max_discount REAL,
    active       INTEGER NOT NULL DEFAULT 1,
    expires_at   INTEGER,
    created_at   INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );

  CREATE TABLE IF NOT EXISTS feedback (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id         TEXT    NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    rider_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    rider_name       TEXT,
    restaurant_id    INTEGER REFERENCES restaurants(id) ON DELETE SET NULL,
    restaurant_name  TEXT,
    food_rating      INTEGER NOT NULL CHECK(food_rating BETWEEN 1 AND 5),
    rider_rating     INTEGER NOT NULL CHECK(rider_rating BETWEEN 1 AND 5),
    comment          TEXT,
    created_at       INTEGER NOT NULL DEFAULT (strftime('%s','now'))
  );
`);

// ===== MIGRATIONS =====
function columnExists(table, col) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some(c => c.name === col);
}

// users
if (!columnExists("users", "is_admin")) {
  db.exec("ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0");
  console.log("🔧 Migrated users → added is_admin");
}
if (!columnExists("users", "role")) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'customer'");
  db.exec("UPDATE users SET role = 'admin' WHERE is_admin = 1");
  console.log("🔧 Migrated users → added role");
}
if (!columnExists("users", "vehicle_type")) {
  db.exec("ALTER TABLE users ADD COLUMN vehicle_type TEXT");
  console.log("🔧 Migrated users → added vehicle_type");
}
if (!columnExists("users", "vehicle_number")) {
  db.exec("ALTER TABLE users ADD COLUMN vehicle_number TEXT");
  console.log("🔧 Migrated users → added vehicle_number");
}
if (!columnExists("users", "profile_image")) {
  db.exec("ALTER TABLE users ADD COLUMN profile_image TEXT");
  console.log("🔧 Migrated users → added profile_image");
}

// restaurants
if (!columnExists("restaurants", "owner_id")) {
  db.exec("ALTER TABLE restaurants ADD COLUMN owner_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
  console.log("🔧 Migrated restaurants → added owner_id");
}
if (!columnExists("restaurants", "is_open")) {
  db.exec("ALTER TABLE restaurants ADD COLUMN is_open INTEGER NOT NULL DEFAULT 1");
  console.log("🔧 Migrated restaurants → added is_open");
}

// menu_items
if (!columnExists("menu_items", "image")) {
  db.exec("ALTER TABLE menu_items ADD COLUMN image TEXT");
  console.log("🔧 Migrated menu_items → added image");
}

// orders
if (!columnExists("orders", "discount")) {
  db.exec("ALTER TABLE orders ADD COLUMN discount REAL NOT NULL DEFAULT 0");
  db.exec("ALTER TABLE orders ADD COLUMN coupon_code TEXT");
  console.log("🔧 Migrated orders → added discount, coupon_code");
}
if (!columnExists("orders", "payment_status")) {
  db.exec("ALTER TABLE orders ADD COLUMN payment_status TEXT NOT NULL DEFAULT 'pending'");
  console.log("🔧 Migrated orders → added payment_status");
}
if (!columnExists("orders", "payment_txn_id")) {
  db.exec("ALTER TABLE orders ADD COLUMN payment_txn_id TEXT");
  console.log("🔧 Migrated orders → added payment_txn_id");
}
if (!columnExists("orders", "rider_id")) {
  db.exec("ALTER TABLE orders ADD COLUMN rider_id INTEGER REFERENCES users(id) ON DELETE SET NULL");
  console.log("🔧 Migrated orders → added rider_id");
}
if (!columnExists("orders", "rider_name")) {
  db.exec("ALTER TABLE orders ADD COLUMN rider_name TEXT");
  console.log("🔧 Migrated orders → added rider_name");
}
if (!columnExists("orders", "rider_image")) {
  db.exec("ALTER TABLE orders ADD COLUMN rider_image TEXT");
  console.log("🔧 Migrated orders → added rider_image");
}
if (!columnExists("orders", "owner_approved")) {
  db.exec("ALTER TABLE orders ADD COLUMN owner_approved INTEGER NOT NULL DEFAULT 0");
  console.log("🔧 Migrated orders → added owner_approved");
}
if (!columnExists("orders", "stripe_payment_intent")) {
  db.exec("ALTER TABLE orders ADD COLUMN stripe_payment_intent TEXT");
  console.log("🔧 Migrated orders → added stripe_payment_intent");
}

// Backfill owner_approved for already-progressed orders
db.exec(`
  UPDATE orders
  SET owner_approved = 1
  WHERE status IN ('confirmed', 'preparing', 'ontheway', 'delivered')
    AND owner_approved = 0
`);

console.log("✅ Feedback table ready");

module.exports = db;