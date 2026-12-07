// Pruebas de integración de la API de SELMAG.
// Se ejecutan contra una base PostgreSQL REAL cargada con el init.sql
// del repositorio selmag-database (el pipeline la crea en un contenedor).
// Usan el runner de pruebas que trae Node.js 20 (node:test): no hay que
// instalar Jest ni Supertest.
//
// Ejecutar:  npm test   (con PGHOST, PGUSER, PGPASSWORD y PGDATABASE definidos)
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const pool = require('../src/db');

let server;
let base;

before(async () => {
  server = app.listen(0); // puerto libre al azar
  await new Promise((ok) => server.once('listening', ok));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((ok) => server.close(ok));
  await pool.end();
});

async function get(ruta) {
  const res = await fetch(base + ruta);
  return { status: res.status, body: await res.json() };
}

test('GET /api/health confirma que la API llega a PostgreSQL', async () => {
  const { status, body } = await get('/api/health');
  assert.equal(status, 200);
  assert.equal(body.api, 'ok');
  assert.equal(body.db, 'ok');
  assert.match(body.postgres, /^PostgreSQL 16/);
});

test('GET /api/categorias devuelve las 6 categorías con su cantidad de productos', async () => {
  const { status, body } = await get('/api/categorias');
  assert.equal(status, 200);
  assert.equal(body.length, 6);
  const tableros = body.find((c) => c.slug === 'tableros');
  assert.ok(tableros, 'falta la categoría tableros');
  assert.equal(tableros.productos, 5);
});

test('GET /api/productos lista el catálogo con los más vendidos primero', async () => {
  const { status, body } = await get('/api/productos');
  assert.equal(status, 200);
  assert.equal(body.length, 10);
  assert.equal(body[0].mas_vendido, true);
  assert.equal(typeof body[0].precio, 'number');
});

test('GET /api/productos?categoria= filtra por categoría', async () => {
  const { body } = await get('/api/productos?categoria=termomagneticos');
  assert.equal(body.length, 3);
  assert.ok(body.every((p) => p.categoria_slug === 'termomagneticos'));
});

test('GET /api/productos?q= busca por nombre sin importar mayúsculas', async () => {
  const { body } = await get('/api/productos?q=DIFERENCIAL');
  assert.equal(body.length, 1);
  assert.equal(body[0].sku, 'SEL-ID-2P40');
});

test('GET /api/productos/:sku encuentra el producto aunque el código venga en minúsculas', async () => {
  const { status, body } = await get('/api/productos/sel-tm-24');
  assert.equal(status, 200);
  assert.equal(body.sku, 'SEL-TM-24');
  assert.equal(body.marca, 'SELMAG Pro');
  assert.equal(body.precio, 289.9);
});

test('GET /api/productos/:sku devuelve 404 si el código no existe', async () => {
  const { status, body } = await get('/api/productos/NO-EXISTE');
  assert.equal(status, 404);
  assert.equal(body.error, 'Producto no encontrado');
});

test('La búsqueda resiste una inyección SQL (consultas parametrizadas)', async () => {
  const { status, body } = await get(`/api/productos?q=${encodeURIComponent("' OR 1=1 --")}`);
  assert.equal(status, 200);
  assert.equal(body.length, 0);
});

test('Una ruta /api desconocida responde 404 en JSON', async () => {
  const { status } = await get('/api/no-existe');
  assert.equal(status, 404);
});
