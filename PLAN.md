# PLAN — OrderHub

Estado: fase 7 ? entrega (implementado, tests 50/50, QA local verde)
Repo: https://github.com/haliercesr/orderhub
Consigna: prueba técnica OrderHub (MERN; backend + MongoDB + integración API). Aclaración: no se requiere frontend.

## Contexto y alcance
OrderHub debe registrar órdenes de clientes activos consultando precios en un catálogo externo (DummyJSON) y guardarlos como snapshot, además de listar órdenes paginadas y resolver B1–B5 en `queries.js`. Sin pagos reales. Se entrega API Express + MongoDB/Mongoose, seed, `queries.js`, tests, README, `.env.example` y mock de catálogo. Sin frontend (no requerido).

## Requisitos
### Funcionales
- [x] RF1 — `POST /orders`: valida body, cliente existente/activo, `items` no vacío, `productId`/`quantity` enteros positivos, sin `productId` repetidos.
- [x] RF2 — Consulta precios en `GET {CATALOG_BASE_URL}/products/{id}` (default `https://dummyjson.com`), usa `id`, `title`, `price`; ignora precios enviados por el cliente.
- [x] RF3 — Convierte `price` a centavos (redondeo al entero más cercano); `subtotalCents` por ítem; si el subtotal de la orden >= 10000 aplica 10% redondeado al centavo; `totalCents = subtotal - descuento`.
- [x] RF4 — Persiste la orden con `status: "CONFIRMED"`, fecha, snapshot de ítems (`productId`, `title`, `unitPriceCents`, `quantity`, `subtotalCents`), `subtotalCents`, `discountCents`, `totalCents`.
- [x] RF5 — Idempotencia por `externalOrderId`: mismo payload (ignorando orden de ítems) → 200 con la orden previa; payload distinto → 409.
- [x] RF6 — `GET /orders?customerId=&page=&limit=`: filtra por cliente, ordena por fecha descendente, pagina y devuelve datos + total de coincidencias; `page`/`limit` enteros positivos, `limit` máximo 100.
- [x] RF7 — `queries.js` con B1–B5 ejecutables en mongosh sobre `customers`/`orders` de ejemplo.
- [x] RF8 — Seed de clientes (`c1` Ana activa, `c2` Luis inactivo, `c3` Sol activa) y órdenes de ejemplo `o1..o4`.

### No funcionales
- [x] RNF1 — Express + MongoDB (Mongoose) + Node.js; Zod para validación; sin frontend.
- [x] RNF2 — Códigos y errores consistentes: 400, 403, 404, 409, 422, 502, 504; JSON `{ error: { code, message, details? } }`, sin stack traces.
- [x] RNF3 — Resiliencia externa: timeout configurable (`CATALOG_TIMEOUT_MS`), sin fallback a precios locales/caché; la orden se guarda solo si todas las consultas son válidas.
- [x] RNF4 — Concurrencia/idempotencia: índice único en `externalOrderId`; captura `E11000` y resolución determinística.
- [x] RNF5 — Tests automatizados (Jest + Supertest + MongoDB en memoria) y README reproducible + `.env.example` sin secretos.
- [x] RNF6 — Seguridad básica: `x-powered-by` deshabilitado, `helmet`, CORS configurable, límite de body JSON, sin filtrar detalles internos.

## Dudas
- ¿La moneda siempre es la de DummyJSON (USD) y los importes se expresan en centavos? Supuesto: sí, no hay conversión.
- ¿El descuento del 10% se calcula sobre el subtotal de toda la orden y se redondea al centavo? Supuesto: sí (umbral `subtotal >= 10000` centavos).
- ¿`externalOrderId` es provisto por el cliente y único global? Supuesto: sí; clave de idempotencia.
- ¿`GET /orders` sin `customerId` devuelve todas las órdenes? Supuesto: sí, con paginación.
- ¿`page`/`limit` inválidos o `limit > 100` → 400? Supuesto: sí (sin clamp silencioso).
- ¿Un reintento con `externalOrderId` existente se resuelve antes de consultar cliente/catálogo? Supuesto: sí, tras validar la forma del payload; así el reintento no depende del catálogo.
- ¿Autenticación/roles? Fuera de alcance (no pedido).

