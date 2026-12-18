# OrderHub

```mermaid
flowchart LR
  CL[Cliente HTTP / curl] -->|POST /orders · GET /orders| API[Express API<br/>src/app.js]
  API --> MW[Middlewares<br/>helmet · cors · JSON · Zod · errorHandler]
  MW --> OS[Order Service<br/>src/modules/orders/order.service.js]
  OS -->|idempotencia por externalOrderId| DB[(MongoDB<br/>orders · customers)]
  OS -->|cliente existente y activo| DB
  OS -->|precios por productId| CC[catalogClient<br/>timeout configurable]
  CC -->|GET /products/:id| CAT[Catálogo externo<br/>DummyJSON o mock local]
  OS -->|snapshot · centavos · descuento| OS
  OS -->|Order.create atómico| DB
  DB -->|GET /orders · filtro · orden · paginación| API
  Q[queries.js B1–B5] --> DB
  S[seed.js c1..c3 · o1..o4] --> DB
  API -.->|404 JSON · errorHandler| CL
```

Servicio de órdenes con snapshot de precios — prueba técnica (Node.js + Express + MongoDB/Mongoose). No incluye frontend (aclaración de la consigna).

## Stack

- Node.js 18+ (probado con Node 24), Express, Mongoose/MongoDB, Zod.
- Tests: Jest + Supertest + `mongodb-memory-server` (no requiere MongoDB levantado para correr la suite).
- Catálogo externo: DummyJSON (`GET https://dummyjson.com/products/{id}`), con mock local incluido.

## Requisitos

- Node.js 18 o superior.
- MongoDB local o remoto para ejecutar la API (para `npm test` no hace falta: se usa MongoDB en memoria).

## Instalación y ejecución

```bash
npm install
cp .env.example .env        # en Windows: copy .env.example .env
npm run seed                # clientes c1..c3 y órdenes de ejemplo o1..o4 + índices
npm start                   # API en http://localhost:3000
```

Variables de entorno (`.env.example`):

| Variable | Default | Uso |
| --- | --- | --- |
| `PORT` | `3000` | Puerto HTTP |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/orderhub` | Conexión MongoDB |
| `CATALOG_BASE_URL` | `https://dummyjson.com` | URL base del catálogo externo |
| `CATALOG_TIMEOUT_MS` | `3000` | Timeout por consulta al catálogo |
| `CORS_ORIGIN` | `*` | Origen(es) permitidos |

### Catálogo mock (si DummyJSON no está disponible)

```bash
npm run mock:catalog                                      # http://localhost:3100
CATALOG_BASE_URL=http://localhost:3100 npm start          # PowerShell: $env:CATALOG_BASE_URL="http://localhost:3100"; npm start
```

El mock expone `GET /products/{id}` para IDs 1..12 con `{ id, title, price }` y devuelve 404 para IDs inexistentes.

## Endpoints

### `POST /orders`

Body:

```json
{
  "externalOrderId": "ORD-001",
  "customerId": "c1",
  "items": [{ "productId": 1, "quantity": 2 }]
}
```

Reglas:

- `externalOrderId` no vacío; `customerId` no vacío; `items` no vacío.
- `productId` y `quantity` enteros positivos; no se permiten `productId` repetidos en la orden.
- Cliente existente y activo (`c1` Ana y `c3` Sol activos; `c2` Luis inactivo).
- Precio unitario: redondeo decimal exacto (media hacia arriba) a centavos a partir de la representación decimal del `price` de DummyJSON (`id`, `title` y `price`), sin errores de punto flotante (por ejemplo `10.075 → 1008`, `10.074999999 → 1007`, `1.004999999 → 100`).
- `subtotalCents` por ítem = `unitPriceCents * quantity`; subtotal de la orden = suma de subtotales.
- Si subtotal >= 10000: `discountCents = Math.round(subtotal / 10)` (10% redondeado al centavo); si no, 0.
- `totalCents = subtotalCents - discountCents`.
- Se guarda un **snapshot** de ítems (`productId`, `title`, `unitPriceCents`, `quantity`, `subtotalCents`), `status: "CONFIRMED"`, `createdAt`, `subtotalCents`, `discountCents`, `totalCents`.
- Cualquier precio/total enviado por el cliente se ignora (Zod descarta campos desconocidos).
- La orden se guarda solo si todas las consultas al catálogo son válidas.

Respuestas:

| Caso | HTTP | Código |
| --- | --- | --- |
| Primera creación | 201 | — |
| Reintento mismo `externalOrderId` + mismo payload (ignorando orden de ítems) | 200 | devuelve la orden previa |
| Mismo `externalOrderId` + payload distinto | 409 | `IDEMPOTENCY_CONFLICT` |
| Datos inválidos | 400 | `VALIDATION_ERROR` |
| Cliente inexistente | 404 | `CUSTOMER_NOT_FOUND` |
| Cliente inactivo | 403 | `CUSTOMER_INACTIVE` |
| Producto inexistente (404 del catálogo) | 422 | `PRODUCT_NOT_FOUND` |
| Timeout del catálogo | 504 | `CATALOG_TIMEOUT` |
| Fallo externo / respuesta inválida | 502 | `CATALOG_UNAVAILABLE` / `CATALOG_INVALID_RESPONSE` |

Ejemplo:

```bash
curl -i -X POST http://localhost:3000/orders \
  -H "Content-Type: application/json" \
  -d '{"externalOrderId":"ORD-001","customerId":"c1","items":[{"productId":1,"quantity":11}]}'
```

### `GET /orders?customerId=c1&page=1&limit=10`

- Filtra por `customerId` (opcional).
- Ordena por `createdAt` descendente (desempate por `_id` descendente).
- Pagina con `page` y `limit` (enteros positivos; default `page=1`, `limit=10`; `limit` máximo 100; valores inválidos → 400).
- Devuelve `{ data, total, page, limit, totalPages }`.

