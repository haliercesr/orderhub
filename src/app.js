const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const config = require('./config/env');
const orderNetwork = require('./modules/orders/order.network');
const customerNetwork = require('./modules/customers/customer.network');
const { notFound } = require('./middlewares/notFound');
const { errorHandler } = require('./middlewares/errorHandler');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  const origin = config.corsOrigin === '*' ? true : config.corsOrigin.split(',').map((o) => o.trim());
  app.use(cors({ origin }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (req, res) => res.status(200).json({ status: 'ok' }));
  app.use(customerNetwork);
  app.use(orderNetwork);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}

const app = createApp();
module.exports = app;
module.exports.createApp = createApp;
