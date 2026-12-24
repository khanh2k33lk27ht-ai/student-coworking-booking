import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { getPool, closePool } from '../src/config/database.js';
const task = process.argv[2];
const initial = '../../database/migrations/001_initial.sql';
const upgrade = '../../database/migrations/002_waitlist.sql';
const files = { init:[initial, upgrade], migrate:[upgrade], seed:['../../database/seeds/001_resources.sql'] };
if (!files[task]) throw new Error('Usage: init, migrate or seed');
let client;
try {
  client = await getPool().connect();
  await client.query('BEGIN');
  for (const file of files[task]) await client.query(await readFile(new URL(file, import.meta.url), 'utf8'));
  await client.query('COMMIT');
  console.log('Completed: '+task);
} catch (err) {
  if (client) await client.query('ROLLBACK');
  console.error('SQL failed:',err.message); process.exitCode = 1;
} finally { client?.release(); await closePool(); }