### Otros

- `GET /health` → `{ "status": "ok" }`.
- `GET /customers` → clientes del seed (endpoint de apoyo).

Errores uniformes:

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Invalid request body", "details": [] } }
```

## Integración externa

`src/services/catalogClient.js` usa `fetch` con `AbortController` y `CATALOG_TIMEOUT_MS`. Mapeo:

- 404 del catálogo → 422 `PRODUCT_NOT_FOUND`.
- Timeout/abort → 504 `CATALOG_TIMEOUT`.
- 5xx, error de red → 502 `CATALOG_UNAVAILABLE`.
- JSON inválido o forma inválida (sin `id`/`title`/`price`, `price` no numérico/negativo, `id` que no coincide) → 502 `CATALOG_INVALID_RESPONSE`.

No hay fallback a precios locales/caché: si el servidor externo falla, la orden se rechaza y no se persiste nada (sin órdenes parciales).

## Idempotencia y concurrencia

- Fingerprint SHA-256 de `{ customerId, items }` con ítems ordenados por `productId` (solo `productId` + `quantity`): el orden de `items` no cambia la identidad y los campos extra se ignoran.
- Antes de consultar catálogo/cliente se busca la orden por `externalOrderId`: mismo fingerprint → 200; distinto → 409.
- Índice único `{ externalOrderId: 1 }` en MongoDB. Ante dos POST concurrentes, una inserción gana y la otra recibe `E11000`; el servicio relee la orden ganadora y responde 200 (mismo payload) o 409 (distinto). Nunca se duplica.

## MongoDB — sección B (`queries.js`)

```bash
mongosh "mongodb://127.0.0.1:27017/orderhub" queries.js
```

Resultados esperados con el seed (`npm run seed`):

| Consulta | Resultado |
| --- | --- |
| B1 | `Ana` (`c1`), `Sol` (`c3`) |
| B2 | `o3` (2026-11-12), `o1` (2026-11-05) |
| B3 | `c1`: total 12000, 1 orden; `c2`: total 5000, 1 orden |
| B4 | Ana: 1, Luis: 1, Sol: 0 |
| B5 | `uniq_externalOrderId` (unique) y `status_createdAt` (`{ status: 1, createdAt: -1 }`) |

Justificación de índices B5: el único evita `externalOrderId` duplicados y sirve a la idempotencia; el compuesto sigue la regla ESR (igualdad por `status`, luego rango/orden por `createdAt` descendente), cubriendo el filtro de B2 sin `COLLSCAN` ni sort en memoria.

## Tests

```bash
npm test
```

3 suites, 50 tests:

- `tests/money.test.js`: redondeo decimal exacto a centavos (`10.075 → 1008`, `10.074999999 → 1007`, `1.004999999 → 100`), umbral 9999/10000, descuento redondeado, suma de múltiples ítems.
- `tests/catalogClient.test.js`: HTTP local simulando 200, 404, 500, JSON inválido, `id` que no coincide, `price` no numérico y timeout (504).
- `tests/order.api.test.js`: API completa con MongoDB en memoria y catálogo mockeado — creación 201 + snapshot, descuento, precios del cliente ignorados, 400/403/404/409/422/502/504, sin orden parcial, idempotencia con ítems reordenados, concurrencia (un 201 + un 200, un solo documento), `GET /orders` con filtro/orden/paginación, 404 JSON, JSON inválido, `x-powered-by` ausente.

Evidencia de la corrida local: `Test Suites: 3 passed, 3 total — Tests: 50 passed, 50 total`.

### Evals contra la API corriendo

Con la API levantada y el seed cargado (DummyJSON real o mock):

```bash
npm run evals               # scripts/run-evals.js -> 15 evaluaciones end-to-end
```

Evalúa salud, seed, creación con y sin descuento, precios del cliente ignorados, idempotencia con ítems reordenados, conflicto 409, 403/404/422/400, paginación exacta (total esperado, página 2 sin solaparse, ítems no vacíos) y `limit=101 → 400`. Resultado local: **15/15**. Ver `EVALS.md`.

Verificación manual adicional contra DummyJSON real (con MongoDB en memoria): `POST /orders` con `productId: 1`, `quantity: 11` → 201, `unitPriceCents: 999`, `subtotalCents: 10989`, `discountCents: 1099`, `totalCents: 9890`; reintento → 200 mismo `id`; payload distinto → 409; `c2` → 403; `c999` → 404; producto `999999` → 422; `items: []` → 400; `GET /orders?limit=101` → 400.

## Estructura

```text
src/
  app.js, server.js
  config/env.js, config/database.js
  models/customer.js, models/order.js
  modules/orders/{order.network.js, order.controller.js, order.service.js, order.schema.js}
  modules/customers/customer.network.js
  services/catalogClient.js
  middlewares/{validate.js, notFound.js, errorHandler.js}
  utils/{money.js, fingerprint.js}
  errors.js
seed.js
queries.js
scripts/mock-catalog.js
tests/
AI_LOG.md
PLAN.md
.env.example
```

## Decisiones y limitaciones

- Sin frontend (la consigna aclaró que no era necesario).
- Sin autenticación/roles ni pagos reales (fuera de alcance).
- Moneda única USD tomada de DummyJSON; importes en centavos.
- `GET /orders` usa `skip/limit`; para volúmenes grandes convendría paginación por cursor.
- La idempotencia cubre exactamente `customerId` + `items` (`productId`, `quantity`); campos extra no forman parte del fingerprint.
- El seed hace upsert de `c1..c3` y `o1..o4` sin borrar otras órdenes.
- `AI_LOG.md` documenta herramientas, prompts reales y correcciones de IA.
