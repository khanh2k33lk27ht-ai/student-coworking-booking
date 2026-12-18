import { AppError } from '../http/respond.js';
export function notImplemented(operationId) {
  return (_req,res)=>res.status(501).json({code:'NOT_IMPLEMENTED',message:'Nghiệp vụ chưa triển khai',details:{operationId}});
}
export function notFound(_req,res){return res.status(404).json({code:'NOT_FOUND',message:'API không tồn tại'});}
export function errorHandler(err,_req,res,next) {
  if (res.headersSent) return next(err);
  if (err.type==='entity.parse.failed') return res.status(400).json({code:'INVALID_JSON',message:'JSON không hợp lệ'});
  if (err instanceof AppError) return res.status(err.status).json({code:err.code,message:err.message,...(err.details===undefined?{}:{details:err.details})});
  if (err.type==='entity.too.large') return res.status(400).json({code:'INVALID_INPUT',message:'Payload quá lớn'});
  console.error('Unhandled request error:',err.code || err.name);
  return res.status(500).json({code:'INTERNAL_ERROR',message:'Có lỗi hệ thống'});
}
