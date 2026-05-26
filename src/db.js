const { createClient } = require("@libsql/client");
const path = require("path");

// Cargar variables de entorno desde la raíz o desde la carpeta backend
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const url = process.env.DATABASE_URL || "file:../local.db";
const authToken = process.env.DATABASE_AUTH_TOKEN;

console.log(`[Database] Connecting to ${url.startsWith("file:") ? "Local SQLite File" : "Turso Cloud DB"}`);

const client = createClient({
  url,
  authToken,
});

module.exports = client;
