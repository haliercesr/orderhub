# Evals — OrderHub

Evaluaciones ejecutadas sobre la solución para medir comportamiento real contra la consigna (no solo cobertura de tests).

## 1. Evals end-to-end contra la API viva (`scripts/run-evals.js`)

Corridas contra `http://127.0.0.1:3000` con MongoDB local y DummyJSON real. Resultado: **15/15**.

| ID | Caso | Resultado |
| --- | --- | --- |
| E01 | `GET /health` responde 200 | PASS |
| E02 | Seed de clientes c1 activo, c2 inactivo, c3 activo | PASS |
| E03 | Orden bajo umbral (999 centavos): 201, sin descuento, snapshot del catálogo | PASS |
| E04 | Orden sobre umbral (subtotal 10989): descuento 1099, total 9890 | PASS |
| E05 | Precios/totales enviados por el cliente ignorados | PASS |
| E06 | Reintento mismo payload con ítems reordenados: 200, misma orden, id válido | PASS |
| E07 | Mismo `externalOrderId` con payload distinto: 409 `IDEMPOTENCY_CONFLICT` | PASS |
| E08 | Cliente inactivo: 403 `CUSTOMER_INACTIVE` | PASS |
| E09 | Cliente inexistente: 404 `CUSTOMER_NOT_FOUND` | PASS |
| E10 | Producto inexistente: 422 `PRODUCT_NOT_FOUND` | PASS |
| E11 | `items` vacío: 400 `VALIDATION_ERROR` | PASS |
| E12 | `productId` repetido: 400 `VALIDATION_ERROR` | PASS |
| E13 | `GET /orders` filtra por cliente, ordena descendente, data exacta (2), total exacto (baseline + 3), ítems no vacíos | PASS |
| E14 | `GET /orders?limit=101`: 400 | PASS |
| E15 | Página 2 sin solaparse con página 1 y mismo total | PASS |

Evidencia de la última corrida: `EVALS SUMMARY: 15/15 passed` (total filtrado c1: 16 = baseline 13 + 3 órdenes nuevas; página 1 y página 2 con 2 ítems distintos cada una).

## 2. Suite automatizada

`npm test`: 3 suites, 50 tests verdes (`money.test.js` 6, `catalogClient.test.js` 7, `order.api.test.js` 37). Ver README.

## 3. Mutation testing (evals de la suite)

Sobre una copia temporal del repo se introdujeron 4 mutantes; la suite los detectó a todos (4/4 KILLED):

| Mutante | Resultado |
| --- | --- |
| Umbral `>=` cambiado por `>` en `money.js` | KILLED (1 test falla) |
| `Math.round` cambiado por `Math.floor` en `priceToCents` | KILLED (1 test falla) |
| Quitar chequeo de cliente activo en `order.service.js` | KILLED (1 test falla) |
| Quitar captura de `E11000` en `order.service.js` | KILLED (1 test falla) |

## 4. Auditoría con otro modelo (3 rondas)

Ver `PLAN.md` § Auditoría externa y `AI_LOG.md` § Auditoría con otro modelo. Se corrieron 3 rondas con un modelo distinto al asistente principal dentro de OpenCode (`opencode-go/glm-5.4`), con foco funcional, adversarial y de cierre; los hallazgos se curaron y se corrigieron antes del cierre.
