const express = require('express');
const { validate } = require('../../middlewares/validate');
const { createOrderBodySchema, listOrdersQuerySchema } = require('./order.schema');
const controller = require('./order.controller');

const router = express.Router();

router.post('/orders', validate(createOrderBodySchema, 'body'), controller.createOrder);
router.get('/orders', validate(listOrdersQuerySchema, 'query'), controller.listOrders);

module.exports = router;
