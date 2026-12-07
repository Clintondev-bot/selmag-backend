// Pruebas de integración de la API de SELMAG.
// Se ejecutan contra una base PostgreSQL REAL cargada con init.sql y las
// migraciones del repositorio selmag-database (el pipeline la crea en un
// contenedor). Usan el runner de pruebas que trae Node.js (node:test).
//
// Ejecutar:  npm test   (con PGHOST, PGUSER, PGPASSWORD y PGDATABASE definidos)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const pool = require('../src/db');

let server;
let base;
const correo = `cliente.${Date.now()}@prueba.pe`;
let tokenCliente;
let tokenAdmin;
let pedidoId;

before(async () => {
  server = app.listen(0); // puerto libre al azar
  await new Promise((ok) => server.once('listening', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((ok) => server.close(ok));
  await pool.end();
});

async function pedir(metodo, ruta, { body, token } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(base + ruta, { method: metodo, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, body: await res.json() };
}
const get = (ruta, opciones) => pedir('GET', ruta, opciones);
const post = (ruta, body, token) => pedir('POST', ruta, { body, token });
const patch = (ruta, body, token) => pedir('PATCH', ruta, { body, token });

// ---------- Catálogo ----------

test('GET /api/health confirma que la API llega a PostgreSQL', async () => {
  const { status, body } = await get('/api/health');
  assert.equal(status, 200);
  assert.equal(body.api, 'ok');
  assert.equal(body.db, 'ok');
  assert.match(body.postgres, /^PostgreSQL 16/);
});

test('GET /api/categorias devuelve las 6 categorías, todas con productos', async () => {
  const { status, body } = await get('/api/categorias');
  assert.equal(status, 200);
  assert.equal(body.length, 6);
  assert.equal(body.find((c) => c.slug === 'tableros').productos, 5);
  assert.ok(body.every((c) => c.productos > 0));
});

test('GET /api/productos lista el catálogo con los más vendidos primero', async () => {
  const { status, body } = await get('/api/productos');
  assert.equal(status, 200);
  assert.equal(body.length, 16);
  assert.equal(body[0].mas_vendido, true);
  assert.equal(typeof body[0].precio, 'number');
});

test('GET /api/productos?categoria= filtra por categoría', async () => {
  const { body } = await get('/api/productos?categoria=termomagneticos');
  assert.equal(body.length, 4);
  assert.ok(body.every((p) => p.categoria_slug === 'termomagneticos'));
});

test('GET /api/productos?q= busca por nombre o marca sin importar mayúsculas', async () => {
  const porNombre = await get('/api/productos?q=DIFERENCIAL');
  assert.deepEqual(porNombre.body.map((p) => p.sku).sort(), ['SEL-ID-2P40', 'SEL-ID-4P40']);
  const porMarca = await get('/api/productos?q=siemens');
  assert.deepEqual(porMarca.body.map((p) => p.sku), ['SEL-GM-0610']);
});

test('GET /api/productos/:sku encuentra el producto aunque el código venga en minúsculas', async () => {
  const { status, body } = await get('/api/productos/sel-tm-24');
  assert.equal(status, 200);
  assert.equal(body.sku, 'SEL-TM-24');
  assert.equal(body.marca, 'SELMAG Pro');
  assert.equal(body.precio, 289.9);
});

test('GET /api/productos/:sku devuelve 404 si el código no existe', async () => {
  const { status } = await get('/api/productos/NO-EXISTE');
  assert.equal(status, 404);
});

test('La búsqueda resiste una inyección SQL (consultas parametrizadas)', async () => {
  const { status, body } = await get(`/api/productos?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(status, 200);
  assert.equal(body.length, 0);
});

// ---------- Cuentas ----------

test('Registro de cliente devuelve un token de sesión', async () => {
  const { status, body } = await post('/api/auth/registro', { nombre: 'Cliente Prueba', email: correo, password: 'secreta123' });
  assert.equal(status, 201);
  assert.ok(body.token);
  assert.equal(body.usuario.rol, 'CLIENTE');
  tokenCliente = body.token;
});

test('No se puede registrar dos veces el mismo correo', async () => {
  const { status } = await post('/api/auth/registro', { nombre: 'Otra', email: correo, password: 'secreta123' });
  assert.equal(status, 409);
});

test('El registro rechaza contraseñas cortas', async () => {
  const { status } = await post('/api/auth/registro', { nombre: 'Corta', email: 'corta@prueba.pe', password: '123' });
  assert.equal(status, 400);
});

test('Login con contraseña incorrecta devuelve 401 y con la correcta da sesión', async () => {
  assert.equal((await post('/api/auth/login', { email: correo, password: 'equivocada' })).status, 401);
  const ok = await post('/api/auth/login', { email: correo.toUpperCase(), password: 'secreta123' });
  assert.equal(ok.status, 200);
  const yo = await get('/api/auth/yo', { token: ok.body.token });
  assert.equal(yo.body.email, correo);
});

test('Un token alterado no da acceso', async () => {
  const { status } = await get('/api/auth/yo', { token: tokenCliente.slice(0, -2) + 'xx' });
  assert.equal(status, 401);
});

// ---------- Carrito y pedidos ----------

test('Cotizar aplica 8 % por volumen y cobra envío a Lima bajo S/ 500', async () => {
  const { status, body } = await post('/api/pedidos/cotizar', {
    items: [{ sku: 'SEL-ITM-2P32', cantidad: 10 }], metodo_entrega: 'LIMA' });
  assert.equal(status, 200);
  assert.equal(body.lineas[0].descuento_pct, 8);
  assert.equal(body.subtotal, 391);
  assert.equal(body.costo_envio, 15);
  assert.equal(body.total, 406);
});

test('El envío a Lima es gratis desde S/ 500', async () => {
  const { body } = await post('/api/pedidos/cotizar', {
    items: [{ sku: 'SEL-TM-24', cantidad: 2 }], metodo_entrega: 'LIMA' });
  assert.equal(body.subtotal, 579.8);
  assert.equal(body.costo_envio, 0);
});

test('Crear un pedido exige iniciar sesión', async () => {
  const { status } = await post('/api/pedidos', { items: [{ sku: 'SEL-TE-12', cantidad: 1 }] });
  assert.equal(status, 401);
});

test('Una factura sin RUC válido se rechaza', async () => {
  const { status } = await post('/api/pedidos', {
    items: [{ sku: 'SEL-TE-12', cantidad: 1 }], metodo_entrega: 'RECOJO', comprobante: 'FACTURA', ruc: '123' }, tokenCliente);
  assert.equal(status, 400);
});

test('No se puede pedir más stock del disponible', async () => {
  const { status, body } = await post('/api/pedidos', {
    items: [{ sku: 'SEL-TM-36T', cantidad: 50 }], metodo_entrega: 'RECOJO', comprobante: 'BOLETA' }, tokenCliente);
  assert.equal(status, 409);
  assert.match(body.error, /Stock insuficiente/);
});

test('Crear un pedido guarda el total correcto y descuenta el stock', async () => {
  const { status, body } = await post('/api/pedidos', {
    items: [{ sku: 'SEL-ITM-2P32', cantidad: 10 }],
    metodo_entrega: 'LIMA', direccion: 'Av. Arequipa 1234, Lima', comprobante: 'FACTURA',
    ruc: '20123456789', razon_social: 'Instalaciones Prueba SAC' }, tokenCliente);
  assert.equal(status, 201);
  assert.equal(body.estado, 'PENDIENTE');
  assert.equal(body.total, 406);
  assert.equal(body.items.length, 1);
  pedidoId = body.id;

  const producto = await get('/api/productos/SEL-ITM-2P32');
  assert.equal(producto.body.stock, 190);
});

test('Mis pedidos muestra solo los pedidos del cliente', async () => {
  const { status, body } = await get('/api/pedidos', { token: tokenCliente });
  assert.equal(status, 200);
  assert.equal(body.length, 1);
  assert.equal(body[0].id, pedidoId);
});

// ---------- Administración ----------

test('Un cliente no puede entrar al panel de administración', async () => {
  const { status } = await get('/api/admin/pedidos', { token: tokenCliente });
  assert.equal(status, 403);
});

test('El administrador inicia sesión y ve el resumen y los pedidos', async () => {
  const login = await post('/api/auth/login', { email: 'admin@selmag.pe', password: 'Admin2026!' });
  assert.equal(login.status, 200);
  assert.equal(login.body.usuario.rol, 'ADMIN');
  tokenAdmin = login.body.token;

  const resumen = await get('/api/admin/resumen', { token: tokenAdmin });
  assert.ok(resumen.body.pedidos >= 1);
  const lista = await get('/api/admin/pedidos', { token: tokenAdmin });
  assert.ok(lista.body.some((p) => p.id === pedidoId));
});

test('El administrador cambia el estado del pedido y el cliente lo ve', async () => {
  assert.equal((await patch(`/api/admin/pedidos/${pedidoId}`, { estado: 'VOLANDO' }, tokenAdmin)).status, 400);
  const cambio = await patch(`/api/admin/pedidos/${pedidoId}`, { estado: 'ENVIADO' }, tokenAdmin);
  assert.equal(cambio.status, 200);
  const visto = await get(`/api/pedidos/${pedidoId}`, { token: tokenCliente });
  assert.equal(visto.body.estado, 'ENVIADO');
});

test('El administrador actualiza precio y stock de un producto', async () => {
  const { status, body } = await patch('/api/admin/productos/SEL-CP-303', { precio: 59.9, stock: 100 }, tokenAdmin);
  assert.equal(status, 200);
  assert.equal(body.precio, 59.9);
  assert.equal(body.stock, 100);
  assert.equal((await patch('/api/admin/productos/SEL-CP-303', { stock: -1 }, tokenAdmin)).status, 400);
});

// ---------- Armador de tablero ----------

test('El armador de tablero ofrece 3 kits completos con su precio', async () => {
  const { status, body } = await get('/api/armador/kits');
  assert.equal(status, 200);
  assert.deepEqual(body.map((k) => k.id), ['vivienda', 'comercio', 'taller']);
  for (const kit of body) {
    assert.ok(kit.items.length >= 5, `el kit ${kit.id} está incompleto`);
    assert.ok(kit.total > 0);
  }
});

test('Una ruta /api desconocida responde 404 en JSON', async () => {
  const { status } = await get('/api/no-existe');
  assert.equal(status, 404);
});
