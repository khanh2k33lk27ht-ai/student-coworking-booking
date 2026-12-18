export const ok=(res,data,status=200)=>res.status(status).json({data});
export const created=(res,data)=>ok(res,data,201);
export const list=(res,data,{page,limit,total})=>res.json({data,meta:{page,limit,total}});
export class AppError extends Error {
  constructor(status,code,message,details) {super(message);this.status=status;this.code=code;this.details=details;}
}
