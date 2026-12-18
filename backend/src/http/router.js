import { Router } from 'express';
import { operations } from '../../../contracts/routes.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { requireTrustedOrigin } from '../middleware/origin.js';
import { validateRequest } from './validation.js';
import { notImplemented } from '../middleware/errors.js';

export function makeRouter(module, handlers={}) {
  const router=Router();
  for (const [id,op] of Object.entries(operations)) {
    if (op.module!==module) continue;
    const path=op.path.replace(/\{([^}]+)\}/g,':$1');
    const handler=handlers[id];
    if (!handler) {router[op.method.toLowerCase()](path,notImplemented(id));continue;}
    const guards=[];
    if (!['GET','HEAD'].includes(op.method)) guards.push(requireTrustedOrigin);
    if (!op.roles.includes('PUBLIC')) guards.push(requireAuth,requireRoles(op.roles));
    router[op.method.toLowerCase()](path,...guards,validateRequest(id),(req,res,next)=>Promise.resolve().then(()=>handler(req,res,next)).catch(next));
  }
  for (const id of Object.keys(handlers)) {
    if (operations[id]?.module!==module) throw new Error('Handler does not belong to module: '+id);
  }
  return router;
}
