// ===== FoodKart API server =====
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const http = require("http");
const path = require("path");

const { initSocket } = require("./socket");

const authRoutes       = require("./routes/auth");
const restaurantRoutes = require("./routes/restaurants");
const cartRoutes       = require("./routes/cart");
const orderRoutes      = require("./routes/orders");
const adminRoutes      = require("./routes/admin");
const ownerRoutes      = require("./routes/owner");
const couponRoutes     = require("./routes/coupons");
const favoriteRoutes   = require("./routes/favorites");
const reviewRoutes     = require("./routes/reviews");
const chatRoutes       = require("./routes/chat");
const riderRoutes      = require("./routes/riders");
const feedbackRoutes   = require("./routes/feedback");

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3000;

app.set("trust proxy", 1);

initSocket(server);

app.use(cors());
app.use(express.json({ limit: "1mb" }));

app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    console.log(`${req.method} ${req.originalUrl} → ${res.statusCode} (${Date.now() - start}ms)`);
  });
  next();
});

app.use("/api/auth",        authRoutes);
app.use("/api/restaurants", restaurantRoutes);
app.use("/api/cart",        cartRoutes);
app.use("/api/orders",      orderRoutes);
app.use("/api/admin",       adminRoutes);
app.use("/api/owner",       ownerRoutes);
app.use("/api/coupons",     couponRoutes);
app.use("/api/favorites",   favoriteRoutes);
app.use("/api/reviews",     reviewRoutes);
app.use("/api/chat",        chatRoutes);
app.use("/api/riders",      riderRoutes);
app.use("/api/feedback",    feedbackRoutes);

app.get("/api/health", (req, res) => {
  res.json({ ok: true, service: "foodkart", time: Date.now(), sockets: true, chatbot: true });
});

const PUBLIC_DIR = path.resolve(__dirname, "../public");
app.use(express.static(PUBLIC_DIR));

app.get("/admin", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "admin.html")));
app.get("/owner", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "owner.html")));
app.get("/rider", (req, res) => res.sendFile(path.join(PUBLIC_DIR, "rider.html")));

app.get(/^\/(?!api).*/, (req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, "index.html"));
});

app.use((err, req, res, next) => {
  console.error("Error:", err);
  res.status(err.status || 500).json({ error: err.message || "Server error" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`\n🍔 FoodKart server running → http://localhost:${PORT}`);
  console.log(`⚡ Socket.io ready for real-time order updates`);
  console.log(`🤖 Chatbot ready at POST /api/chat`);
  console.log(`👑 Admin panel → http://localhost:${PORT}/admin.html`);
  console.log(`🏪 Owner panel → http://localhost:${PORT}/owner.html`);
  console.log(`🛵 Rider panel → http://localhost:${PORT}/rider.html\n`);
});