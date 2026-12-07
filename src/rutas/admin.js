// Panel de administración (solo rol ADMIN)
const express = require('express');
const pool = require('../db');
const { requiereSesion, requiereAdmin } = require('../seguridad');
const { SELECT_PEDIDO, obtenerPedido } = require('./pedidos');
const { SELECT_PRODUCTO } = require('./catalogo');

const router = express.Router();
const ESTADOS = ['PENDIENTE', 'PREPARANDO', 'ENVIADO', 'ENTREGADO', 'CANCELADO'];

router.use(requiereSesion, requiereAdmin);

// Números para el tablero del administrador
router.get('/resumen', async (req, res, next) => {
  try {
    const r = await pool.query(`
      SELECT
        (SELECT COUNT(*)::int FROM pedidos) AS pedidos,
        (SELECT COUNT(*)::int FROM pedidos WHERE estado IN ('PENDIENTE', 'PREPARANDO')) AS por_atender,
        (SELECT COALESCE(SUM(total), 0)::float FROM pedidos WHERE estado <> 'CANCELADO') AS ventas,
        (SELECT COUNT(*)::int FROM clientes WHERE rol = 'CLIENTE') AS clientes,
        (SELECT COUNT(*)::int FROM productos WHERE stock = 0 AND a_pedido_dias IS NULL) AS sin_stock`);
    res.json(r.rows[0]);
  } catch (err) { next(err); }
});

// Todos los pedidos (filtro opcional ?estado=PENDIENTE)
router.get('/pedidos', async (req, res, next) => {
  try {
    const valores = [];
    let where = '';
    if (ESTADOS.includes(req.query.estado)) {
      valores.push(req.query.estado);
      where = ' WHERE p.estado = $1';
    }
    const r = await pool.query(`${SELECT_PEDIDO}${where} GROUP BY p.id, c.id ORDER BY p.id DESC`, valores);
    res.json(r.rows);
  } catch (err) { next(err); }
});

// Cambiar el estado de un pedido
router.patch('/pedidos/:id', async (req, res, next) => {
  try {
    const estado = req.body.estado;
    if (!ESTADOS.includes(estado)) return res.status(400).json({ error: `Estado inválido. Usa: ${ESTADOS.join(', ')}` });
    const r = await pool.query('UPDATE pedidos SET estado = $1 WHERE id = $2 RETURNING id', [estado, Number(req.params.id)]);
    if (!r.rows.length) return res.status(404).json({ error: 'Pedido no encontrado' });
    res.json(await obtenerPedido(r.rows[0].id));
  } catch (err) { next(err); }
});

// Editar precio, precio anterior y stock de un producto
router.patch('/productos/:sku', async (req, res, next) => {
  try {
    const cambios = [];
    const valores = [];
    const { precio, precio_anterior, stock } = req.body;

    if (precio !== undefined) {
      if (!(Number(precio) > 0)) return res.status(400).json({ error: 'El precio debe ser mayor que 0' });
      valores.push(Number(precio)); cambios.push(`precio = $${valores.length}`);
    }
    if (precio_anterior !== undefined) {
      const valor = precio_anterior === null || precio_anterior === '' ? null : Number(precio_anterior);
      if (valor !== null && !(valor > 0)) return res.status(400).json({ error: 'El precio anterior no es válido' });
      valores.push(valor); cambios.push(`precio_anterior = $${valores.length}`);
    }
    if (stock !== undefined) {
      if (!Number.isInteger(Number(stock)) || Number(stock) < 0) return res.status(400).json({ error: 'El stock debe ser un entero mayor o igual a 0' });
      valores.push(Number(stock)); cambios.push(`stock = $${valores.length}`);
    }
    if (!cambios.length) return res.status(400).json({ error: 'No hay cambios' });

    valores.push(req.params.sku.toUpperCase());
    const r = await pool.query(`UPDATE productos SET ${cambios.join(', ')} WHERE sku = $${valores.length} RETURNING sku`, valores);
    if (!r.rows.length) return res.status(404).json({ error: 'Producto no encontrado' });
    const actualizado = await pool.query(`${SELECT_PRODUCTO} WHERE p.sku = $1`, [r.rows[0].sku]);
    res.json(actualizado.rows[0]);
  } catch (err) { next(err); }
});

module.exports = router;
