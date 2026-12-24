import 'dotenv/config';
import { startServer } from './start-server.js';

const { server, stop } = await startServer(Number(process.env.PORT || 3000));
console.log('API: http://localhost:' + server.address().port);

function shutdown() {
  stop().catch(error => {
    console.error('Shutdown failed:', error.code || error.name);
    process.exitCode = 1;
  });
}
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
