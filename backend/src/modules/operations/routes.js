import { makeRouter } from '../../http/router.js';
import { created, list, ok } from '../../http/respond.js';
import { createOperationsService } from './service.js';
import { createViolationService } from './violations.service.js';
import { createRelocationService } from './relocation.service.js';

export function createHandlers({
  operations = createOperationsService(),
  violations = createViolationService(),
  relocations = createRelocationService(),
} = {}) {
  return {
    listMaintenance: async (req, res) => {
      const { items, meta } = await operations.listMaintenance(req.validated.query);
      return list(res, items, meta);
    },
    previewMaintenance: async (req, res) => ok(res, await operations.previewMaintenance(req.validated.query, req.user)),
    createMaintenance: async (req, res) => created(res, await operations.createMaintenance(req.validated.body, req.user)),
    releaseMaintenance: async (req, res) => ok(res, await operations.releaseMaintenance(req.validated.path.id, req.user)),

    createViolation: async (req, res) => created(res, await violations.create(req.validated.body, req.user)),
    listViolations: async (req, res) => {
      const { items, meta } = await violations.list(req.validated.query);
      return list(res, items, meta);
    },
    resolveViolation: async (req, res) =>
      ok(res, await violations.resolve(req.validated.path.id, req.validated.body, req.user)),

    previewMaintenanceRelocation: async (req, res) =>
      ok(res, await relocations.previewRelocation(req.validated.body, req.user)),
    confirmMaintenanceRelocation: async (req, res) =>
      created(res, await relocations.confirmRelocation(req.validated.body, req.user)),
    listMaintenanceRelocations: async (req, res) =>
      ok(res, await relocations.listRelocations(req.validated.path.id)),
    listNotifications: async (req, res) => {
      const { items, meta } = await relocations.listNotifications(req.user, req.validated.query);
      return list(res, items, meta);
    },
    markNotificationRead: async (req, res) =>
      ok(res, await relocations.markNotificationRead(req.validated.path.id, req.user)),
    getReservationHistory: async (req, res) =>
      ok(res, await relocations.getReservationHistory(req.validated.path.id, req.user)),
  };
}

export default makeRouter('operations', createHandlers());