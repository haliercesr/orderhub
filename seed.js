require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('./src/config/database');
const Customer = require('./src/models/customer');
const Order = require('./src/models/order');
const { buildOrderFingerprint } = require('./src/utils/fingerprint');

const CUSTOMERS = [
  { _id: 'c1', name: 'Ana', active: true },
  { _id: 'c2', name: 'Luis', active: false },
  { _id: 'c3', name: 'Sol', active: true },
];

const EXAMPLE_ORDERS = [
  {
    externalOrderId: 'o1',
    customerId: 'c1',
    status: 'CONFIRMED',
    subtotalCents: 13333,
    discountCents: 1333,
    totalCents: 12000,
    createdAt: new Date('2026-11-05T00:00:00Z'),
    items: [{ productId: 1, title: 'Seed order o1', unitPriceCents: 13333, quantity: 1, subtotalCents: 13333 }],
  },
  {
    externalOrderId: 'o2',
    customerId: 'c1',
    status: 'CANCELLED',
    subtotalCents: 3000,
    discountCents: 0,
    totalCents: 3000,
    createdAt: new Date('2026-11-10T00:00:00Z'),
    items: [{ productId: 2, title: 'Seed order o2', unitPriceCents: 3000, quantity: 1, subtotalCents: 3000 }],
  },
  {
    externalOrderId: 'o3',
    customerId: 'c2',
    status: 'CONFIRMED',
    subtotalCents: 5000,
    discountCents: 0,
    totalCents: 5000,
    createdAt: new Date('2026-11-12T00:00:00Z'),
    items: [{ productId: 3, title: 'Seed order o3', unitPriceCents: 5000, quantity: 1, subtotalCents: 5000 }],
  },
  {
    externalOrderId: 'o4',
    customerId: 'c1',
    status: 'CONFIRMED',
    subtotalCents: 7000,
    discountCents: 0,
    totalCents: 7000,
    createdAt: new Date('2026-12-01T00:00:00Z'),
    items: [{ productId: 4, title: 'Seed order o4', unitPriceCents: 7000, quantity: 1, subtotalCents: 7000 }],
  },
];

async function seed({ log = console.log } = {}) {
  await Customer.bulkWrite(
    CUSTOMERS.map((customer) => ({
      updateOne: {
        filter: { _id: customer._id },
        update: { $set: { name: customer.name, active: customer.active } },
        upsert: true,
      },
    }))
  );

  await Order.collection.bulkWrite(
    EXAMPLE_ORDERS.map((order) => ({
      updateOne: {
        filter: { externalOrderId: order.externalOrderId },
        update: {
          $setOnInsert: {
            ...order,
            currency: 'USD',
            requestFingerprint: buildOrderFingerprint({
              customerId: order.customerId,
              items: order.items,
            }),
            updatedAt: order.createdAt,
          },
        },
        upsert: true,
      },
    }))
  );

  await Promise.all([Customer.syncIndexes(), Order.syncIndexes()]);

  const [customers, orders] = await Promise.all([Customer.countDocuments(), Order.countDocuments()]);
  log(`Seed listo: ${customers} clientes y ${orders} ordenes en la base.`);
  return { customers, orders };
}

if (require.main === module) {
  (async () => {
    try {
      await connectDatabase();
      await seed();
    } catch (err) {
      console.error('Seed failed:', err.message);
      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  })();
}

module.exports = { seed, CUSTOMERS, EXAMPLE_ORDERS };
