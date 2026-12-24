import { resolveOperation } from '../../../contracts/routes.js';

let unauthorizedHandler = null;

/** Allow shared AuthContext to react to 401 session errors without coupling api.js to React. */
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null;
}

/** Format API errors consistently for forms and banners across all 8 modules. */
export function getErrorMessage(error, fallback = 'Không thể hoàn thành yêu cầu. Vui lòng thử lại.') {
  if (!error) return fallback;
  if (error.name === 'AbortError') return '';
  if (error.status === 501 && error.code === 'AUTH_NOT_IMPLEMENTED') {
    return 'Xác thực backend chưa sẵn sàng (TV1 đang triển khai).';
  }
  if (error.status === 501) {
    return 'Chức năng backend này chưa được triển khai (501).';
  }
  if (error.status === 403 && error.code === 'ORIGIN_FORBIDDEN') {
    return 'Nguồn gửi yêu cầu không hợp lệ. Vui lòng kiểm tra cấu hình APP_ORIGIN.';
  }
  return error.message || fallback;
}

/** Unified operation-based client. Returns full envelope, including meta for list APIs.
 * Body and query fields follow contracts/openapi.json. Browser attaches session cookie.
 */
export async function request(operationId, { path = {}, query = {}, body, signal } = {}) {
  const op = resolveOperation(operationId, path, query);
  if (op.bodyRequired && body === undefined) throw new Error('Missing request body: ' + operationId);
  if (!op.bodyRequired && body !== undefined) throw new Error('Unexpected request body: ' + operationId);

  const res = await fetch('/api/v1' + op.path, {
    method: op.method,
    credentials: 'same-origin',
    signal,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });

  const payload = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(payload?.message || 'Yêu cầu thất bại');
    err.status = res.status;
    err.code = payload?.code;
    err.details = payload?.details;
    if (res.status === 401 && err.code !== 'INVALID_CREDENTIALS' && unauthorizedHandler && !['login', 'register', 'getMe'].includes(operationId)) {
      unauthorizedHandler(err);
    }
    throw err;
  }
  if (!payload || !Object.hasOwn(payload, 'data')) throw new Error('Response không theo contract');
  return payload;
}
