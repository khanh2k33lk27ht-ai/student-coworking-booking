/** API client dùng chung; dùng cùng origin qua Vite proxy. */
export async function api(path, options = {}) {
  const { headers = {}, body, ...rest } = options;
  const result = await fetch('/api/v1' + path, {
    ...rest, credentials: 'same-origin',
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {})
  });
  const data = await result.json().catch(() => ({}));
  if (!result.ok) {
    const error = new Error(data.message || 'Yêu cầu thất bại');
    error.status = result.status; error.code = data.code; throw error;
  }
  return data.data ?? data;
}
