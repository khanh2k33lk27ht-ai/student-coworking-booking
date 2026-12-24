import 'dotenv/config';
import { createApp } from './app.js';
import { closePool } from './config/database.js';
const port = Number(process.env.PORT || 3000);
const server = createApp().listen(port, '127.0.0.1', () => console.log('API: http://localhost:' + port));
async function stop() {
  server.close(async () => { await closePool(); process.exit(0); });
}
process.on('SIGINT', stop); process.on('SIGTERM', stop);
