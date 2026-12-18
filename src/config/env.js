require('dotenv').config();

function toPositiveInt(value, fallback) {
  const parsed = Number.parseInt(value, 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: toPositiveInt(process.env.PORT, 3000),
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/orderhub',
  catalogBaseUrl: (process.env.CATALOG_BASE_URL || 'https://dummyjson.com').replace(/\/+$/, ''),
  catalogTimeoutMs: toPositiveInt(process.env.CATALOG_TIMEOUT_MS, 3000),
  corsOrigin: process.env.CORS_ORIGIN || '*',
};

module.exports = config;
