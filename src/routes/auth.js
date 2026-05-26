const express = require("express");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const client = require("../db");

const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || "fallback-secret-for-dev-only-crwn-2026";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@gmail.com";

// Helper to hash passwords using SHA-256 to match the frontend auth-utils
function hashPassword(password) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

function verifyPassword(password, hash) {
  return hashPassword(password) === hash;
}

// Helper to get cookies manually
function parseCookies(req) {
  const list = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;

  cookieHeader.split(";").forEach((cookie) => {
    let [parts, ...rest] = cookie.split("=");
    if (!parts) return;
    const name = parts.trim();
    const val = rest.join("=").trim();
    list[name] = val;
  });
  return list;
}

// Helper to verify a session token
function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (err) {
    return null;
  }
}

// Endpoint: POST /api/auth/login
router.post("/login", async (req, res, _next) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ success: false, error: "Usuario/Email y contraseña requeridos" });
    }

    const cleanEmail = email.trim();
    const cleanPassword = password.trim();
    const MAX_AGE_MS = 1000 * 60 * 60 * 24 * 30; // 30 days

    // --- Custom Admin Login Fallback ---
    if (
      (cleanEmail === "admin@admin.com" && cleanPassword === "admin123") ||
      (cleanEmail === "1102806319" && cleanPassword === "1102806319")
    ) {
      const user = {
        id: "admin-custom",
        name: "Admin Principal",
        email: "admin@admin.com",
        picture: "",
        role: "admin",
      };
      const token = jwt.sign(user, JWT_SECRET, { expiresIn: "30d" });

      const isProduction = process.env.NODE_ENV === "production";
      res.setHeader(
        "Set-Cookie",
        `auth_token=${token}; HttpOnly; Max-Age=${30 * 24 * 60 * 60}; Path=/; SameSite=${isProduction ? "None" : "Lax"}${isProduction ? "; Secure" : ""}`
      );
      return res.json({ success: true, user, token });
    }
    // -----------------------------------

    // Buscar en la base de datos
    const dbRes = await client.execute({
      sql: "SELECT id, name, email, password, picture, role FROM users WHERE email = ? LIMIT 1",
      args: [cleanEmail],
    });

    const userRecord = dbRes.rows[0];

    if (!userRecord || !userRecord.password) {
      return res.json({ success: false, error: "Credenciales inválidas" });
    }

    // Verificar contraseña
    const isValid = verifyPassword(cleanPassword, userRecord.password);
    if (!isValid) {
      return res.json({ success: false, error: "Credenciales inválidas" });
    }

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      picture: userRecord.picture || "",
      role: userRecord.role || "user",
    };

    const token = jwt.sign(user, JWT_SECRET, { expiresIn: "30d" });

    const isProduction = process.env.NODE_ENV === "production";
    res.setHeader(
      "Set-Cookie",
      `auth_token=${token}; HttpOnly; Max-Age=${30 * 24 * 60 * 60}; Path=/; SameSite=${isProduction ? "None" : "Lax"}${isProduction ? "; Secure" : ""}`
    );
    return res.json({ success: true, user, token });
  } catch (error) {
    console.error("Login error:", error);
    return res.status(500).json({ success: false, error: "Error en el servidor" });
  }
});

// Endpoint: POST /api/auth/google
router.post("/google", async (req, res, _next) => {
  try {
    const { idToken } = req.body;
    if (!idToken) {
      return res.status(400).json({ success: false, error: "Missing idToken" });
    }

    let payload;
    if (idToken.split(".").length === 3) {
      const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${idToken}`);
      if (!response.ok) throw new Error("Invalid ID token");
      payload = await response.json();
    } else {
      const response = await fetch(`https://www.googleapis.com/oauth2/v3/userinfo?access_token=${idToken}`);
      if (!response.ok) throw new Error("Invalid Access token");
      payload = await response.json();
    }

    if (!payload.email) {
      throw new Error("Invalid token payload");
    }

    // Buscar o registrar
    let dbRes = await client.execute({
      sql: "SELECT id, name, email, picture, role FROM users WHERE email = ? LIMIT 1",
      args: [payload.email],
    });

    let userRecord = dbRes.rows[0];

    if (!userRecord) {
      const id = payload.sub;
      const name = payload.name;
      const email = payload.email;
      const picture = payload.picture;
      const role = email === ADMIN_EMAIL || email === "admin@admin.com" ? "admin" : "user";
      const createdAt = new Date().toISOString();

      await client.execute({
        sql: "INSERT INTO users (id, name, email, picture, role, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        args: [id, name, email, picture, role, createdAt],
      });

      dbRes = await client.execute({
        sql: "SELECT id, name, email, picture, role FROM users WHERE email = ? LIMIT 1",
        args: [payload.email],
      });
      userRecord = dbRes.rows[0];
    }

    if (!userRecord) throw new Error("Failed to sync user");

    const user = {
      id: userRecord.id,
      name: userRecord.name,
      email: userRecord.email,
      picture: userRecord.picture || "",
      role: userRecord.role || "user",
    };

    const token = jwt.sign(user, JWT_SECRET, { expiresIn: "30d" });

    const isProduction = process.env.NODE_ENV === "production";
    res.setHeader(
      "Set-Cookie",
      `auth_token=${token}; HttpOnly; Max-Age=${30 * 24 * 60 * 60}; Path=/; SameSite=${isProduction ? "None" : "Lax"}${isProduction ? "; Secure" : ""}`
    );
    return res.json({ success: true, user, token });
  } catch (error) {
    console.error("Google login error:", error);
    return res.status(500).json({ success: false, error: "Failed to authenticate" });
  }
});

// Endpoint: GET /api/auth/profile
router.get("/profile", async (req, res, _next) => {
  try {
    // 1. Intentar cabecera Authorization Bearer
    let token = null;
    if (req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
      token = req.headers.authorization.split(" ")[1];
    }

    // 2. Intentar Cookies si no hay cabecera
    if (!token) {
      const cookies = parseCookies(req);
      token = cookies["auth_token"];
    }

    if (!token) {
      return res.json(null);
    }

    const decoded = verifyToken(token);
    if (!decoded) {
      return res.json(null);
    }

    return res.json({
      id: decoded.id,
      name: decoded.name,
      email: decoded.email,
      picture: decoded.picture || "",
      role: decoded.role || "user",
    });
  } catch (error) {
    console.error("Profile error:", error);
    return res.json(null);
  }
});

// Endpoint: POST /api/auth/logout
router.post("/logout", (req, res, _next) => {
  const isProduction = process.env.NODE_ENV === "production";
  res.setHeader(
    "Set-Cookie",
    `auth_token=; HttpOnly; Max-Age=0; Path=/; SameSite=${isProduction ? "None" : "Lax"}${isProduction ? "; Secure" : ""}`
  );
  return res.json({ success: true });
});

module.exports = router;
