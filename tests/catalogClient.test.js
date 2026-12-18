const http = require('http');

let server;
let fetchProduct;

function respondJson(res, status, body) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(payload);
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const routes = {
      '/products/1': () => respondJson(res, 200, { id: 1, title: 'Test Product', price: 12.5 }),
      '/products/2': () => respondJson(res, 404, { message: 'Product not found' }),
      '/products/3': () => respondJson(res, 500, { message: 'boom' }),
      '/products/4': () => respondJson(res, 200, 'not-json'),
      '/products/5': () => respondJson(res, 200, { id: 999, title: 'Mismatch', price: 10 }),
      '/products/6': () => respondJson(res, 200, { id: 6, title: 'Bad price', price: '10' }),
      '/products/7': () =>
        setTimeout(() => {
          if (!res.writableEnded) respondJson(res, 200, { id: 7, title: 'Slow', price: 5 });
        }, 500),
    };
    const handler = routes[req.url];
    if (handler) return handler();
    return respondJson(res, 404, { message: 'Not found' });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  process.env.CATALOG_BASE_URL = `http://127.0.0.1:${port}`;
  process.env.CATALOG_TIMEOUT_MS = '150';
  jest.resetModules();
  ({ fetchProduct } = require('../src/services/catalogClient'));
});

afterAll(async () => {
  delete process.env.CATALOG_BASE_URL;
  delete process.env.CATALOG_TIMEOUT_MS;
  if (server) {
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

describe('catalogClient contra un HTTP local', () => {
  test('devuelve id, title y price cuando el catalogo responde 200 valido', async () => {
    await expect(fetchProduct(1)).resolves.toEqual({ id: 1, title: 'Test Product', price: 12.5 });
  });

  test('404 del catalogo -> 422 PRODUCT_NOT_FOUND', async () => {
    await expect(fetchProduct(2)).rejects.toMatchObject({ status: 422, code: 'PRODUCT_NOT_FOUND' });
  });

  test('500 del catalogo -> 502 CATALOG_UNAVAILABLE', async () => {
    await expect(fetchProduct(3)).rejects.toMatchObject({ status: 502, code: 'CATALOG_UNAVAILABLE' });
  });

  test('JSON invalido -> 502 CATALOG_INVALID_RESPONSE', async () => {
    await expect(fetchProduct(4)).rejects.toMatchObject({ status: 502, code: 'CATALOG_INVALID_RESPONSE' });
  });

  test('id que no coincide -> 502 CATALOG_INVALID_RESPONSE', async () => {
    await expect(fetchProduct(5)).rejects.toMatchObject({ status: 502, code: 'CATALOG_INVALID_RESPONSE' });
  });

  test('price no numerico -> 502 CATALOG_INVALID_RESPONSE', async () => {
    await expect(fetchProduct(6)).rejects.toMatchObject({ status: 502, code: 'CATALOG_INVALID_RESPONSE' });
  });

  test('timeout -> 504 CATALOG_TIMEOUT', async () => {
    await expect(fetchProduct(7)).rejects.toMatchObject({ status: 504, code: 'CATALOG_TIMEOUT' });
  });
});
