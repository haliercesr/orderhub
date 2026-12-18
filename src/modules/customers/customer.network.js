const express = require('express');
const Customer = require('../../models/customer');

const router = express.Router();
router.get('/customers', async (req, res, next) => {
  try {
    const customers = await Customer.find({}).sort({ name: 1 }).lean();
    res.status(200).json({ data: customers.map((c) => ({ id: c._id, name: c.name, active: c.active })) });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
