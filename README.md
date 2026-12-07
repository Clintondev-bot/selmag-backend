# selmag-backend · Capa de negocio

API REST de **SELMAG** (e-commerce de tableros y materiales eléctricos) con **Node.js 22 + Express 4**.
Se conecta a PostgreSQL 16 (repositorio `selmag-database`) y la consume el front-end Angular (repositorio `selmag-frontend`).

## Organización del código

```
selmag-backend/
├── src/
│   ├── app.js          # Arma la API (Express) con todas las rutas, sin abrir el puerto
│   ├── server.js       # Punto de entrada: abre el puerto 3000
│   ├── db.js           # Pool de conexiones a PostgreSQL (pg)
│   ├── seguridad.js    # Contraseñas (scrypt) y sesiones con token firmado (HMAC)
│   ├── precios.js      # Reglas de descuento por volumen y costo de envío
│   └── rutas/
│       ├── catalogo.js # Categorías y productos
│       ├── cuentas.js  # Registro, login y usuario actual
│       ├── pedidos.js  # Carrito (cotizar) y pedidos del cliente
│       ├── admin.js    # Panel del administrador
│       └── armador.js  # Kits del armador de tablero
├── test/
│   └── api.test.js     # Pruebas de integración contra PostgreSQL real (node:test)
├── Dockerfile          # Imagen selmag-backend (node:22-alpine)
├── azure-pipelines.yml # CI/CD: Pruebas → Build → Deploy en vm-selmag
└── package.json
```

`app.js` y `server.js` están separados para que las pruebas usen la misma aplicación que producción, en un puerto aleatorio.

## Endpoints

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/health` | Estado de la API, de la base y versión desplegada |
| GET | `/api/categorias` | Categorías con su cantidad de productos |
| GET | `/api/productos?q=&categoria=` | Catálogo con búsqueda y filtro |
| GET | `/api/productos/:sku` | Detalle por código |
| POST | `/api/auth/registro` | Crear cuenta de cliente |
| POST | `/api/auth/login` | Iniciar sesión (devuelve un token) |
| GET | `/api/auth/yo` | Datos del usuario con sesión 🔒 |
| POST | `/api/pedidos/cotizar` | Totales del carrito: descuento por volumen y envío |
| POST | `/api/pedidos` | Crear pedido 🔒 |
| GET | `/api/pedidos` | Mis pedidos 🔒 |
| GET | `/api/pedidos/:id` | Detalle de un pedido 🔒 |
| GET | `/api/admin/resumen` | Números del negocio 🔑 |
| GET | `/api/admin/pedidos` | Todos los pedidos 🔑 |
| PATCH | `/api/admin/pedidos/:id` | Cambiar estado del pedido 🔑 |
| PATCH | `/api/admin/productos/:sku` | Cambiar precio y stock 🔑 |
| GET | `/api/armador/kits` | Kits sugeridos del armador de tablero |

🔒 requiere sesión (`Authorization: Bearer <token>`) · 🔑 requiere rol ADMIN

## Reglas de negocio

- Descuento por volumen en cada producto: **5 %** desde 5 unidades y **8 %** desde 10.
- Envío: recojo en tienda gratis; Lima S/ 15 (**gratis desde S/ 500**); provincia S/ 35.
- No se puede pedir más stock del disponible, salvo productos "a pedido".
- Factura: requiere RUC de 11 dígitos y razón social.

## Pruebas

```bash
# con PostgreSQL corriendo y las variables PGHOST, PGUSER, PGPASSWORD, PGDATABASE
npm install
npm test
```

En Azure DevOps el pipeline crea un PostgreSQL temporal con el `init.sql` del repositorio `selmag-database`, ejecuta las pruebas y publica los resultados en la pestaña **Tests**.
