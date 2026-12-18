const {
  DISCOUNT_THRESHOLD_CENTS,
  priceToCents,
  calculateTotals,
} = require('../src/utils/money');

describe('money helpers', () => {
  test('convierte precios a centavos redondeando al entero mas cercano', () => {
    expect(priceToCents(9.99)).toBe(999);
    expect(priceToCents(10.075)).toBe(1008);
    expect(priceToCents(10.074999999)).toBe(1007);
    expect(priceToCents(1.004999999)).toBe(100);
    expect(priceToCents(19.99)).toBe(1999);
    expect(priceToCents(1.005)).toBe(101);
    expect(priceToCents(0)).toBe(0);
    expect(priceToCents(0.005)).toBe(1);
  });

  test('rechaza precios invalidos', () => {
    expect(() => priceToCents(-1)).toThrow(RangeError);
    expect(() => priceToCents(Number.NaN)).toThrow(RangeError);
    expect(() => priceToCents('9.99')).toThrow(RangeError);
  });

  test('no aplica descuento por debajo del umbral (9999 centavos)', () => {
    expect(DISCOUNT_THRESHOLD_CENTS).toBe(10000);
    expect(calculateTotals([{ unitPriceCents: 9999, quantity: 1 }])).toEqual({
      subtotalCents: 9999,
      discountCents: 0,
      totalCents: 9999,
    });
  });

  test('aplica 10% exacto en el umbral (10000 centavos)', () => {
    expect(calculateTotals([{ unitPriceCents: 5000, quantity: 2 }])).toEqual({
      subtotalCents: 10000,
      discountCents: 1000,
      totalCents: 9000,
    });
  });

  test('redondea el descuento al centavo mas cercano', () => {
    expect(calculateTotals([{ unitPriceCents: 10005, quantity: 1 }])).toEqual({
      subtotalCents: 10005,
      discountCents: 1001,
      totalCents: 9004,
    });
  });

  test('suma varios items y aplica descuento sobre el subtotal de la orden', () => {
    expect(
      calculateTotals([
        { unitPriceCents: 4999, quantity: 2 },
        { unitPriceCents: 999, quantity: 1 },
      ])
    ).toEqual({
      subtotalCents: 10997,
      discountCents: 1100,
      totalCents: 9897,
    });
  });
});
