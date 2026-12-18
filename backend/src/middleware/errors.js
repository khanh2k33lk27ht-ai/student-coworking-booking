export function notImplemented(module) {
  return (_req, res) => res.status(501).json({ code: 'NOT_IMPLEMENTED', message: 'Module chưa triển khai', module });
}
export function notFound(_req, res) {
  res.status(404).json({ code: 'NOT_FOUND', message: 'API không tồn tại' });
}
export function errorHandler(err, _req, res, next) {
  if (res.headersSent) return next(err);
  if (err.type === 'entity.parse.failed') return res.status(400).json({ code:'INVALID_JSON', message:'JSON không hợp lệ' });
  console.error(err);
  return res.status(500).json({ code:'INTERNAL_ERROR', message:'Có lỗi hệ thống' });
}