## Supuestos
- S1 — Precios en centavos enteros: `unitPriceCents = redondeo decimal exacto (media hacia arriba) a partir de la representaci?n decimal del precio`.
- S2 — Descuento 10% solo si subtotal >= 10000: `discountCents = Math.round(subtotal * 0.10)`; `totalCents = subtotal - discountCents`.
- S3 — Snapshot inmutable embebido en la orden; no se recalcula.
- S4 — Orden = un documento; inserción atómica; índice único `externalOrderId`.
- S5 — Idempotencia: fingerprint SHA-256 de `{ customerId, items ordenados por productId }` (ignora orden de ítems y campos extra).
- S6 — Catálogo sin fallback: 404 → 422; timeout → 504; 5xx/red/respuesta inválida → 502.
- S7 — Seed y `queries.js` comparten `customers` c1..c3 y `orders` o1..o4 del ejemplo B.
- S8 — Sin frontend por aclaración del evaluador.

## Tareas ordenadas
1. Repo, `package.json`, Express base, config env, healthcheck, middlewares (`helmet`, `cors`, límite JSON, 404 JSON, errorHandler). Depende de: —. Entregable: app base. Listo: `GET /health` → 200; ruta inexistente → 404 JSON.
2. `queries.js` B1–B5 + `seed.js` (clientes c1..c3, órdenes o1..o4, índices). Depende de: —. Entregable: script y resultados esperados. Listo: verificación sobre MongoDB devuelve los resultados esperados.
3. Modelos Mongoose `Customer`/`Order` + validación Zod (`order.schema.js`) + fingerprint. Depende de: 1. Entregable: schemas e índices. Listo: tests unitarios de validación/fingerprint.
4. `catalogClient` con timeout (`AbortController`), validación de respuesta y errores tipificados; mock catalog. Depende de: 1. Entregable: cliente + script `mock:catalog`. Listo: tests de 404/timeout/500/respuesta inválida/OK.
5. `orderService` + `orderController` + `orderNetwork`: `POST /orders` (validación, idempotencia, cliente activo, snapshot, descuento, persistencia, E11000) y `GET /orders` (filtro, orden, paginación). Depende de: 2, 3, 4. Entregable: endpoints. Listo: tests de integración con MongoDB en memoria.
6. Tests completos (descuento, duplicado/idempotencia, concurrencia, fallo externo, validaciones, GET paginado) + README/`.env.example`/`AI_LOG.md`. Depende de: 5. Entregable: suite verde y docs.
7. Revisión adversarial, seguridad y QA final; commits y push. Depende de: 6. Entregable: informe y checklist.

