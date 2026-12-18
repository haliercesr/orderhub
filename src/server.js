const config = require('./config/env');
const app = require('./app');
const { connectDatabase } = require('./config/database');

async function start() {
  try {
    await connectDatabase();
    app.listen(config.port, () => {
      console.log(`OrderHub API listening on http://localhost:${config.port}`);
    });
  } catch (err) {
    console.error('Failed to start OrderHub API:', err.message);
    process.exit(1);
  }
}

start();
