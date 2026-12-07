// Cuentas de usuario: registro, inicio de sesión y datos del usuario actual
const express = require('express');
const pool = require('../db');
const { cifrarPassword, verificarPassword, crearToken, requiereSesion } = require('../seguridad');

const router = express.Router();
const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publico = (u) => ({ id: u.id, nombre: u.nombre, email: u.email, telefono: u.telefono, rol: u.rol });

// Crear cuenta de cliente
router.post('/registro', async (req, res, next) => {
  try {
    const nombre = String(req.body.nombre || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const telefono = String(req.body.telefono || '').trim() || null;

    if (nombre.length < 2) return res.status(400).json({ error: 'Escribe tu nombre' });
    if (!EMAIL_VALIDO.test(email)) return res.status(400).json({ error: 'El correo no es válido' });
    if (password.length < 6) return res.status(400).json({ error: 'La contraseña debe tener al menos 6 caracteres' });

    const existe = await pool.query('SELECT 1 FROM clientes WHERE email = $1', [email]);
    if (existe.rows.length) return res.status(409).json({ error: 'Ya existe una cuenta con ese correo' });

    const r = await pool.query(
      `INSERT INTO clientes (nombre, email, telefono, password_hash, rol)
       VALUES ($1, $2, $3, $4, 'CLIENTE')
       RETURNING id, nombre, email, telefono, rol`,
      [nombre, email, telefono, cifrarPassword(password)]);
    const usuario = r.rows[0];
    res.status(201).json({ token: crearToken(usuario), usuario: publico(usuario) });
  } catch (err) { next(err); }
});

// Iniciar sesión
router.post('/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const r = await pool.query(
      'SELECT id, nombre, email, telefono, rol, password_hash FROM clientes WHERE email = $1', [email]);
    const usuario = r.rows[0];
    if (!usuario || !verificarPassword(password, usuario.password_hash)) {
      return res.status(401).json({ error: 'Correo o contraseña incorrectos' });
    }
    res.json({ token: crearToken(usuario), usuario: publico(usuario) });
  } catch (err) { next(err); }
});

// Datos del usuario con sesión iniciada
router.get('/yo', requiereSesion, async (req, res, next) => {
  try {
    const r = await pool.query('SELECT id, nombre, email, telefono, rol FROM clientes WHERE id = $1', [req.usuario.id]);
    if (!r.rows.length) return res.status(401).json({ error: 'La cuenta ya no existe' });
    res.json(publico(r.rows[0]));
  } catch (err) { next(err); }
});

module.exports = router;