## Criterios de aceptación
- [x] CA1 — POST válido (cliente activo, ítems válidos, catálogo OK) → 201 con orden `CONFIRMED`, snapshot de ítems, `subtotalCents`, `discountCents`, `totalCents` y `createdAt`; en DB queda 1 documento.
- [x] CA2 — Descuento: subtotal >= 10000 → 10% redondeado; subtotal < 10000 → 0; total = subtotal - descuento (tests de frontera 9999/10000).
- [x] CA3 — Cliente inexistente → 404; inactivo → 403; sin crear orden.
- [x] CA4 — Validaciones → 400: `externalOrderId` vacío, `items` vacío, `productId`/`quantity` no entero positivo, `productId` repetido, `page`/`limit` inválidos o `limit > 100`.
- [x] CA5 — Precios del cliente ignorados: enviar `price`/`totalCents` en ítems no altera el cálculo; el snapshot usa el precio del catálogo.
- [x] CA6 — Producto inexistente en catálogo (404) → 422; fallo 500/red/respuesta inválida → 502; timeout → 504; sin orden persistida.
- [x] CA7 — Idempotencia: mismo `externalOrderId` + mismo payload (ítems en otro orden) → 200, misma orden, sin duplicar; payload distinto → 409.
- [x] CA8 — Concurrencia: dos POST idénticos simultáneos → una 201 y una 200; `countDocuments` = 1.
- [x] CA9 — `GET /orders`: filtra por `customerId`, ordena `createdAt` descendente, pagina con `page`/`limit`, devuelve `data` + `total` de coincidencias; `limit` máximo 100.
- [x] CA10 — `queries.js` ejecutado sobre el seed devuelve: B1 Ana/Sol; B2 o3,o1; B3 c1=12000 (1), c2=5000 (1); B4 Ana=1, Luis=1, Sol=0; B5 índices creados.
- [x] CA11 — Suite `npm test` verde y README permite levantar API, seed, mock y tests desde cero.

## Diseño técnico (resumen para A2)

### Modelo de datos (MongoDB)
- `customers`: `{ _id: String ("c1"...), name: String, active: Boolean, createdAt, updatedAt }`. Índice `{ active: 1, name: 1 }`.
- `orders`: `{ _id: ObjectId, externalOrderId: String (único), customerId: String, status: "CONFIRMED", items: [{ productId, title, unitPriceCents, quantity, subtotalCents }], currency: "USD", subtotalCents, discountCents, totalCents, requestFingerprint, createdAt, updatedAt }`.
  Índices: `{ externalOrderId: 1 }` unique; `{ status: 1, createdAt: -1 }`; `{ customerId: 1, createdAt: -1 }`.
  El snapshot de ítems queda embebido e inmutable; la orden se crea como documento único.

### Módulos
- `src/app.js`, `src/server.js`, `src/config/env.js`, `src/config/database.js`
- `src/models/customer.js`, `src/models/order.js`
- `src/modules/orders/order.schema.js` (Zod), `order.service.js`, `order.controller.js`, `order.network.js`
- `src/modules/customers/customer.network.js` (`GET /customers`, demo/QA)
- `src/services/catalogClient.js`
- `src/middlewares/validate.js`, `notFound.js`, `errorHandler.js`
- `src/errors.js`, `src/utils/money.js`, `src/utils/fingerprint.js`
- `seed.js`, `queries.js`, `scripts/mock-catalog.js`, `tests/`

### Flujo de la orden
`POST /orders` → validar con Zod (400) → buscar orden por `externalOrderId`: si existe comparar fingerprint (200/409) → buscar cliente (404/403) → consultar catálogo en paralelo con timeout → validar respuesta (422/504/502) → calcular centavos/subtotal/descuento/total y snapshot → `Order.create` (`E11000`: releer y comparar fingerprint → 200/409) → 201.

`GET /orders` → validar query (400) → filtro `customerId` → sort `createdAt` desc, `_id` desc → skip/limit → `countDocuments` → `{ data, total, page, limit, totalPages }`.

### Decisiones de integración externa
- `CATALOG_BASE_URL` default `https://dummyjson.com`; timeout `CATALOG_TIMEOUT_MS` default 3000 ms con `AbortController`.
- 404 → 422; timeout → 504; 5xx/red/JSON inválido/forma inválida → 502. Sin fallback a precios locales.
- Mock: `scripts/mock-catalog.js` (`GET /products/:id`) → `CATALOG_BASE_URL=http://localhost:3100`.

