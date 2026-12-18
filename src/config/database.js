const mongoose = require('mongoose');
const config = require('./env');

async function connectDatabase(uri = config.mongoUri) {
  await mongoose.connect(uri, { autoIndex: true });
  await Promise.all([
    require('../models/customer').init(),
    require('../models/order').init(),
  ]);
  return mongoose.connection;
}

async function disconnectDatabase() {
  await mongoose.disconnect();
}

module.exports = { connectDatabase, disconnectDatabase };
