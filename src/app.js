// SELMAG - Capa de negocio: API REST con Node.js + Express
// La app se arma aquí y se exporta sin abrir el puerto.
// server.js la pone a escuchar; las pruebas la importan directamente.
const express = require('express');
const pool = require('./db');
const catalogo = require('./rutas/catalogo');
const cuentas = require('./rutas/cuentas');
const pedidos = require('./rutas/pedidos');
const admin = require('./rutas/admin');
const armador = require('./rutas/armador');

// No hace falta CORS: Nginx sirve el front y la API desde el mismo dominio.
const app = express();
app.use(express.json({ limit: '100kb' }));

// Estado del servicio: prueba que la API llega a la base de datos
app.get('/api/health', async (req, res) => {
  try {
    const r = await pool.query('SELECT version() AS version, NOW() AS hora');
    res.json({
      api: 'ok',
      db: 'ok',
      version: process.env.APP_VERSION || 'local',
      postgres: r.rows[0].version.split(' on ')[0],
      hora: r.rows[0].hora,
    });
  } catch (err) {
    res.status(503).json({ api: 'ok', db: 'error', detalle: err.message });
  }
});

app.use('/api', catalogo.router);        // /api/categorias, /api/productos
app.use('/api/auth', cuentas);           // registro, login, yo
app.use('/api/pedidos', pedidos.router); // carrito y pedidos del cliente
app.use('/api/admin', admin);            // panel del administrador
app.use('/api/armador', armador);        // kits del armador de tablero

// Rutas /api que no existen
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
  console.error(err);
  res.status(500).json({ error: 'Error interno del servidor' });
});

module.exports = app;
