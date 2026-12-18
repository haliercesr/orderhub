const orderService = require('./order.service');

async function createOrder(req, res, next) {
  try {
    const result = await orderService.createOrder(req.validatedBody);
    res.status(result.statusCode).json(result.order);
  } catch (err) {
    next(err);
  }
}

async function listOrders(req, res, next) {
  try {
    const result = await orderService.listOrders(req.validatedQuery);
    res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

module.exports = { createOrder, listOrders };
