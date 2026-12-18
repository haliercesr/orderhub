const http = require('http');

const PORT = Number.parseInt(process.env.MOCK_CATALOG_PORT, 10) || 3100;

const PRODUCTS = {
  1: { id: 1, title: 'Essence Mascara Lash Princess', price: 9.99 },
  2: { id: 2, title: 'Eyeshadow Palette with Mirror', price: 19.99 },
  3: { id: 3, title: 'Powder Canister', price: 14.99 },
  4: { id: 4, title: 'Red Lipstick', price: 12.99 },
  5: { id: 5, title: 'Red Nail Polish', price: 8.99 },
  6: { id: 6, title: 'Calvin Klein CK One', price: 49.99 },
  7: { id: 7, title: 'Chanel Coco Noir Eau De', price: 129.99 },
  8: { id: 8, title: 'Dior J\'adore', price: 89.99 },
  9: { id: 9, title: 'Dolce Shine Eau de', price: 69.99 },
  10: { id: 10, title: 'Gucci Bloom Eau de', price: 79.99 },
  11: { id: 11, title: 'Annibale Colombo Bed', price: 1899.99 },
  12: { id: 12, title: 'Annibale Colombo Sofa', price: 2499.99 },
};

function sendJson(res, status, body) {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload),
  });
  res.end(payload);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET') {
    return sendJson(res, 404, { message: 'Not found' });
  }
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const match = /^\/products\/(\d+)\/?$/.exec(url.pathname);
  if (!match) {
    return sendJson(res, 404, { message: 'Not found' });
  }
  const id = Number(match[1]);
  const product = PRODUCTS[id];
  if (!product) {
    return sendJson(res, 404, { message: 'Product not found' });
  }
  return sendJson(res, 200, product);
});

if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`Mock catalog listening on http://localhost:${PORT} (GET /products/:id, ids 1..12)`);
  });
}

module.exports = { server, PRODUCTS };
