const config = require('../config/env');
const { AppError } = require('../errors');

async function fetchProduct(productId) {
  const url = `${config.catalogBaseUrl}/products/${encodeURIComponent(productId)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.catalogTimeoutMs);

  try {
    let response;
    try {
      response = await fetch(url, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
        throw new AppError(504, 'CATALOG_TIMEOUT', `Catalog request timed out for product ${productId}`, { productId });
      }
      throw new AppError(502, 'CATALOG_UNAVAILABLE', `Catalog request failed for product ${productId}`, { productId });
    }

    if (response.status === 404) {
      throw new AppError(422, 'PRODUCT_NOT_FOUND', `Product ${productId} does not exist`, { productId });
    }
    if (!response.ok) {
      throw new AppError(
        502,
        'CATALOG_UNAVAILABLE',
        `Catalog responded with HTTP ${response.status} for product ${productId}`,
        { productId, upstreamStatus: response.status }
      );
    }

    let data;
    try {
      data = await response.json();
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.name === 'TimeoutError')) {
        throw new AppError(504, 'CATALOG_TIMEOUT', `Catalog request timed out for product ${productId}`, { productId });
      }
      throw new AppError(502, 'CATALOG_INVALID_RESPONSE', `Catalog returned invalid JSON for product ${productId}`, { productId });
    }

    const valid =
      data &&
      typeof data === 'object' &&
      data.id === productId &&
      typeof data.title === 'string' &&
      data.title.trim().length > 0 &&
      typeof data.price === 'number' &&
      Number.isFinite(data.price) &&
      data.price >= 0;

    if (!valid) {
      throw new AppError(502, 'CATALOG_INVALID_RESPONSE', `Catalog returned invalid product data for product ${productId}`, { productId });
    }

    return { id: data.id, title: data.title.trim(), price: data.price };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { fetchProduct };
