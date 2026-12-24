import { once } from 'node:events';
import { createApp } from './app.js';
import { closePool } from './config/database.js';
import { startSyncJob } from './jobs/sync-due-bookings.js';

export async function startServer(port, jobOptions) {
  const server = createApp().listen(port, '127.0.0.1');
  await once(server, 'listening');
  const job = startSyncJob(jobOptions);
  let stopping;

  function stop() {
    if (!stopping) {
      job.stop();
      const closed = new Promise(resolve => server.close(resolve));
      stopping = Promise.all([closed, job.idle()]).then(closePool);
    }
    return stopping;
  }

  return { server, job, stop };
}
