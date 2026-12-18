jest.mock('../src/services/catalogClient', () => ({ fetchProduct: jest.fn() }));

const { MongoMemoryServer } = require('mongodb-memory-server');
const request = require('supertest');
const app = require('../src/app');
const { connectDatabase, disconnectDatabase } = require('../src/config/database');
const Customer = require('../src/models/customer');
const Order = require('../src/models/order');
const catalogClient = require('../src/services/catalogClient');
const { AppError } = require('../src/errors');

let mongo;

const PRODUCTS = {
  1: { id: 1, title: 'Essence Mascara Lash Princess', price: 9.99 },
  2: { id: 2, title: 'Eyeshadow Palette with Mirror', price: 19.99 },
  3: { id: 3, title: 'Fifty Dollar Item', price: 50 },
  4: { id: 4, title: 'Almost Threshold', price: 99.99 },
};

function mockCatalogFrom(PRODUCT_MAP) {
  catalogClient.fetchProduct.mockImplementation(async (id) => {
    const product = PRODUCT_MAP[id];
    if (!product) {
      throw new AppError(422, 'PRODUCT_NOT_FOUND', `Product ${id} does not exist`, { productId: id });
    }
    return product;
  });
}

function payload(overrides = {}) {
  return {
    externalOrderId: 'ORD-001',
    customerId: 'c1',
    items: [{ productId: 1, quantity: 2 }],
    ...overrides,
  };
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await connectDatabase(mongo.getUri());
  await Customer.create([
    { _id: 'c1', name: 'Ana', active: true },
    { _id: 'c2', name: 'Luis', active: false },
    { _id: 'c3', name: 'Sol', active: true },
  ]);
});

afterAll(async () => {
  await disconnectDatabase();
  if (mongo) await mongo.stop();
});

beforeEach(async () => {
  await Order.deleteMany({});
  catalogClient.fetchProduct.mockReset();
  mockCatalogFrom(PRODUCTS);
});

