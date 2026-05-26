const express = require("express");
const jwt = require("jsonwebtoken");
const client = require("../db");

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || "fallback-secret-for-dev-only-crwn-2026";

// Middleware to enforce admin role
function requireAdmin(req, res, next) {
  let token = null;

  // 1. Authorization header
  if (req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
    token = req.headers.authorization.split(" ")[1];
  }

  // 2. Cookie header
  if (!token && req.headers.cookie) {
    const list = {};
    req.headers.cookie.split(";").forEach((cookie) => {
      let [parts, ...rest] = cookie.split("=");
      if (parts) list[parts.trim()] = rest.join("=").trim();
    });
    token = list["auth_token"];
  }

  if (!token) {
    return res.status(401).json({ error: "No autenticado" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== "admin") {
      return res.status(403).json({ error: "Acceso denegado. Rol de admin requerido." });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: "Sesión inválida o expirada" });
  }
}

// Protect all admin endpoints
router.use(requireAdmin);

// ── GET /api/admin/dashboard ────────────────────────────────────
router.get("/dashboard", async (req, res, _next) => {
  try {
    // Ingresos brutos (status = 'paid')
    const grossRes = await client.execute("SELECT SUM(total) as total FROM orders WHERE status = 'paid'");
    const grossIncome = grossRes.rows[0]?.total || 0;

    // Conteo usuarios
    const usersRes = await client.execute("SELECT COUNT(*) as count FROM users");
    const usersCount = usersRes.rows[0]?.count || 0;

    // Conteo ordenes pendientes
    const activeRes = await client.execute("SELECT COUNT(*) as count FROM orders WHERE status = 'pending'");
    const activeOrdersCount = activeRes.rows[0]?.count || 0;

    // Productos
    const productsRes = await client.execute(
      "SELECT id, name, slug, description, price, stock, category_id, images, status, featured, created_at FROM products LIMIT 4"
    );
    const topProducts = productsRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      price: Number(row.price),
      stock: Number(row.stock),
      categoryId: row.category_id,
      images: row.images ? JSON.parse(row.images) : [],
      status: row.status,
      featured: Number(row.featured),
      createdAt: row.created_at,
    }));

    // Datos estáticos/dinámicos de ventas
    const salesData = [
      { name: "Lun", total: Math.floor(Math.random() * 5000) },
      { name: "Mar", total: Math.floor(Math.random() * 5000) },
      { name: "Mie", total: Math.floor(Math.random() * 5000) },
      { name: "Jue", total: Math.floor(Math.random() * 5000) },
      { name: "Vie", total: Math.floor(Math.random() * 5000) },
      { name: "Sab", total: Math.floor(Math.random() * 5000) },
      { name: "Dom", total: Math.floor(Math.random() * 5000) },
    ];

    res.json({
      grossIncome: Number(grossIncome),
      usersCount: Number(usersCount),
      activeOrdersCount: Number(activeOrdersCount),
      salesData,
      topProducts,
    });
  } catch (error) {
    console.error("Dashboard error:", error);
    res.status(500).json({ error: "Failed to load dashboard data" });
  }
});

// ── GET /api/admin/categories ───────────────────────────────────
router.get("/categories", async (req, res, _next) => {
  try {
    const dbRes = await client.execute(
      `SELECT c.id, c.name, c.slug, c.description, c.image, COUNT(p.id) as productsCount 
       FROM categories c 
       LEFT JOIN products p ON c.id = p.category_id 
       GROUP BY c.id`
    );

    const data = dbRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      image: row.image,
      productsCount: Number(row.productsCount),
    }));

    res.json(data);
  } catch (error) {
    console.error("Categories error:", error);
    res.status(500).json({ error: "Failed to load categories" });
  }
});

// ── GET /api/admin/customers ────────────────────────────────────
router.get("/customers", async (req, res, _next) => {
  try {
    const dbRes = await client.execute(
      `SELECT customer_name as name, customer_phone as phone, COUNT(*) as ordersCount, SUM(total) as totalSpent, MAX(created_at) as lastOrder 
       FROM orders 
       GROUP BY customer_phone 
       ORDER BY totalSpent DESC`
    );

    const data = dbRes.rows.map((row) => ({
      name: row.name,
      phone: row.phone,
      ordersCount: Number(row.ordersCount),
      totalSpent: Number(row.totalSpent),
      lastOrder: row.lastOrder,
    }));

    res.json(data);
  } catch (error) {
    console.error("Customers error:", error);
    res.status(500).json({ error: "Failed to load customers" });
  }
});

