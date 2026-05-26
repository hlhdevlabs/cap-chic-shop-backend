// ================================================================
// 🚀 server.js — Servidor Express Principal
// CRWN Shop Backend — Puente seguro entre React y SQLite/Turso
// ================================================================
'use strict';

const path = require('path');
const express = require('express');
const cors = require('cors');

// Cargar variables de entorno
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

// Rutas
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');

const app = express();
const PORT = process.env.PORT || 8788;

// Middleware global
app.use(cors({
  origin: function (origin, callback) {
    // Permite de manera dinámica cualquier origen para facilitar despliegues multiplataforma (Hostinger + Render)
    callback(null, true);
  },
  credentials: true,
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static files from the React frontend build
const distPath = path.resolve(__dirname, '../../dist');
app.use(express.static(distPath));

// Rutas API
app.use('/api/auth', authRoutes);
app.use('/api/admin', adminRoutes);

// Health check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'CRWN Shop Backend',
    time: new Date().toISOString(),
    db: process.env.DATABASE_URL || 'local.db',
  });
});

// For any other request, send back the index.html from dist (enables client-side routing)
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    return next();
  }
  res.sendFile(path.join(distPath, 'index.html'));
});

// 404 para rutas no encontradas
app.use((req, res) => {
  res.status(404).json({ error: `Ruta no encontrada: ${req.method} ${req.path}` });
});

// Error handler global
app.use((err, req, res, _next) => {
  console.error('Error no manejado:', err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

// Iniciar servidor
app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════╗');
  console.log('║   👑 CRWN Shop Backend                   ║');
  console.log(`║   ✅ Corriendo en http://localhost:${PORT}  ║`);
  console.log('║                                          ║');
  console.log('║   Rutas principales:                     ║');
  console.log('║   POST /api/auth/login                   ║');
  console.log('║   GET  /api/auth/profile                 ║');
  console.log('║   GET  /api/admin/dashboard              ║');
  console.log('║   GET  /api/admin/categories             ║');
  console.log('║   GET  /api/admin/products               ║');
  console.log('║   GET  /api/admin/orders                 ║');
  console.log('║   GET  /api/admin/coupons                ║');
  console.log('╚══════════════════════════════════════════╝');
  console.log('');
});

module.exports = app;
