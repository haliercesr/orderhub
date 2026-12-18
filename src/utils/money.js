const DISCOUNT_THRESHOLD_CENTS = 10000;

function priceToCents(price) {
  if (typeof price !== 'number' || !Number.isFinite(price) || price < 0) {
    throw new RangeError('price must be a finite non-negative number');
  }
  const [mantissa, expPart] = price.toString().toLowerCase().split('e');
  const [intPart, fracPart = ''] = mantissa.split('.');
  const exponent = expPart ? Number.parseInt(expPart, 10) : 0;
  const digits = BigInt((intPart || '0') + fracPart);
  const scale = fracPart.length - exponent;
  let cents;
  if (scale <= 2) {
    cents = digits * 10n ** BigInt(2 - scale);
  } else {
    const divisor = 10n ** BigInt(scale - 2);
    cents = digits / divisor;
    const remainder = digits % divisor;
    if (remainder * 2n >= divisor) cents += 1n;
  }
  const result = Number(cents);
  if (!Number.isSafeInteger(result)) {
    throw new RangeError('price exceeds supported range');
  }
  return result;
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
