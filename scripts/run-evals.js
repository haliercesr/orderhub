const BASE = process.env.EVAL_BASE_URL || 'http://127.0.0.1:3000';

async function request(method, path, body) {
  const res = await fetch(BASE + path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  let json = null;
  try {
    json = await res.json();
  } catch (_) {
    json = null;
  }
  return { status: res.status, body: json };
}

const results = [];
function check(name, pass, detail = '') {
  results.push({ name, pass: Boolean(pass), detail });
  console.log(`${pass ? 'PASS' : 'FAIL'} | ${name}${detail ? ` | ${detail}` : ''}`);
}

async function main() {
  const runId = `EVAL-${Date.now()}`;

  const health = await request('GET', '/health');
  check('E01 health responde 200', health.status === 200 && health.body && health.body.status === 'ok', `status=${health.status}`);

  const customers = await request('GET', '/customers');
  const names = customers.body && Array.isArray(customers.body.data) ? customers.body.data : [];
  check(
    'E02 seed de clientes c1 activo, c2 inactivo, c3 activo',
    customers.status === 200 &&
      names.length === 3 &&
      names.some((c) => c.id === 'c1' && c.active === true) &&
      names.some((c) => c.id === 'c2' && c.active === false) &&
      names.some((c) => c.id === 'c3' && c.active === true),
    `status=${customers.status} clientes=${names.length}`
  );

  const baseline = await request('GET', '/orders?customerId=c1&page=1&limit=1');
  const baseTotal = baseline.status === 200 && typeof baseline.body.total === 'number' ? baseline.body.total : -1;

  const low = await request('POST', '/orders', {
    externalOrderId: `${runId}-LOW`,
    customerId: 'c1',
    items: [{ productId: 1, quantity: 1 }],
  });
  check(
    'E03 orden bajo umbral: 201 sin descuento y snapshot del catalogo',
    low.status === 201 &&
      low.body.subtotalCents === 999 &&
      low.body.discountCents === 0 &&
      low.body.totalCents === 999 &&
      low.body.status === 'CONFIRMED' &&
      Array.isArray(low.body.items) &&
      low.body.items[0].unitPriceCents === 999 &&
      typeof low.body.items[0].title === 'string' &&
      low.body.items[0].title.length > 0,
    `status=${low.status} subtotal=${low.body && low.body.subtotalCents} total=${low.body && low.body.totalCents}`
  );

  const high = await request('POST', '/orders', {
    externalOrderId: `${runId}-HIGH`,
    customerId: 'c3',
    items: [{ productId: 1, quantity: 11 }],
  });
  check(
    'E04 orden sobre umbral: 10% redondeado y total correcto',
    high.status === 201 &&
      high.body.subtotalCents === 10989 &&
      high.body.discountCents === 1099 &&
      high.body.totalCents === 9890,
    `status=${high.status} subtotal=${high.body && high.body.subtotalCents} descuento=${high.body && high.body.discountCents} total=${high.body && high.body.totalCents}`
  );

  const tampered = await request('POST', '/orders', {
    externalOrderId: `${runId}-PRICE`,
    customerId: 'c1',
    items: [{ productId: 1, quantity: 1, price: 0.01, unitPriceCents: 1 }],
    totalCents: 1,
  });
  check(
    'E05 ignora precios/totales enviados por el cliente',
    tampered.status === 201 && tampered.body.totalCents === 999 && tampered.body.items[0].unitPriceCents === 999,
    `status=${tampered.status} total=${tampered.body && tampered.body.totalCents}`
  );

  const idemPayload = {
    externalOrderId: `${runId}-IDEM`,
    customerId: 'c1',
    items: [
      { productId: 1, quantity: 1 },
      { productId: 2, quantity: 1 },
    ],
  };
  const first = await request('POST', '/orders', idemPayload);
  const retry = await request('POST', '/orders', {
    ...idemPayload,
    items: [...idemPayload.items].reverse(),
  });
  check(
    'E06 reintento mismo payload con items reordenados: 200 misma orden',
    first.status === 201 &&
      typeof first.body.id === 'string' &&
      first.body.id.length > 0 &&
      retry.status === 200 &&
      retry.body.id === first.body.id,
    `first=${first.status} retry=${retry.status}`
  );

  const conflict = await request('POST', '/orders', {
    ...idemPayload,
    items: [{ productId: 1, quantity: 2 }],
  });
  check(
    'E07 mismo externalOrderId con payload distinto: 409',
    conflict.status === 409 && conflict.body.error && conflict.body.error.code === 'IDEMPOTENCY_CONFLICT',
    `status=${conflict.status} code=${conflict.body && conflict.body.error && conflict.body.error.code}`
  );

  const inactive = await request('POST', '/orders', {
    externalOrderId: `${runId}-INACTIVE`,
    customerId: 'c2',
    items: [{ productId: 1, quantity: 1 }],
  });
  check('E08 cliente inactivo: 403', inactive.status === 403 && inactive.body.error.code === 'CUSTOMER_INACTIVE', `status=${inactive.status}`);

  const missingCustomer = await request('POST', '/orders', {
    externalOrderId: `${runId}-NOCUST`,
    customerId: 'c999',
    items: [{ productId: 1, quantity: 1 }],
  });
  check('E09 cliente inexistente: 404', missingCustomer.status === 404 && missingCustomer.body.error.code === 'CUSTOMER_NOT_FOUND', `status=${missingCustomer.status}`);

  const missingProduct = await request('POST', '/orders', {
    externalOrderId: `${runId}-NOPROD`,
    customerId: 'c1',
    items: [{ productId: 999999, quantity: 1 }],
  });
  check('E10 producto inexistente: 422', missingProduct.status === 422 && missingProduct.body.error.code === 'PRODUCT_NOT_FOUND', `status=${missingProduct.status}`);

  const emptyItems = await request('POST', '/orders', {
    externalOrderId: `${runId}-EMPTY`,
    customerId: 'c1',
    items: [],
  });
  check('E11 items vacio: 400', emptyItems.status === 400 && emptyItems.body.error.code === 'VALIDATION_ERROR', `status=${emptyItems.status}`);

  const duplicated = await request('POST', '/orders', {
    externalOrderId: `${runId}-DUP`,
    customerId: 'c1',
    items: [
      { productId: 1, quantity: 1 },
      { productId: 1, quantity: 1 },
    ],
  });
  check('E12 productId repetido: 400', duplicated.status === 400 && duplicated.body.error.code === 'VALIDATION_ERROR', `status=${duplicated.status}`);

  const list = await request('GET', '/orders?customerId=c1&page=1&limit=2');
  const expectedTotal = baseTotal >= 0 ? baseTotal + 3 : -1;
  const page1Ids = list.body && Array.isArray(list.body.data) ? list.body.data.map((o) => o.id) : [];
  check(
    'E13 GET /orders filtra, pagina, ordena y devuelve total exacto',
    list.status === 200 &&
      Array.isArray(list.body.data) &&
      list.body.data.length === 2 &&
      list.body.total === expectedTotal &&
      list.body.page === 1 &&
      list.body.limit === 2 &&
      new Set(page1Ids).size === 2 &&
      list.body.data.every((o) => o.customerId === 'c1' && Array.isArray(o.items) && o.items.length > 0) &&
      list.body.data[0].createdAt >= list.body.data[1].createdAt,
    `status=${list.status} total=${list.body && list.body.total} esperado=${expectedTotal} data=${list.body && list.body.data && list.body.data.length}`
  );

  const badLimit = await request('GET', '/orders?limit=101');
  check('E14 GET /orders limit=101: 400', badLimit.status === 400 && badLimit.body.error.code === 'VALIDATION_ERROR', `status=${badLimit.status}`);

  const page2 = await request('GET', '/orders?customerId=c1&page=2&limit=2');
  const page2Ids = page2.body && Array.isArray(page2.body.data) ? page2.body.data.map((o) => o.id) : [];
  check(
    'E15 GET /orders pagina 2: sin solaparse con pagina 1 y mismo total',
    page2.status === 200 &&
      page2.body.total === expectedTotal &&
      page2.body.data.length === 2 &&
      page2Ids.every((id) => !page1Ids.includes(id)),
    `status=${page2.status} total=${page2.body && page2.body.total} data=${page2.body && page2.body.data && page2.body.data.length}`
  );

  const passed = results.filter((r) => r.pass).length;
  console.log(`EVALS SUMMARY: ${passed}/${results.length} passed`);
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('EVALS ERROR:', err.message);
  process.exit(1);
});
