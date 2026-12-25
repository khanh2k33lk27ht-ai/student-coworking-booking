import 'dotenv/config';
import { getPool, closePool } from '../src/config/database.js';
import { applyMigrations, applySeeds } from './sql-files.js';

// migrate (alias: init) applies pending database/migrations/*.sql once each, in name order.
// seed applies database/seeds/*.sql; every seed file is idempotent.
const task = process.argv[2];
const tasks = { init: applyMigrations, migrate: applyMigrations, seed: applySeeds };
if (!tasks[task]) throw new Error('Usage: migrate | init | seed');
let client;
try {
  client = await getPool().connect();
  const done = await tasks[task](client);
  console.log('Completed ' + task + ': ' + (done.length ? done.join(', ') : 'nothing pending'));
} catch (err) {
  console.error('SQL failed:', err.message); process.exitCode = 1;
} finally { client?.release(); await closePool(); }
