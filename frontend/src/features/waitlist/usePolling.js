import { useEffect, useState } from 'react';
import { request } from '../../services/api.js';

// Schedule the next refresh only after this request finishes.
export function usePolling(operation, query, revision = 0) {
  const [result, setResult] = useState({});
  const key = JSON.stringify(query);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    setResult({});
    async function load() {
      try {
        const { data:items, meta } = await request(operation, { query:JSON.parse(key), signal });
        if (!signal.aborted) setResult({ data:{items,...meta}, offset:Date.parse(meta.serverNow)-Date.now() });
      } catch (error) {
        if (!signal.aborted) setResult({ error });
      } finally {
        if (!signal.aborted) timer = setTimeout(load, 10000);
      }
    }
    load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [operation, key, revision]);
  return result;
}
