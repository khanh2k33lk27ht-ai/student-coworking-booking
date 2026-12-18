import { AppError } from '../../http/respond.js';
// TV7 implements preview/block/release; use shared withTransaction, locks and TV4 transitionBooking.
// Impact is re-checked under lock; if affected IDs change, throw IMPACT_CHANGED 409.
const pending=(func)=>{throw new AppError(501,'NOT_IMPLEMENTED','OperationsService chưa triển khai',{function:func});};
export async function previewMaintenance(input,actor,options={}){return pending('previewMaintenance');}
export async function createMaintenance(input,actor,options={}){return pending('createMaintenance');}
export async function releaseMaintenance(blockId,actor,options={}){return pending('releaseMaintenance');}
