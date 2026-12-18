const mongoose = require('mongoose');

const customerSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, versionKey: false, collection: 'customers' }
);

customerSchema.index({ active: 1, name: 1 }, { name: 'active_name' });

module.exports = mongoose.model('Customer', customerSchema);
