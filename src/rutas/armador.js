// Armador de tablero: kits de componentes sugeridos según el tipo de instalación.
// El cliente elige el tipo de tablero y agrega todo el kit al carrito de una vez.
const express = require('express');
const pool = require('../db');
const { calcularPedido } = require('../precios');

const router = express.Router();

const KITS = [
  {
    id: 'vivienda',
    nombre: 'Vivienda monofásica',
    descripcion: 'Casa o departamento de hasta 6 circuitos: alumbrado y tomacorrientes.',
    items: [
      { sku: 'SEL-TE-12', cantidad: 1, uso: 'Tablero de 12 polos' },
      { sku: 'SEL-ITM-2P32', cantidad: 1, uso: 'Interruptor general' },
      { sku: 'SEL-ID-2P40', cantidad: 1, uso: 'Protección de las personas contra fugas' },
      { sku: 'SEL-ITM-2P16', cantidad: 3, uso: 'Circuitos de alumbrado' },
      { sku: 'SEL-ITM-2P20', cantidad: 3, uso: 'Circuitos de tomacorrientes' },
    ],
  },
  {
    id: 'comercio',
    nombre: 'Local comercial trifásico',
    descripcion: 'Tienda u oficina con alimentación trifásica e iluminación LED.',
    items: [
      { sku: 'SEL-TM-36T', cantidad: 1, uso: 'Tablero trifásico de 36 polos' },
      { sku: 'SEL-ITM-3P63', cantidad: 1, uso: 'Interruptor general trifásico' },
      { sku: 'SEL-ID-4P40', cantidad: 1, uso: 'Protección diferencial trifásica' },
      { sku: 'SEL-ITM-2P16', cantidad: 4, uso: 'Circuitos de alumbrado' },
      { sku: 'SEL-ITM-2P20', cantidad: 6, uso: 'Circuitos de tomacorrientes' },
      { sku: 'SEL-LED-T8', cantidad: 4, uso: 'Luminarias del local' },
    ],
  },
  {
    id: 'taller',
    nombre: 'Taller con motor',
    descripcion: 'Taller con una máquina de hasta 4 kW y tomacorrientes de servicio.',
    items: [
      { sku: 'SEL-TM-24', cantidad: 1, uso: 'Tablero metálico de 24 polos' },
      { sku: 'SEL-ITM-3P63', cantidad: 1, uso: 'Interruptor general trifásico' },
      { sku: 'SEL-GM-0610', cantidad: 1, uso: 'Protección del motor' },
      { sku: 'SEL-CT-09', cantidad: 1, uso: 'Arranque del motor' },
      { sku: 'SEL-ITM-2P20', cantidad: 4, uso: 'Tomacorrientes de servicio' },
      { sku: 'SEL-CP-303', cantidad: 1, uso: 'Caja de pase para el cableado' },
    ],
  },
];

router.get('/kits', async (req, res, next) => {
  try {
    const skus = [...new Set(KITS.flatMap((k) => k.items.map((i) => i.sku)))];
    const r = await pool.query(
      `SELECT sku, nombre, precio::float AS precio, stock, a_pedido_dias FROM productos WHERE sku = ANY($1)`, [skus]);
    const productos = new Map(r.rows.map((p) => [p.sku, p]));

    const kits = KITS.map((kit) => {
      const items = kit.items
        .filter((i) => productos.has(i.sku))
        .map((i) => ({ ...productos.get(i.sku), cantidad: i.cantidad, uso: i.uso }));
      const { subtotal } = calcularPedido(items);
      return { id: kit.id, nombre: kit.nombre, descripcion: kit.descripcion, items, total: subtotal };
    });
    res.json(kits);
  } catch (err) { next(err); }
});

module.exports = router;
