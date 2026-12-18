const Customer = require('../../models/customer');
const Order = require('../../models/order');
const catalogClient = require('../../services/catalogClient');
const { AppError } = require('../../errors');
const { priceToCents, calculateTotals } = require('../../utils/money');
const { buildOrderFingerprint } = require('../../utils/fingerprint');

function toOrderResponse(order) {
  const obj = typeof order.toObject === 'function' ? order.toObject() : order;
  return {
    id: String(obj._id),
    externalOrderId: obj.externalOrderId,
    customerId: obj.customerId,
    status: obj.status,
    items: (obj.items || []).map((item) => ({
      productId: item.productId,
      title: item.title,
      unitPriceCents: item.unitPriceCents,
      quantity: item.quantity,
      subtotalCents: item.subtotalCents,
    })),
    currency: obj.currency || 'USD',
    subtotalCents: obj.subtotalCents,
    discountCents: obj.discountCents || 0,
    totalCents: obj.totalCents,
    createdAt: obj.createdAt,
  };
}

function replayOrConflict(existing, fingerprint) {
  if (existing.requestFingerprint && existing.requestFingerprint === fingerprint) {
    return { statusCode: 200, order: toOrderResponse(existing) };
  }
  throw new AppError(
    409,
    'IDEMPOTENCY_CONFLICT',
    `externalOrderId ${existing.externalOrderId} already exists with a different payload`,
    { externalOrderId: existing.externalOrderId }
  );
}

async function createOrder(input) {
  const fingerprint = buildOrderFingerprint(input);
  const existing = await Order.findOne({ externalOrderId: input.externalOrderId }).lean();
  if (existing) return replayOrConflict(existing, fingerprint);

  const customer = await Customer.findById(input.customerId).lean();
  if (!customer) {
    throw new AppError(404, 'CUSTOMER_NOT_FOUND', `Customer ${input.customerId} does not exist`, {
      customerId: input.customerId,
    });
  }
  if (customer.active !== true) {
    throw new AppError(403, 'CUSTOMER_INACTIVE', `Customer ${input.customerId} is inactive`, {
      customerId: input.customerId,
    });
  }
  const products = await Promise.all(input.items.map((item) => catalogClient.fetchProduct(item.productId)));

  let snapshotItems;
  let totals;
  try {
    snapshotItems = input.items.map((item, index) => {
      const product = products[index];
      const unitPriceCents = priceToCents(product.price);
      return {
        productId: product.id,
        title: product.title,
        unitPriceCents,
        quantity: item.quantity,
        subtotalCents: unitPriceCents * item.quantity,
      };
    });
    totals = calculateTotals(snapshotItems);
  } catch (err) {
    if (err instanceof RangeError) {
      throw new AppError(400, 'AMOUNT_OUT_OF_RANGE', 'Order amounts exceed the supported range');
    }
    throw err;
  }

  try {
    const created = await Order.create({
      externalOrderId: input.externalOrderId,
      customerId: input.customerId,
      status: 'CONFIRMED',
      items: snapshotItems,
      currency: 'USD',
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      totalCents: totals.totalCents,
      requestFingerprint: fingerprint,
    });
    return { statusCode: 201, order: toOrderResponse(created) };
  } catch (err) {
    if (err && err.code === 11000) {
      const raced = await Order.findOne({ externalOrderId: input.externalOrderId }).lean();
      if (raced) return replayOrConflict(raced, fingerprint);
      throw new AppError(409, 'IDEMPOTENCY_CONFLICT', `externalOrderId ${input.externalOrderId} already exists`, {
        externalOrderId: input.externalOrderId,
      });
    }
    throw err;
  }
}

async function listOrders({ customerId, page, limit }) {
  const filter = customerId ? { customerId } : {};
  const skip = (page - 1) * limit;
  const [docs, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip(skip).limit(limit).lean(),
    Order.countDocuments(filter),
  ]);
  return {
    data: docs.map(toOrderResponse),
    total,
    page,
    limit,
    totalPages: Math.ceil(total / limit),
  };
}

module.exports = { createOrder, listOrders, toOrderResponse };
