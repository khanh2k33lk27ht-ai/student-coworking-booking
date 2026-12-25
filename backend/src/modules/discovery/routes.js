import { makeRouter } from '../../http/router.js';
import { list, ok } from '../../http/respond.js';
import { createDiscoveryService } from './service.js';

/**
 * TV3 — Discovery handlers mapped by OpenAPI operationId.
 * Actor is always taken from req.user (set by TV1 auth middleware), never from query/body.
 * Seat availability strictly delegates to TV4 BookingService.
 */
export function createHandlers({ service = createDiscoveryService() } = {}) {
  return {
    listSpaces: async (req, res) => {
      const result = await service.listSpaces(req.validated.query, req.user);
      return list(res, result.items, result.meta);
    },
    getSpace: async (req, res) => {
      const detail = await service.getSpace(req.validated.path.id);
      return ok(res, detail);
    },
    getAvailability: async (req, res) => {
      const availability = await service.getAvailability(
        {
          spaceId: req.validated.path.id,
          date: req.validated.query.date,
          slotId: req.validated.query.slotId,
        },
        req.user
      );
      return ok(res, availability);
    },
    getSpaceCalendar: async (req, res) => {
      const calendar = await service.getSpaceCalendar({ spaceId: req.validated.path.id }, req.user);
      return ok(res, calendar);
    },
  };
}

export default makeRouter('discovery', createHandlers());
