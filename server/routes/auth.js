// ===== Auth routes =====
const express = require("express");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("../db");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_change_me";
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "7d";

function signToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, is_admin: user.is_admin },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function publicUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || "",
    role: row.role || "customer",
    is_admin: !!row.is_admin,
    vehicle_type: row.vehicle_type || null,
    vehicle_number: row.vehicle_number || null,
    profile_image: row.profile_image || null
  };
}

// POST /api/auth/signup
router.post("/signup", async (req, res) => {
  try {
    const { name, email, phone, password, role } = req.body || {};
    if (!name || !email || !password) {
      return res.status(400).json({ error: "Name, email and password are required" });
    }
    if (String(password).length < 6) {
      return res.status(400).json({ error: "Password must be at least 6 characters" });
    }

    const allowedRoles = ["customer", "owner"];
    const chosenRole = allowedRoles.includes(role) ? role : "customer";

    const existing = db.prepare("SELECT id FROM users WHERE lower(email) = lower(?)").get(email);
    if (existing) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }

    const hash = await bcrypt.hash(password, 10);
    const isAdmin = chosenRole === "admin" ? 1 : 0;

    const info = db.prepare(
      `INSERT INTO users (name, email, phone, password, role, is_admin)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(name, email, phone || null, hash, chosenRole, isAdmin);

    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(info.lastInsertRowid);
    const token = signToken(row);
    res.json({ token, user: publicUser(row) });
  } catch (e) {
    console.error("signup error:", e);
    res.status(500).json({ error: "Signup failed" });
  }
});

// POST /api/auth/login
// Customer-facing login endpoint: rejects owner / rider / admin accounts so they
// cannot log in as customers with the same email & password.
router.post("/login", async (req, res) => {
  try {
    const { email, password, expectedRole } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Email and password are required" });
    }

    const user = db.prepare("SELECT * FROM users WHERE lower(email) = lower(?)").get(email);
    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const role = user.role || "customer";

    // If the caller explicitly asks for a specific role (e.g. owner dashboard),
    // enforce it strictly.
    if (expectedRole) {
      const matches =
        expectedRole === "admin"
          ? !!user.is_admin || role === "admin"
          : role === expectedRole;
      if (!matches) {
        return res.status(403).json({
          error: `This account is not registered as ${expectedRole}.`
        });
      }
    } else {
      // Default (customer login) must reject owner / rider / admin accounts.
      if (role === "owner") {
        return res.status(403).json({
          error: "This email is registered as a Restaurant Owner. Please log in from the Owner page."
        });
      }
      if (role === "rider") {
        return res.status(403).json({
          error: "This email is registered as a Rider. Please log in from the Rider page."
        });
      }
      if (role === "admin" || user.is_admin) {
        return res.status(403).json({
          error: "This email is registered as an Admin. Please log in from the Admin page."
        });
      }
    }

    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (e) {
    console.error("login error:", e);
    res.status(500).json({ error: "Login failed" });
  }
});

// GET /api/auth/me
router.get("/me", (req, res) => {
  try {
    const auth = req.headers.authorization || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7) : null;
    if (!token) return res.status(401).json({ error: "No token" });

    const payload = jwt.verify(token, JWT_SECRET);
    const row = db.prepare("SELECT * FROM users WHERE id = ?").get(payload.id);
    if (!row) return res.status(404).json({ error: "User not found" });
    res.json({ user: publicUser(row) });
  } catch (e) {
    res.status(401).json({ error: "Invalid token" });
  }
});

module.exports = router;