describe('salud, 404 y errores base', () => {
  test('GET /health responde 200 y una ruta inexistente responde 404 JSON sin filtrar detalles', async () => {
    const health = await request(app).get('/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    const missing = await request(app).get('/ruta-que-no-existe?x=<script>');
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
    expect(missing.text).not.toContain('ruta-que-no-existe');
    expect(missing.text).not.toContain('script');
    expect(missing.headers['x-powered-by']).toBeUndefined();
  });

  test('JSON invalido en el body responde 400 INVALID_JSON', async () => {
    const res = await request(app)
      .post('/orders')
      .set('Content-Type', 'application/json')
      .send('{"externalOrderId": "ORD-1",');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_JSON', message: 'Request body must be valid JSON' } });
  });
});

describe('POST /orders — creacion, snapshot y descuento', () => {
  test('crea la orden con snapshot del catalogo, subtotal, descuento 0 y totalCents', async () => {
    const res = await request(app).post('/orders').send(payload());
    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      externalOrderId: 'ORD-001',
      customerId: 'c1',
      status: 'CONFIRMED',
      currency: 'USD',
      subtotalCents: 1998,
      discountCents: 0,
      totalCents: 1998,
    });
    expect(res.body.id).toBeTruthy();
    expect(res.body.createdAt).toBeTruthy();
    expect(res.body.items).toEqual([
      {
        productId: 1,
        title: 'Essence Mascara Lash Princess',
        unitPriceCents: 999,
        quantity: 2,
        subtotalCents: 1998,
      },
    ]);
    expect(res.body.requestFingerprint).toBeUndefined();

    const stored = await Order.findOne({ externalOrderId: 'ORD-001' }).lean();
    expect(stored.status).toBe('CONFIRMED');
    expect(stored.totalCents).toBe(1998);
    expect(stored.items[0].unitPriceCents).toBe(999);
    await expect(Order.countDocuments()).resolves.toBe(1);
  });

  test('aplica 10% cuando el subtotal es exactamente 10000 centavos', async () => {
    const res = await request(app)
      .post('/orders')
      .send(payload({ externalOrderId: 'ORD-DISC-FULL', items: [{ productId: 3, quantity: 2 }] }));
    expect(res.status).toBe(201);
    expect(res.body.subtotalCents).toBe(10000);
    expect(res.body.discountCents).toBe(1000);
    expect(res.body.totalCents).toBe(9000);
  });

  test('no aplica descuento cuando el subtotal es 9999 centavos', async () => {
    const res = await request(app)
      .post('/orders')
      .send(payload({ externalOrderId: 'ORD-DISC-NONE', items: [{ productId: 4, quantity: 1 }] }));
    expect(res.status).toBe(201);
    expect(res.body.subtotalCents).toBe(9999);
    expect(res.body.discountCents).toBe(0);
    expect(res.body.totalCents).toBe(9999);
  });

  test('descuento con varios items: redondea y guarda snapshot completo', async () => {
    const res = await request(app)
      .post('/orders')
      .send(
        payload({
          externalOrderId: 'ORD-DISC-MULTI',
          items: [
            { productId: 2, quantity: 1 },
            { productId: 3, quantity: 2 },
          ],
        })
      );
    expect(res.status).toBe(201);
    expect(res.body.subtotalCents).toBe(11999);
    expect(res.body.discountCents).toBe(1200);
    expect(res.body.totalCents).toBe(10799);
    expect(res.body.items).toHaveLength(2);
    expect(res.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ productId: 2, unitPriceCents: 1999, quantity: 1, subtotalCents: 1999 }),
        expect.objectContaining({ productId: 3, unitPriceCents: 5000, quantity: 2, subtotalCents: 10000 }),
      ])
    );
  });

  test('ignora precios y totales enviados por el cliente', async () => {
    const res = await request(app)
      .post('/orders')
      .send(
        payload({
          externalOrderId: 'ORD-CLIENT-PRICE',
          items: [{ productId: 1, quantity: 1, price: 0.01, unitPriceCents: 1, totalCents: 1 }],
          totalCents: 1,
        })
      );
    expect(res.status).toBe(201);
    expect(res.body.subtotalCents).toBe(999);
    expect(res.body.totalCents).toBe(999);
    expect(res.body.discountCents).toBe(0);
    expect(res.body.items[0].unitPriceCents).toBe(999);
    expect(res.body.totalCents).toBe(999);

    const stored = await Order.findOne({ externalOrderId: 'ORD-CLIENT-PRICE' }).lean();
    expect(stored.totalCents).toBe(999);
    expect(stored.items[0].unitPriceCents).toBe(999);
  });
});

describe('POST /orders — cliente y validaciones', () => {
  test('cliente inexistente -> 404 CUSTOMER_NOT_FOUND sin crear orden', async () => {
    const res = await request(app).post('/orders').send(payload({ customerId: 'c999' }));
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('CUSTOMER_NOT_FOUND');
    await expect(Order.countDocuments()).resolves.toBe(0);
    expect(catalogClient.fetchProduct).not.toHaveBeenCalled();
  });

  test('cliente inactivo -> 403 CUSTOMER_INACTIVE sin crear orden', async () => {
    const res = await request(app).post('/orders').send(payload({ customerId: 'c2' }));
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CUSTOMER_INACTIVE');
    await expect(Order.countDocuments()).resolves.toBe(0);
    expect(catalogClient.fetchProduct).not.toHaveBeenCalled();
  });

  test.each([
    ['externalOrderId vacio', payload({ externalOrderId: '   ' })],
    ['items vacio', payload({ items: [] })],
    ['quantity 0', payload({ items: [{ productId: 1, quantity: 0 }] })],
    ['quantity negativa', payload({ items: [{ productId: 1, quantity: -2 }] })],
    ['quantity decimal', payload({ items: [{ productId: 1, quantity: 1.5 }] })],
    ['quantity string', payload({ items: [{ productId: 1, quantity: '2' }] })],
    ['productId 0', payload({ items: [{ productId: 0, quantity: 1 }] })],
    ['productId repetido', payload({ items: [{ productId: 1, quantity: 1 }, { productId: 1, quantity: 2 }] })],
    ['sin customerId', { externalOrderId: 'ORD-X', items: [{ productId: 1, quantity: 1 }] }],
  ])('datos invalidos (%s) -> 400 VALIDATION_ERROR', async (_name, body) => {
    const res = await request(app).post('/orders').send(body);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    await expect(Order.countDocuments()).resolves.toBe(0);
    expect(catalogClient.fetchProduct).not.toHaveBeenCalled();
  });
});

