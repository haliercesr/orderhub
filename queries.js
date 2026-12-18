print("B1 — clientes activos (name, _id) ordenados por nombre ascendente");
printjson(
  db.customers
    .find({ active: true }, { _id: 1, name: 1 })
    .sort({ name: 1 })
    .toArray()
);
print("B2 — ordenes CONFIRMED de noviembre 2026 UTC, createdAt descendente");
printjson(
  db.orders
    .find({
      status: "CONFIRMED",
      createdAt: {
        $gte: ISODate("2026-11-01T00:00:00Z"),
        $lt: ISODate("2026-12-01T00:00:00Z"),
      },
    })
    .sort({ createdAt: -1 })
    .toArray()
);
print("B3 — total y cantidad de ordenes confirmadas por cliente (noviembre 2026 UTC)");
printjson(
  db.orders
    .aggregate([
      {
        $match: {
          status: "CONFIRMED",
          createdAt: {
            $gte: ISODate("2026-11-01T00:00:00Z"),
            $lt: ISODate("2026-12-01T00:00:00Z"),
          },
        },
      },
      {
        $group: {
          _id: "$customerId",
          totalCents: { $sum: "$totalCents" },
          confirmedOrders: { $sum: 1 },
        },
      },
      { $sort: { totalCents: -1 } },
      {
        $project: {
          _id: 0,
          customerId: "$_id",
          totalCents: 1,
          confirmedOrders: 1,
        },
      },
    ])
    .toArray()
);
print("B4 — todos los clientes con cantidad de ordenes confirmadas de noviembre (incluye 0)");
printjson(
  db.customers
    .aggregate([
      {
        $lookup: {
          from: "orders",
          let: { customerId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: { $eq: ["$customerId", "$$customerId"] },
                status: "CONFIRMED",
                createdAt: {
                  $gte: ISODate("2026-11-01T00:00:00Z"),
                  $lt: ISODate("2026-12-01T00:00:00Z"),
                },
              },
            },
            { $count: "count" },
          ],
          as: "confirmed",
        },
      },
      {
        $project: {
          _id: 0,
          name: 1,
          confirmedOrders: {
            $ifNull: [{ $arrayElemAt: ["$confirmed.count", 0] }, 0],
          },
        },
      },
    ])
    .toArray()
);
print("B5 — indices para orders");
printjson(db.orders.createIndex({ externalOrderId: 1 }, { unique: true, name: "uniq_externalOrderId" }));
printjson(db.orders.createIndex({ status: 1, createdAt: -1 }, { name: "status_createdAt" }));
