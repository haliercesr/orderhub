# AI_LOG — uso de IA en la prueba OrderHub

## Herramientas usadas

- **OpenCode + DeepSeek V4.1 Flash** como asistente principal: análisis de la consigna, redacción de `PLAN.md`, código MERN (Express/Mongoose/Zod), tests y documentación.
- **Subagentes read-only** definidos en `.opencode/agents/`: `investigador` (propuesta de plan), `revisor` (intenta romper el diff), `seguridad` (OWASP), `verificador` (entregables/QA), `patrones` (diseño).
- **Comandos**: `/investigar`, `/revisar`, `/seguridad`, `/qa`, `/estado`. **Skill**: `qa-orderhub`.
- **Verificación**: Node 24, Jest + Supertest + `mongodb-memory-server`, `mongosh`/driver de MongoDB, DummyJSON real y mock local.
- **Git/GitHub**: commits chicos; primer commit solo con `PLAN.md`.

No se pegaron credenciales, tokens ni `.env` en prompts.

## Contexto dado a la IA

- `AGENTS.md` y `.opencode/kit/ORQUESTADOR.md`: ciclo de trabajo (investigar → aprobar plan → tests/código → revisión → seguridad → QA).
- `.opencode/kit/PRUEBA.md`: enunciado literal A/B/C/D/E.
- `.opencode/kit/PLANTILLA-PLAN.md` + estado real de `orderhub/` (`git status`, `git log`, archivos).

## Prompts reales

1. Agente `investigador`:
   > Leé `.opencode/kit/PRUEBA.md`, `.opencode/kit/PLANTILLA-PLAN.md` y el estado actual de `orderhub/`. Devolvé la propuesta completa de `PLAN.md` según el formato de tu prompt. Si faltan reglas de las secciones B o C, pará y decí exactamente qué falta.

2. Agente `revisor`:
   > Revisá el diff actual de `orderhub/` contra la rama base (`main`) o, si todavía no existe, contra el commit inicial de `PLAN.md`, incluyendo cambios sin commitear. Contrastá con `.opencode/kit/PRUEBA.md` y los criterios de `orderhub/PLAN.md`. Devolvé hallazgos con evidencia ejecutada y veredicto MERGEABLE / NECESITA CAMBIOS.

## Decisiones de verificación/corrección

### 1. Idempotencia y concurrencia

- **Idea inicial:** buscar por `externalOrderId` e insertar si no existía; comparar el payload tal cual (incluido el orden de `items`).
- **Cambio:** fingerprint SHA-256 de `{ customerId, items }` con ítems ordenados por `productId` (solo `productId` + `quantity`). La inserción usa índice único `{ externalOrderId: 1 }`; si dos requests compiten, una gana y la otra captura `E11000`, relee la ganadora y responde 200 (mismo fingerprint) o 409 (distinto).
- **Por qué:** un read-then-write tiene condición de carrera; el índice único da atomicidad sin transacciones multi-documento. El orden de ítems no debe cambiar la identidad del pedido.
- **Evidencia:** `tests/order.api.test.js` — "reintento con mismo payload (items en otro orden) -> 200, sin duplicar" y "dos POST concurrentes idénticos -> una 201 y una 200, un solo documento" (pasan en `npm test`).

### 2. Catálogo externo sin fallback

- **Idea inicial:** reutilizar un patrón de servicios de precios con fallback a último precio en base/caché cuando el proveedor falla.
- **Cambio:** sin fallback local. 404 del catálogo → 422; timeout → 504; 5xx/red/JSON inválido/forma inválida → 502. La orden se persiste solo después de validar todas las consultas.
- **Por qué:** la consigna exige que los precios procedan del servidor externo; un fallback guardaría precios viejos/inventados.
- **Evidencia:** `tests/catalogClient.test.js` (HTTP local: 200, 404→422, 500→502, JSON inválido→502, `id` no coincide→502, `price` no numérico→502, timeout→504) y `tests/order.api.test.js` (fallos de catálogo y caso de dos ítems donde uno falla → `Order.countDocuments()` = 0).

### 3. Redondeo y descuento en centavos

