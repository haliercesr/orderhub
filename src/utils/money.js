const DISCOUNT_THRESHOLD_CENTS = 10000;

function priceToCents(price) {
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
    throw new RangeError('price must be a finite non-negative number');
  }
  return Math.round((price + Number.EPSILON) * 100);
}

function calculateTotals(items) {
  const subtotalCents = items.reduce(
    (sum, item) => sum + item.unitPriceCents * item.quantity,
    0
  );
  if (!Number.isSafeInteger(subtotalCents)) {
    throw new RangeError('subtotal exceeds safe integer range');
  }
  const discountCents =
    subtotalCents >= DISCOUNT_THRESHOLD_CENTS ? Math.round(subtotalCents / 10) : 0;
  return {
    subtotalCents,
    discountCents,
    totalCents: subtotalCents - discountCents,
  };
}

module.exports = { DISCOUNT_THRESHOLD_CENTS, priceToCents, calculateTotals };
