# selmag-backend · Capa de negocio

API REST de **SELMAG** (e-commerce de tableros y materiales eléctricos) con **Node.js 22 + Express 4**.
Se conecta a PostgreSQL 16 (repositorio `selmag-database`) y la consume el front-end Angular (repositorio `selmag-frontend`).

## Organización del código

```
selmag-backend/
├── src/
│   ├── app.js          # Rutas de la API (Express), sin abrir el puerto
│   ├── server.js       # Punto de entrada: abre el puerto 3000
│   └── db.js           # Pool de conexiones a PostgreSQL (pg)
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
| GET | `/api/productos/:sku` | Detalle por código (pedido rápido) |

## Pruebas

```bash
# con PostgreSQL corriendo y las variables PGHOST, PGUSER, PGPASSWORD, PGDATABASE
npm install
npm test
```

En Azure DevOps el pipeline crea un PostgreSQL temporal con el `init.sql` del repositorio `selmag-database`, ejecuta las pruebas y publica los resultados en la pestaña **Tests**.
