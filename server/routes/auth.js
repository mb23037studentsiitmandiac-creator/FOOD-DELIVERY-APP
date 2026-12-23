const express = require("express");
const bcrypt = require("bcryptjs");
const db = require("../db");
const { signToken, requireAuth } = require("../middleware/auth");

const router = express.Router();

// POST /api/auth/signup
router.post("/signup", (req, res) => {
  const { name, email, phone, password, role, vehicleType, vehicleNumber, profileImage } = req.body || {};

  let finalRole = (role || "customer").toLowerCase();
  if (!["customer", "owner", "rider"].includes(finalRole)) finalRole = "customer";

  if (!name || !email || !password) {
    return res.status(400).json({ error: "name, email and password are required" });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: "Password must be at least 6 characters" });
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ error: "Invalid email format" });
  }

  const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(email);
  if (existing) {
    return res.status(409).json({ error: "Email already registered" });
  }

  const hash = bcrypt.hashSync(password, 10);
  const info = db.prepare(`
    INSERT INTO users (name, email, phone, password, role, vehicle_type, vehicle_number, profile_image)
    VALUES (?,?,?,?,?,?,?,?)
  `).run(
    name.trim(),
    email.trim().toLowerCase(),
    phone || null,
    hash,
    finalRole,
    vehicleType || null,
    vehicleNumber || null,
    profileImage || null
  );

  const user = db.prepare(
    "SELECT id, name, email, phone, role, is_admin, vehicle_type, vehicle_number, profile_image FROM users WHERE id = ?"
  ).get(info.lastInsertRowid);

  const token = signToken(user);
  res.status(201).json({
    token,
    user: { ...user, is_admin: !!user.is_admin }
  });
});

// POST /api/auth/login
router.post("/login", (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: "email and password are required" });
  }
  const user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email);
  if (!user) return res.status(401).json({ error: "No account found with this email" });
  if (!bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: "Incorrect password" });
  }
  const safeUser = {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone,
    role: user.role || "customer",
    is_admin: !!user.is_admin,
    vehicle_type: user.vehicle_type || null,
    vehicle_number: user.vehicle_number || null,
    profile_image: user.profile_image || null
  };
  const token = signToken(safeUser);
  res.json({ token, user: safeUser });
});

// GET /api/auth/me
router.get("/me", requireAuth, (req, res) => {
  const user = db.prepare(
    "SELECT id, name, email, phone, role, is_admin, vehicle_type, vehicle_number, profile_image FROM users WHERE id = ?"
  ).get(req.user.id);
  if (!user) return res.status(404).json({ error: "User not found" });
  res.json({ user: { ...user, is_admin: !!user.is_admin } });
});

module.exports = router;