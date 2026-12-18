const mongoose = require('mongoose');

const orderItemSchema = new mongoose.Schema(
  {
    productId: { type: Number, required: true, min: 1 },
    title: { type: String, required: true, trim: true },
    unitPriceCents: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    subtotalCents: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    externalOrderId: { type: String, required: true, trim: true },
    customerId: { type: String, required: true, ref: 'Customer' },
    status: {
      type: String,
      enum: ['CONFIRMED', 'CANCELLED'],
      default: 'CONFIRMED',
    },
    items: {
      type: [orderItemSchema],
      required: true,
      validate: {
        validator: (value) => Array.isArray(value) && value.length > 0,
        message: 'items must not be empty',
      },
    },
    currency: { type: String, default: 'USD' },
    subtotalCents: { type: Number, required: true, min: 0 },
    discountCents: { type: Number, required: true, min: 0, default: 0 },
    totalCents: { type: Number, required: true, min: 0 },
    requestFingerprint: { type: String, required: true },
  },
  { timestamps: true, versionKey: false, collection: 'orders' }
);

orderSchema.index(
  { externalOrderId: 1 },
  { unique: true, name: 'uniq_externalOrderId' }
);
orderSchema.index({ status: 1, createdAt: -1 }, { name: 'status_createdAt' });
orderSchema.index({ customerId: 1, createdAt: -1 }, { name: 'customerId_createdAt' });

module.exports = mongoose.model('Order', orderSchema);
