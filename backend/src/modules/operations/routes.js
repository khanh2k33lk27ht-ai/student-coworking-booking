import { makeRouter } from '../../http/router.js';
import { created, list, ok } from '../../http/respond.js';
import { createOperationsService } from './service.js';
import { createViolationService } from './violations.service.js';

/** TV7 — handler theo operationId cho bảo trì và vi phạm.
 * Luôn đọc req.validated (đã kiểm theo OpenAPI); actor chỉ từ req.user; không đổi booking.status ở đây.
 */
/**
 * @param {{operations?:ReturnType<typeof createOperationsService>, violations?:ReturnType<typeof createViolationService>}} [deps]
 *   service inject được để test; mặc định dùng service thật.
 */
export function createHandlers({ operations = createOperationsService(), violations = createViolationService() } = {}) {
  return {
    // ---- Bảo trì (ADMIN) ----
    listMaintenance: async (req, res) => {
      const { items, meta } = await operations.listMaintenance(req.validated.query);
      return list(res, items, meta);
    },
    previewMaintenance: async (req, res) => ok(res, await operations.previewMaintenance(req.validated.query, req.user)),
    createMaintenance: async (req, res) => created(res, await operations.createMaintenance(req.validated.body, req.user)),
    releaseMaintenance: async (req, res) => ok(res, await operations.releaseMaintenance(req.validated.path.id, req.user)),

    // ---- Vi phạm ----
    createViolation: async (req, res) => created(res, await violations.create(req.validated.body, req.user)),
    listViolations: async (req, res) => {
      const { items, meta } = await violations.list(req.validated.query);
      return list(res, items, meta);
    },
    resolveViolation: async (req, res) =>
      ok(res, await violations.resolve(req.validated.path.id, req.validated.body, req.user)),
  };
}

export default makeRouter('operations', createHandlers());