describe('POST /orders — fallos del catalogo externo (sin orden parcial)', () => {
  test('producto inexistente (404 del catalogo) -> 422 y no persiste', async () => {
    catalogClient.fetchProduct.mockRejectedValueOnce(
      new AppError(422, 'PRODUCT_NOT_FOUND', 'Product 999 does not exist', { productId: 999 })
    );
    const res = await request(app)
      .post('/orders')
      .send(payload({ externalOrderId: 'ORD-NO-PRODUCT', items: [{ productId: 999, quantity: 1 }] }));
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('PRODUCT_NOT_FOUND');
    await expect(Order.countDocuments()).resolves.toBe(0);
  });

  test.each([
    [502, 'CATALOG_UNAVAILABLE', 'fallo 500 del catalogo'],
    [504, 'CATALOG_TIMEOUT', 'timeout del catalogo'],
    [502, 'CATALOG_INVALID_RESPONSE', 'respuesta invalida del catalogo'],
  ])('%s %s (%s) y no persiste', async (status, code, message) => {
    catalogClient.fetchProduct.mockRejectedValueOnce(new AppError(status, code, message));
    const res = await request(app).post('/orders').send(payload({ externalOrderId: `ORD-${code}` }));
    expect(res.status).toBe(status);
    expect(res.body.error.code).toBe(code);
    await expect(Order.countDocuments()).resolves.toBe(0);
  });

  test('si un producto falla, la orden completa no se guarda (sin orden parcial)', async () => {
    catalogClient.fetchProduct.mockImplementation(async (id) => {
      if (id === 1) return PRODUCTS[1];
      throw new AppError(502, 'CATALOG_UNAVAILABLE', 'upstream failure');
    });
    const res = await request(app)
      .post('/orders')
      .send(
        payload({
          externalOrderId: 'ORD-PARTIAL',
          items: [
            { productId: 1, quantity: 1 },
            { productId: 2, quantity: 1 },
          ],
        })
      );
    expect(res.status).toBe(502);
    expect(res.body.error.code).toBe('CATALOG_UNAVAILABLE');
    await expect(Order.countDocuments()).resolves.toBe(0);
  });
});

describe('POST /orders — idempotencia y concurrencia', () => {
  test('reintento con mismo payload (items en otro orden) -> 200, sin duplicar', async () => {
    const first = await request(app)
      .post('/orders')
      .send(
        payload({
          externalOrderId: 'ORD-IDEM',
          items: [
            { productId: 1, quantity: 1 },
            { productId: 2, quantity: 1 },
          ],
        })
      );
    expect(first.status).toBe(201);

    const callsAfterFirst = catalogClient.fetchProduct.mock.calls.length;
    const retry = await request(app)
      .post('/orders')
      .send(
        payload({
          externalOrderId: 'ORD-IDEM',
          items: [
            { productId: 2, quantity: 1 },
            { productId: 1, quantity: 1 },
          ],
        })
      );
    expect(retry.status).toBe(200);
    expect(retry.body.id).toBe(first.body.id);
    expect(retry.body.totalCents).toBe(first.body.totalCents);
    expect(retry.body.items).toEqual(first.body.items);
    expect(catalogClient.fetchProduct.mock.calls.length).toBe(callsAfterFirst);
    await expect(Order.countDocuments({ externalOrderId: 'ORD-IDEM' })).resolves.toBe(1);
    const conflict = await request(app)
      .post('/orders')
      .send(
        payload({
          externalOrderId: 'ORD-IDEM',
          items: [
            { productId: 1, quantity: 2 },
            { productId: 2, quantity: 1 },
          ],
        })
      );
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_CONFLICT');
    await expect(Order.countDocuments({ externalOrderId: 'ORD-IDEM' })).resolves.toBe(1);
  });

  test('dos POST concurrentes identicos -> una 201 y una 200, un solo documento', async () => {
    const body = payload({ externalOrderId: 'ORD-CONC', items: [{ productId: 1, quantity: 1 }] });
    const [a, b] = await Promise.all([
      request(app).post('/orders').send(body),
      request(app).post('/orders').send(body),
    ]);
    expect([a.status, b.status].sort((x, y) => x - y)).toEqual([200, 201]);
    expect(a.body.id).toBe(b.body.id);
    await expect(Order.countDocuments({ externalOrderId: 'ORD-CONC' })).resolves.toBe(1);
  });
});

