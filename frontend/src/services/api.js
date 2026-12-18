import { resolveOperation } from '../../../contracts/routes.js';
/** Unified operation-based client. Returns full envelope, including meta for list APIs.
 * Body and query fields follow contracts/openapi.json. Browser attaches session cookie.
 */
export async function request(operationId,{path={},query={},body,signal}={}) {
 const op=resolveOperation(operationId,path,query);
 if (op.bodyRequired && body===undefined) throw new Error('Missing request body: '+operationId);
 if (!op.bodyRequired && body!==undefined) throw new Error('Unexpected request body: '+operationId);
 const res=await fetch('/api/v1'+op.path,{
   method:op.method,credentials:'same-origin',signal,
   ...(body===undefined?{}:{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
 });
 const payload=await res.json().catch(()=>null);
 if (!res.ok) {
   const err=new Error(payload?.message || 'Yêu cầu thất bại');err.status=res.status;err.code=payload?.code;err.details=payload?.details;throw err;
 }
 if (!payload || !Object.hasOwn(payload,'data')) throw new Error('Response không theo contract');
 return payload;
}
