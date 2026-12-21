import { AppError } from '../../http/respond.js';
import { createViolationRepository } from './violations.repository.js';

/** TV7 — nghiệp vụ báo / xử lý vi phạm (BR09).
 * Actor luôn lấy từ req.user (router đã kiểm role); không nhận reporterId/resolvedBy/status từ body.
 * Không tự phạt sinh viên, không đổi booking.status.
 */

/** OpenAPI chỉ chặn chuỗi rỗng; chuỗi toàn khoảng trắng cũng bị từ chối ở đây (DB có CHECK trim). */
function requireText(value, field) {
  const text = typeof value === 'string' ? value.trim() : '';
  if (!text) throw new AppError(400, 'INVALID_INPUT', 'Dữ liệu không hợp lệ', { issues: [{ field, message: 'Không được để trống' }] });
  return text;
}

/** @param {{repo?:ReturnType<typeof createViolationRepository>}} [deps] repo inject được để test. */
export function createViolationService({ repo = createViolationRepository() } = {}) {
  return {
    /** STUDENT báo vi phạm gắn đơn của chính mình; đơn không tồn tại hoặc của người khác đều 404 (không lộ sự tồn tại). */
    async create({ bookingId, description }, actor) {
      const text = requireText(description, 'body/description');
      const violation = await repo.insertForOwner({ bookingId, reporterId: actor.id, description: text });
      if (!violation) throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy đơn đặt chỗ');
      return violation;
    },

    /** ADMIN xem danh sách; page/limit đã có default từ validation. */
    async list({ page, limit, status, bookingId }) {
      const { items, total } = await repo.list({ page, limit, status, bookingId });
      return { items, meta: { page, limit, total } };
    },

    /** ADMIN: chỉ OPEN → RESOLVED, kèm ghi chú; lặp lại → 409 INVALID_STATE. */
    async resolve(id, { resolutionNote }, actor) {
      const note = requireText(resolutionNote, 'body/resolutionNote');
      const violation = await repo.resolveOpen(id, { resolvedBy: actor.id, resolutionNote: note });
      if (violation) return violation;
      if (await repo.exists(id)) throw new AppError(409, 'INVALID_STATE', 'Báo cáo vi phạm đã được xử lý');
      throw new AppError(404, 'NOT_FOUND', 'Không tìm thấy báo cáo vi phạm');
    },
  };
}
