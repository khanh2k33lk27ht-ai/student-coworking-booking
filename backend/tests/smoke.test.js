import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
async function withApp(fn) {
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await new Promise((resolve,reject) => { server.once('listening',resolve); server.once('error',reject); });
    await fn('http://127.0.0.1:' + server.address().port);
  } finally { await new Promise(resolve => server.close(resolve)); }
}
test('GET /api/v1/health reports starter running', () => withApp(async base => {
  const r = await fetch(base+'/api/v1/health'); assert.equal(r.status,200);
  assert.equal((await r.json()).data.scope,'starter');
}));
test('unimplemented booking API fails closed', () => withApp(async base => {
  const r = await fetch(base+'/api/v1/bookings',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
  assert.equal(r.status,501); assert.equal((await r.json()).code,'NOT_IMPLEMENTED');
}));
test('unknown API returns consistent 404', () => withApp(async base => {
  const r = await fetch(base+'/api/v1/does-not-exist'); assert.equal(r.status,404); assert.equal((await r.json()).code,'NOT_FOUND');
}));
