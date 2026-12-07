// Reglas de precios de SELMAG (sin acceso a base de datos, fáciles de probar).
//   - Descuento por volumen en cada línea: 5 % desde 5 unidades, 8 % desde 10.
//   - Envío: recojo en tienda gratis; Lima S/ 15 (gratis desde S/ 500);
//     provincia S/ 35.
//   - Todos los precios incluyen IGV.

const ENVIO_LIMA = 15;
const ENVIO_PROVINCIA = 35;
const ENVIO_GRATIS_DESDE = 500;
const METODOS_ENTREGA = ['RECOJO', 'LIMA', 'PROVINCIA'];

const redondear = (n) => Math.round(n * 100) / 100;

function descuentoPorVolumen(cantidad) {
  if (cantidad >= 10) return 8;
  if (cantidad >= 5) return 5;
  return 0;
}

function costoEnvio(metodo, subtotal) {
  if (metodo === 'LIMA') return subtotal >= ENVIO_GRATIS_DESDE ? 0 : ENVIO_LIMA;
  if (metodo === 'PROVINCIA') return ENVIO_PROVINCIA;
  return 0;
}

// lineas: [{ precio, cantidad, ...otros }]  ->  totales del pedido
function calcularPedido(lineas, metodoEntrega = 'RECOJO') {
  const detalle = lineas.map((l) => {
    const descuento_pct = descuentoPorVolumen(l.cantidad);
    const importe = redondear(l.precio * l.cantidad * (1 - descuento_pct / 100));
    return { ...l, descuento_pct, importe };
  });
  const subtotal = redondear(detalle.reduce((suma, l) => suma + l.importe, 0));
  const costo_envio = costoEnvio(metodoEntrega, subtotal);
  return { lineas: detalle, subtotal, costo_envio, total: redondear(subtotal + costo_envio) };
}

module.exports = { calcularPedido, descuentoPorVolumen, costoEnvio, METODOS_ENTREGA, ENVIO_GRATIS_DESDE };
