// Carrito y pedidos de los clientes
const express = require('express');
const pool = require('../db');
const { requiereSesion } = require('../seguridad');
const { calcularPedido, METODOS_ENTREGA } = require('../precios');

const router = express.Router();
const COMPROBANTES = ['BOLETA', 'FACTURA'];

// Normaliza la lista del carrito: [{ sku, cantidad }] sin repetidos
function leerItems(items) {
  if (!Array.isArray(items) || items.length === 0) return { error: 'El carrito está vacío' };
  const porSku = new Map();
  for (const it of items) {
    const sku = String(it?.sku || '').trim().toUpperCase();
    const cantidad = Number(it?.cantidad);
    if (!sku || !Number.isInteger(cantidad) || cantidad < 1 || cantidad > 999) {
      return { error: 'Cantidad inválida en el carrito' };
    }
    porSku.set(sku, (porSku.get(sku) || 0) + cantidad);
  }
  return { items: [...porSku].map(([sku, cantidad]) => ({ sku, cantidad })) };
}

// Busca los productos del carrito y revisa el stock.
// "cliente" puede ser el pool o una conexión dentro de una transacción.
async function prepararLineas(cliente, items, bloquear = false) {
  const skus = items.map((i) => i.sku);
  const r = await cliente.query(
    `SELECT id, sku, nombre, precio::float AS precio, stock, a_pedido_dias
     FROM productos WHERE sku = ANY($1)${bloquear ? ' FOR UPDATE' : ''}`, [skus]);
  const productos = new Map(r.rows.map((p) => [p.sku, p]));
  const lineas = [];
  for (const it of items) {
    const p = productos.get(it.sku);
    if (!p) return { error: `El producto ${it.sku} no existe`, status: 400 };
    if (p.a_pedido_dias === null && p.stock < it.cantidad) {
      return { error: `Stock insuficiente de ${p.nombre}: quedan ${p.stock} unidades`, status: 409 };
    }
    lineas.push({ producto_id: p.id, sku: p.sku, nombre: p.nombre, precio: p.precio, cantidad: it.cantidad });
  }
  return { lineas };
}

// Calcula los totales del carrito sin guardar nada (para la página Carrito)
router.post('/cotizar', async (req, res, next) => {
  try {
    const { items, error } = leerItems(req.body.items);
    if (error) return res.status(400).json({ error });
    const metodo = METODOS_ENTREGA.includes(req.body.metodo_entrega) ? req.body.metodo_entrega : 'RECOJO';
    const prep = await prepararLineas(pool, items);
    if (prep.error) return res.status(prep.status).json({ error: prep.error });
    res.json(calcularPedido(prep.lineas, metodo));
  } catch (err) { next(err); }
});

// Crear un pedido (requiere sesión)
router.post('/', requiereSesion, async (req, res, next) => {
  const { items, error } = leerItems(req.body.items);
  if (error) return res.status(400).json({ error });

  const metodo = req.body.metodo_entrega;
  const comprobante = req.body.comprobante;
  const direccion = String(req.body.direccion || '').trim();
  const ruc = String(req.body.ruc || '').trim();
  const razonSocial = String(req.body.razon_social || '').trim();

  if (!METODOS_ENTREGA.includes(metodo)) return res.status(400).json({ error: 'Elige un método de entrega' });
  if (!COMPROBANTES.includes(comprobante)) return res.status(400).json({ error: 'Elige boleta o factura' });
  if (metodo !== 'RECOJO' && direccion.length < 5) return res.status(400).json({ error: 'Escribe la dirección de entrega' });
  if (comprobante === 'FACTURA' && (!/^\d{11}$/.test(ruc) || razonSocial.length < 2)) {
    return res.status(400).json({ error: 'Para factura se necesita un RUC de 11 dígitos y la razón social' });
  }

  const cliente = await pool.connect();
  try {
    await cliente.query('BEGIN');
    const prep = await prepararLineas(cliente, items, true);
    if (prep.error) {
      await cliente.query('ROLLBACK');
      return res.status(prep.status).json({ error: prep.error });
    }
    const calculo = calcularPedido(prep.lineas, metodo);

    const ped = await cliente.query(
      `INSERT INTO pedidos (cliente_id, metodo_entrega, comprobante, subtotal, costo_envio, total, direccion, ruc, razon_social)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [req.usuario.id, metodo, comprobante, calculo.subtotal, calculo.costo_envio, calculo.total,
       metodo === 'RECOJO' ? null : direccion,
       comprobante === 'FACTURA' ? ruc : null,
       comprobante === 'FACTURA' ? razonSocial : null]);
    const pedidoId = ped.rows[0].id;

    for (const l of calculo.lineas) {
      await cliente.query(
        `INSERT INTO detalle_pedido (pedido_id, producto_id, cantidad, precio_unitario, descuento_pct)
         VALUES ($1, $2, $3, $4, $5)`,
        [pedidoId, l.producto_id, l.cantidad, l.precio, l.descuento_pct]);
      await cliente.query('UPDATE productos SET stock = GREATEST(stock - $1, 0) WHERE id = $2', [l.cantidad, l.producto_id]);
    }
    await cliente.query('COMMIT');
    res.status(201).json(await obtenerPedido(pedidoId));
  } catch (err) {
    await cliente.query('ROLLBACK').catch(() => {});
    next(err);
  } finally {
    cliente.release();
  }
});

const SELECT_PEDIDO = `
  SELECT p.id, p.estado, p.metodo_entrega, p.comprobante, p.direccion, p.ruc, p.razon_social,
         p.subtotal::float AS subtotal, p.costo_envio::float AS costo_envio, p.total::float AS total,
         p.creado_en, c.nombre AS cliente, c.email AS cliente_email,
         COALESCE(json_agg(json_build_object(
           'sku', pr.sku, 'nombre', pr.nombre, 'cantidad', d.cantidad,
           'precio_unitario', d.precio_unitario::float, 'descuento_pct', d.descuento_pct::float
         ) ORDER BY pr.nombre) FILTER (WHERE d.pedido_id IS NOT NULL), '[]') AS items
  FROM pedidos p
  JOIN clientes c ON c.id = p.cliente_id
  LEFT JOIN detalle_pedido d ON d.pedido_id = p.id
  LEFT JOIN productos pr ON pr.id = d.producto_id`;

async function obtenerPedido(id) {
  const r = await pool.query(`${SELECT_PEDIDO} WHERE p.id = $1 GROUP BY p.id, c.id`, [id]);
  return r.rows[0];
}

// Mis pedidos
router.get('/', requiereSesion, async (req, res, next) => {
  try {
    const r = await pool.query(
      `${SELECT_PEDIDO} WHERE p.cliente_id = $1 GROUP BY p.id, c.id ORDER BY p.id DESC`, [req.usuario.id]);
    res.json(r.rows);
  } catch (err) { next(err); }
});

// Detalle de un pedido (solo su dueño o un administrador)
router.get('/:id', requiereSesion, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(404).json({ error: 'Pedido no encontrado' });
    const pedido = await obtenerPedido(id);
    const dueno = pedido && (await pool.query('SELECT cliente_id FROM pedidos WHERE id = $1', [id])).rows[0].cliente_id;
    if (!pedido || (dueno !== req.usuario.id && req.usuario.rol !== 'ADMIN')) {
      return res.status(404).json({ error: 'Pedido no encontrado' });
    }
    res.json(pedido);
  } catch (err) { next(err); }
});

module.exports = { router, SELECT_PEDIDO, obtenerPedido };
