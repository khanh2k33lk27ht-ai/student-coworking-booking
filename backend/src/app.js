import express from 'express';
import { getPool } from './config/database.js';
import { errorHandler, notFound } from './middleware/errors.js';
import authRoutes from './modules/auth/auth.routes.js';
import usersRoutes from './modules/users/users.routes.js';
import resourcesRoutes from './modules/resources/resources.routes.js';
import discoveryRoutes from './modules/discovery/discovery.routes.js';
import bookingRoutes from './modules/booking/booking.routes.js';
import bookingManagementRoutes from './modules/booking-management/booking-management.routes.js';
import checkInOutRoutes from './modules/check-in-out/check-in-out.routes.js';
import maintenanceRoutes from './modules/maintenance/maintenance.routes.js';
import violationsRoutes from './modules/violations/violations.routes.js';
import dashboardRoutes from './modules/dashboard/dashboard.routes.js';
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit:'100kb' }));
  const health = (_req,res) => res.json({ data:{ status:'ok', scope:'starter' } });
  app.get('/health', health);
  app.get('/api/v1/health', health);
  app.get('/api/v1/health/db', async (_req,res) => {
    try { await getPool().query('SELECT 1'); return res.json({ data:{ status:'ok' } }); }
    catch { return res.status(503).json({ code:'DB_UNAVAILABLE', message:'CSDL chưa kết nối' }); }
  });
  app.use('/api/v1', authRoutes);
  app.use('/api/v1', usersRoutes);
  app.use('/api/v1', resourcesRoutes);
  app.use('/api/v1', discoveryRoutes);
  app.use('/api/v1', bookingRoutes);
  app.use('/api/v1', bookingManagementRoutes);
  app.use('/api/v1', checkInOutRoutes);
  app.use('/api/v1', maintenanceRoutes);
  app.use('/api/v1', violationsRoutes);
  app.use('/api/v1', dashboardRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