describe('GET /orders — filtro, orden y paginacion', () => {
  beforeEach(async () => {
    const base = {
      status: 'CONFIRMED',
      currency: 'USD',
      subtotalCents: 1000,
      discountCents: 0,
      totalCents: 1000,
      items: [],
      requestFingerprint: 'seed-fingerprint',
      updatedAt: new Date('2026-11-01T00:00:00Z'),
    };
    await Order.collection.insertMany([
      { ...base, externalOrderId: 'G1', customerId: 'c1', createdAt: new Date('2026-11-01T00:00:00Z') },
      { ...base, externalOrderId: 'G2', customerId: 'c1', createdAt: new Date('2026-11-05T00:00:00Z') },
      { ...base, externalOrderId: 'G3', customerId: 'c1', createdAt: new Date('2026-11-10T00:00:00Z') },
      { ...base, externalOrderId: 'G4', customerId: 'c2', createdAt: new Date('2026-11-12T00:00:00Z') },
    ]);
  });

  test('filtra por cliente, ordena por fecha descendente y pagina con total de coincidencias', async () => {
    const page1 = await request(app).get('/orders?customerId=c1&page=1&limit=2');
    expect(page1.status).toBe(200);
    expect(page1.body).toMatchObject({ total: 3, page: 1, limit: 2, totalPages: 2 });
    expect(page1.body.data.map((o) => o.externalOrderId)).toEqual(['G3', 'G2']);

    const page2 = await request(app).get('/orders?customerId=c1&page=2&limit=2');
    expect(page2.status).toBe(200);
    expect(page2.body).toMatchObject({ total: 3, page: 2, limit: 2, totalPages: 2 });
    expect(page2.body.data.map((o) => o.externalOrderId)).toEqual(['G1']);
  });

  test('sin customerId devuelve todas las ordenes paginadas y ordenadas', async () => {
    const res = await request(app).get('/orders?limit=10');
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(4);
    expect(res.body.data.map((o) => o.externalOrderId)).toEqual(['G4', 'G3', 'G2', 'G1']);
    expect(res.body.page).toBe(1);
    expect(res.body.limit).toBe(10);
  });

  test('cliente sin ordenes -> 200 con data vacia y total 0', async () => {
    const res = await request(app).get('/orders?customerId=no-existe&page=1&limit=10');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ data: [], total: 0, page: 1, limit: 10, totalPages: 0 });
  });

  test.each([
    '/orders?page=0',
    '/orders?page=-1',
    '/orders?page=abc',
    '/orders?limit=0',
    '/orders?limit=101',
    '/orders?limit=1.5',
    '/orders?limit=abc',
  ])('query invalida (%s) -> 400 VALIDATION_ERROR', async (url) => {
    const res = await request(app).get(url);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('limit=100 es valido', async () => {
    const res = await request(app).get('/orders?limit=100');
    expect(res.status).toBe(200);
    expect(res.body.limit).toBe(100);
  });
});

describe('GET /customers', () => {
  test('lista los clientes del seed ordenados por nombre', async () => {
    const res = await request(app).get('/customers');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([
      { id: 'c1', name: 'Ana', active: true },
      { id: 'c2', name: 'Luis', active: false },
      { id: 'c3', name: 'Sol', active: true },
    ]);
  });
});