// ── GET /api/admin/inventory ────────────────────────────────────
router.get("/inventory", async (req, res, _next) => {
  try {
    const dbRes = await client.execute(
      `SELECT p.id, p.name, p.stock, c.name as categoryName 
       FROM products p 
       LEFT JOIN categories c ON p.category_id = c.id`
    );

    const data = dbRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      stock: Number(row.stock),
      categoryName: row.categoryName || "Sin Categoría",
    }));

    res.json(data);
  } catch (error) {
    console.error("Inventory error:", error);
    res.status(500).json({ error: "Failed to load inventory" });
  }
});

// ── POST /api/admin/inventory/update-stock ─────────────────────
router.post("/inventory/update-stock", async (req, res, _next) => {
  try {
    const { id, stock } = req.body;
    if (!id || stock === undefined) {
      return res.status(400).json({ success: false, error: "ID y stock requeridos" });
    }

    await client.execute({
      sql: "UPDATE products SET stock = ? WHERE id = ?",
      args: [Number(stock), id],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Update stock error:", error);
    res.status(500).json({ success: false, error: "Failed to update stock" });
  }
});

// ── GET /api/admin/orders ───────────────────────────────────────
router.get("/orders", async (req, res, _next) => {
  try {
    const dbRes = await client.execute(
      "SELECT id, customer_name, customer_phone, customer_address, total, status, items, created_at FROM orders ORDER BY created_at DESC"
    );

    const data = dbRes.rows.map((row) => ({
      id: row.id,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      customerAddress: row.customer_address,
      total: Number(row.total),
      status: row.status,
      items: row.items ? JSON.parse(row.items) : [],
      createdAt: row.created_at,
    }));

    res.json(data);
  } catch (error) {
    console.error("Orders error:", error);
    res.status(500).json({ error: "Failed to load orders" });
  }
});

// ── POST /api/admin/orders/update-status ────────────────────────
router.post("/orders/update-status", async (req, res, _next) => {
  try {
    const { id, status } = req.body;
    if (!id || !status) {
      return res.status(400).json({ success: false, error: "ID y status requeridos" });
    }

    await client.execute({
      sql: "UPDATE orders SET status = ? WHERE id = ?",
      args: [status, id],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Update order status error:", error);
    res.status(500).json({ success: false, error: "Failed to update order status" });
  }
});

// ── POST /api/admin/orders/delete ──────────────────────────────
router.post("/orders/delete", async (req, res, _next) => {
  try {
    const { id } = req.body;
    if (!id) {
      return res.status(400).json({ success: false, error: "ID requerido" });
    }

    await client.execute({
      sql: "DELETE FROM orders WHERE id = ?",
      args: [id],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Delete order error:", error);
    res.status(500).json({ success: false, error: "Failed to delete order" });
  }
});

// ── GET /api/admin/products ─────────────────────────────────────
router.get("/products", async (req, res, _next) => {
  try {
    const dbRes = await client.execute(
      "SELECT id, name, slug, description, price, stock, category_id, images, status, featured, created_at FROM products ORDER BY created_at DESC"
    );

    const data = dbRes.rows.map((row) => ({
      id: row.id,
      name: row.name,
      slug: row.slug,
      description: row.description,
      price: Number(row.price),
      stock: Number(row.stock),
      categoryId: row.category_id,
      images: row.images ? JSON.parse(row.images) : [],
      status: row.status,
      featured: Number(row.featured),
      createdAt: row.created_at,
    }));

    res.json(data);
  } catch (error) {
    console.error("Products list error:", error);
    res.status(500).json({ error: "Failed to load products" });
  }
});

// ── POST /api/admin/products ────────────────────────────────────
router.post("/products", async (req, res, _next) => {
  try {
    const data = req.body;
    if (!data.name || !data.price) {
      return res.status(400).json({ success: false, error: "Nombre y precio requeridos" });
    }

    const id = crypto.randomUUID();
    const slug = data.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") + "-" + Date.now();
    const createdAt = new Date().toISOString();

    await client.execute({
      sql: "INSERT INTO products (id, name, slug, description, price, stock, category_id, images, status, featured, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      args: [
        id,
        data.name,
        slug,
        data.description || "",
        parseFloat(data.price),
        data.stock ? parseInt(data.stock) : 0,
        data.categoryId || null,
        data.images ? JSON.stringify(data.images) : "[]",
        data.status || "active",
        data.featured ? 1 : 0,
        createdAt,
      ],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Create product error:", error);
    res.status(500).json({ success: false, error: "Failed to create product" });
  }
});

// ── POST /api/admin/products/delete ─────────────────────────────
router.post("/products/delete", async (req, res, _next) => {
  try {
    const { id } = req.body;
    if (!id) {
      return res.status(400).json({ success: false, error: "ID requerido" });
    }

    await client.execute({
      sql: "DELETE FROM products WHERE id = ?",
      args: [id],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Delete product error:", error);
    res.status(500).json({ success: false, error: "Failed to delete product" });
  }
});

// ── GET /api/admin/coupons ──────────────────────────────────────
router.get("/coupons", async (req, res, _next) => {
  try {
    const dbRes = await client.execute("SELECT id, code, type, value, expiration_date, usage_limit, usage_count, is_active, created_at FROM coupons ORDER BY created_at DESC");

    const data = dbRes.rows.map((row) => ({
      id: row.id,
      code: row.code,
      type: row.type,
      value: Number(row.value),
      expirationDate: row.expiration_date,
      usageLimit: row.usage_limit ? Number(row.usage_limit) : null,
      usageCount: Number(row.usage_count || 0),
      isActive: Boolean(row.is_active),
      createdAt: row.created_at,
    }));

    res.json(data);
  } catch (error) {
    console.error("Coupons error:", error);
    res.status(500).json({ error: "Failed to load coupons" });
  }
});

// ── POST /api/admin/coupons ─────────────────────────────────────
router.post("/coupons", async (req, res, _next) => {
  try {
    const data = req.body;
    if (!data.code || !data.type || !data.value) {
      return res.status(400).json({ success: false, error: "Código, tipo y valor requeridos" });
    }

    const id = crypto.randomUUID();
    const code = data.code.toUpperCase().trim();
    const createdAt = new Date().toISOString();

    await client.execute({
      sql: "INSERT INTO coupons (id, code, type, value, usage_limit, usage_count, is_active, created_at) VALUES (?, ?, ?, ?, ?, 0, 1, ?)",
      args: [
        id,
        code,
        data.type,
        parseFloat(data.value),
        data.usageLimit ? parseInt(data.usageLimit) : null,
        createdAt,
      ],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Create coupon error:", error);
    if (error.message?.includes("UNIQUE constraint failed")) {
      return res.json({ success: false, error: "El código de cupón ya existe." });
    }
    res.status(500).json({ success: false, error: "Failed to create coupon" });
  }
});

// ── POST /api/admin/coupons/toggle ──────────────────────────────
router.post("/coupons/toggle", async (req, res, _next) => {
  try {
    const { id, isActive } = req.body;
    if (!id || isActive === undefined) {
      return res.status(400).json({ success: false, error: "ID e isActive requeridos" });
    }

    await client.execute({
      sql: "UPDATE coupons SET is_active = ? WHERE id = ?",
      args: [isActive ? 1 : 0, id],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Toggle coupon status error:", error);
    res.status(500).json({ success: false, error: "Failed to toggle coupon status" });
  }
});

// ── POST /api/admin/coupons/delete ──────────────────────────────
router.post("/coupons/delete", async (req, res, _next) => {
  try {
    const { id } = req.body;
    if (!id) {
      return res.status(400).json({ success: false, error: "ID requerido" });
    }

    await client.execute({
      sql: "DELETE FROM coupons WHERE id = ?",
      args: [id],
    });

    res.json({ success: true });
  } catch (error) {
    console.error("Delete coupon error:", error);
    res.status(500).json({ success: false, error: "Failed to delete coupon" });
  }
});

module.exports = router;