### Riesgos y mitigaciones
- Catálogo caído/lento → timeout + error controlado sin persistir.
- Precio manipulado → el request solo lleva `productId` + `quantity`; Zod descarta extras; el precio siempre sale del catálogo.
- Cambio de precio posterior → snapshot inmutable.
- Duplicados/concurrencia → índice único + captura `E11000` + fingerprint canónico.
- Redondeo → enteros en centavos; redondeo decimal exacto al convertir; tests de frontera.
- Validación/inyección → Zod estricto, sin pasar `query`/`body` directo a Mongoose; `customerId` string controlado.
- Errores → handler central, 404 JSON, `x-powered-by` off, sin stack traces.
- Escala de `GET /orders` → índices `customerId/createdAt`; `skip/limit` suficiente para el alcance; cursor para volúmenes mayores como mejora.

## Checklist de QA local
- [x] [IA] `GET /health` → 200; `GET /ruta-inexistente` → 404 JSON sin detalles internos.
- [x] [IA] `POST /orders` cliente activo + producto real/mock → 201; doc en MongoDB con snapshot, `status: CONFIRMED`, total correcto.
- [x] [IA] `POST /orders` subtotal >= 10000 → descuento 10% redondeado y total; subtotal < 10000 → descuento 0.
- [x] [IA] `POST /orders` cliente inactivo → 403; inexistente → 404; sin documento nuevo.
- [x] [IA] `POST /orders` producto inexistente (mock 404) → 422; fallo 500 → 502; timeout → 504; sin documento nuevo.
- [x] [IA] Reintento mismo payload con ítems reordenados → 200 misma orden; payload distinto → 409; duplicados concurrentes → 1 documento.
- [x] [IA] `GET /orders?customerId=c1&page=1&limit=10` → datos paginados, orden descendente y total; `limit=101` → 400.
- [x] [IA] `queries.js` sobre seed → B1 Ana/Sol; B2 o3,o1; B3 c1=12000, c2=5000; B4 Ana=1, Luis=1, Sol=0; B5 índices.
- [x] [manual] Revisar README y `.env.example`; confirmar que no hay secretos ni `.env` trackeado.

## Fuentes
- Tu máquina: enunciado de la prueba (A–E) y repo `orderhub/` vacío al planificar.
- Otros: documentación DummyJSON (https://dummyjson.com/docs/products) y hallazgos de B/C.


## Evals y patrones agenticos

- **Planning:** `PLAN.md` como fuente de verdad antes de codear (primer commit solo con el plan).
- **Reflection:** revisi?n adversarial + mutation testing (4/4 mutantes detectados) + 3 rondas de auditor?a con otro modelo; los hallazgos se curaron y corrigieron.
- **Tool calling:** uso de terminal, tests, seed, MongoDB y API local con evidencia real.
- **Multi-agente:** agentes read-only separados por rol (investigador, revisor, seguridad, verificador, patrones) y comandos del kit.
- **Evals:** `npm test` 50/50 verdes; `npm run evals` 15/15 contra la API viva (detalle en `EVALS.md`); 4/4 mutantes detectados.

## Auditor?a externa con otro modelo (3 rondas)

Se audit? el c?digo con un modelo distinto al asistente principal dentro de OpenCode (`opencode-go/glm-5.4`), en 3 rondas read-only:
- Ronda 1 (funcional): revisi?n read-only de validaciones, c?digos HTTP, c?lculos/redondeo/descuento, snapshot, idempotencia, GET /orders, seed y queries B1?B5.
- Ronda 2 (adversarial): bordes de redondeo decimal, concurrencia/E11000, orden de ?tems, fallas del cat?logo, mass assignment, inyecci?n NoSQL y posibles falsos verdes en tests/evals.
- Ronda 3 (cierre): coherencia documentaci?n-c?digo-pruebas y observaciones no bloqueantes.
Hallazgos del ciclo corregidos antes del cierre: redondeo decimal exacto con BigInt (10.075?1008, 10.074999999?1007, 1.004999999?100), seed con ?rdenes completas y fingerprint real v?a buildOrderFingerprint + upsert $setOnInsert, y evals E13/E15 con total exacto y verificaci?n de p?gina 2. Evidencia final: 50/50 tests, 15/15 evals, 4/4 mutantes detectados.

