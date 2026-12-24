import express from 'express';
import { getPool } from './config/database.js';
import { errorHandler,notFound } from './middleware/errors.js';
import accountsRoutes from './modules/accounts/routes.js';
import resourcesRoutes from './modules/resources/routes.js';
import discoveryRoutes from './modules/discovery/routes.js';
import waitlistRoutes from './modules/waitlist/routes.js';
import bookingRoutes from './modules/booking/routes.js';
import booking_managementRoutes from './modules/booking-management/routes.js';
import check_in_outRoutes from './modules/check-in-out/routes.js';
import operationsRoutes from './modules/operations/routes.js';
import dashboardRoutes from './modules/dashboard/routes.js';
export function createApp(){
  const app=express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'100kb'}));
  const health=(_req,res)=>res.json({data:{status:'ok',scope:'starter'}});
  app.get('/health',health);
  app.get('/api/v1/health',health);
  app.get('/api/v1/health/db',async (_req,res)=>{
    try{await getPool().query('SELECT 1');return res.json({data:{status:'ok'}});}
    catch{return res.status(503).json({code:'DB_UNAVAILABLE',message:'CSDL chưa kết nối'});}
  });
  app.use('/api/v1', accountsRoutes);
  app.use('/api/v1', resourcesRoutes);
  app.use('/api/v1', discoveryRoutes);
  app.use('/api/v1', bookingRoutes);
  app.use('/api/v1', booking_managementRoutes);
  app.use('/api/v1', check_in_outRoutes);
  app.use('/api/v1', operationsRoutes);
  app.use('/api/v1', dashboardRoutes);
  app.use('/api/v1', waitlistRoutes);
  app.use(notFound);
  app.use(errorHandler);
  return app;
}
