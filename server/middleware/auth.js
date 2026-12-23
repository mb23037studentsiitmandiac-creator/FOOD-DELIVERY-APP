const jwt = require("jsonwebtoken");
const db = require("../db");
require("dotenv").config();

const JWT_SECRET = process.env.JWT_SECRET || "dev_secret_change_me";

function signToken(user) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role || "customer",
      is_admin: !!user.is_admin
    },
    JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "No token provided" });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

// Admin: check DB so revoked admins are blocked immediately
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    const row = db.prepare("SELECT role, is_admin FROM users WHERE id = ?").get(req.user.id);
    if (!row || (!row.is_admin && row.role !== "admin")) {
      return res.status(403).json({ error: "Admin access required" });
    }
    next();
  });
}

// Owner: must have role = owner (or admin)
function requireOwner(req, res, next) {
  requireAuth(req, res, () => {
    const row = db.prepare("SELECT role, is_admin FROM users WHERE id = ?").get(req.user.id);
    if (!row || (row.role !== "owner" && !row.is_admin)) {
      return res.status(403).json({ error: "Restaurant owner access required" });
    }
    next();
  });
}

module.exports = { signToken, requireAuth, requireAdmin, requireOwner, JWT_SECRET };