- **Idea inicial:** calcular con floats y `toFixed(2)`.
- **Cambio:** enteros en centavos; `unitPriceCents = redondeo decimal exacto (media hacia arriba) con BigInt a partir de la representaci?n decimal del precio`; `subtotalCents` por ítem y subtotal de la orden; descuento solo si `subtotal >= 10000` → `Math.round(subtotal / 10)`; `totalCents = subtotal - discountCents`.
- **Por qué:** evitar errores de punto flotante y tener una única fuente de verdad monetaria; el 10% de `X` centavos es `X / 10`, y `Math.round` redondea al centavo.
- **Evidencia:** `tests/money.test.js` (19.99→1999, 1.005→101, 9999→descuento 0, 10000→descuento 1000, 10005→descuento 1001, multi-ítem) y `tests/order.api.test.js` (frontera 9999/10000 y multi-ítem 11999→descuento 1200→total 10799).

### 4. B4 con clientes sin órdenes

- **Idea inicial:** `$lookup` + `$size` sobre el array resultante (si no había match, el conteo quedaba ausente o se perdía el cliente).
- **Cambio:** `$lookup` con pipeline (`$match` + `$count`) y proyección con `$ifNull`/`$arrayElemAt` para devolver 0 sin excluir clientes.
- **Evidencia:** verificación con MongoDB en memoria sobre el seed: `Ana: 1, Luis: 1, Sol: 0`; B1 `Ana, Sol`; B2 `o3, o1`; B3 `c1: 12000/1, c2: 5000/1`.

## Cómo se intentaron detectar errores

- **Revisión adversarial (`revisor`):** suite completa, casos borde (cliente inactivo/inexistente, `productId` repetido, cantidades 0/negativas/decimales/string, `page`/`limit` inválidos, `limit > 100`, catálogo caído/timeout/respuesta inválida), mutation testing en copia temporal (por ejemplo `>=` por `>`, quitar redondeo, romper captura de `E11000`): los mutantes que sobreviven se convierten en tests.
- **Seguridad (`seguridad`):** revisión OWASP del diff (inyección NoSQL, mass assignment de precios, validación, errores sin stack traces, secretos, `x-powered-by` off, 404 JSON sin reflejar la ruta).
- **Verificación (`verificador` + `qa-orderhub`):** `npm test` (3 suites, 50 tests verdes), smoke test con DummyJSON real y MongoDB en memoria (201/200/409/403/404/422/400; totales y snapshot), verificación de `queries.js`/seed, y `git show` del primer commit confirmando que solo contiene `PLAN.md`.

## Resultado

- `npm test`: **3 suites, 50 tests, todos verdes**.
- Smoke test real: `productId 1, quantity 11` → `subtotalCents 10989`, `discountCents 1099`, `totalCents 9890`, snapshot con `unitPriceCents 999`.
- Sin hallazgos bloqueantes pendientes al cierre.


## Evals y patrones agenticos aplicados

- **Planning:** primero se acord? el plan en `PLAN.md` (requisitos, dudas, supuestos, tareas y criterios de aceptaci?n) y reci?n con el plan aprobado se pas? a tests + c?digo; el primer commit contiene solo `PLAN.md`.
- **Tool calling:** el asistente oper? con herramientas (lectura/escritura de archivos, terminal para `npm test`, `npm run seed`, `mongosh`/driver de MongoDB y `curl`/fetch contra la API local) y verific? cada paso con salida real.
- **Reflection:** el c?digo se pas? por revisi?n adversarial propia (casos borde, mutantes) y por **3 rondas de auditor?a con otro modelo** (foco funcional, adversarial y de cierre), corrigiendo los hallazgos antes de cerrar. Adem?s se corrieron 4 mutantes para medir si los tests detectan errores inyectados (4/4 detectados).
- **Multi-agente:** el flujo us? agentes separados por rol (investigador read-only, revisor adversarial, seguridad OWASP, verificador, patrones) y comandos (/investigar, /revisar, /seguridad, /qa, /estado) con contexto acotado por tarea.

### Evals ejecutadas

- Suite automatizada: 3 suites, **50/50 tests** verdes.
- Evals end-to-end contra la API viva (DummyJSON real + MongoDB local, `npm run evals`): **15/15** (salud, seed, orden con y sin descuento, precios del cliente ignorados, idempotencia con ?tems reordenados, 409, 403, 404, 422, 400, paginaci?n exacta y p?gina 2 sin solape, limit=101 ? 400). Detalle en `EVALS.md`.
- Mutation testing: **4/4 mutantes detectados** (umbral >= por >, Math.round por Math.floor, quitar chequeo de cliente activo, quitar captura de E11000).
- Auditor?a con otro modelo (`opencode-go/glm-5.4`): 3 rondas read-only (funcional, adversarial y cierre) documentadas en `PLAN.md`; en el ciclo se corrigieron redondeo decimal exacto con BigInt, seed con fingerprint real y upsert seguro, y evals m?s estrictas (total exacto y p?gina 2).
