const { z } = require('zod');

const orderItemInputSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().int().positive(),
});

const createOrderBodySchema = z
  .object({
    externalOrderId: z.string().trim().min(1).max(128),
    customerId: z.string().trim().min(1).max(64),
    items: z.array(orderItemInputSchema).min(1),
  })
  .superRefine((data, ctx) => {
    const seen = new Set();
    data.items.forEach((item, index) => {
      if (seen.has(item.productId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `productId ${item.productId} is duplicated in items`,
          path: ['items', index, 'productId'],
        });
      }
      seen.add(item.productId);
    });
  });

const listOrdersQuerySchema = z.object({
  customerId: z.string().trim().min(1).max(64).optional(),
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
});

module.exports = { createOrderBodySchema, listOrdersQuerySchema };
