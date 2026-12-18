const crypto = require('crypto');

function buildOrderFingerprint({ customerId, items }) {
  const normalized = {
    customerId,
    items: items
      .map(({ productId, quantity }) => ({ productId, quantity }))
      .sort((a, b) => a.productId - b.productId),
  };
  return crypto.createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
}

module.exports = { buildOrderFingerprint };
