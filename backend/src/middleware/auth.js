/** TV1: thay bằng middleware kiểm tra JWT HttpOnly, token_version và role thực.
 * Mặc định từ chối mọi yêu cầu; không dùng làm cơ chế xác thực hoàn chỉnh.
 */
export function requireAuth(_req, res) {
  return res.status(501).json({ code:'AUTH_NOT_IMPLEMENTED', message:'Xác thực chưa triển khai' });
}
