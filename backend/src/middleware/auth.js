/** TV1: implement session-cookie JWT and load a fresh user from database.
 * req.user must be {id, role, isActive}; do not trust client-supplied identity.
 * Default fails closed until TV1 implements it.
 */
export function requireAuth(_req,res) {
  return res.status(501).json({code:'AUTH_NOT_IMPLEMENTED',message:'Xác thực chưa triển khai'});
}
export const requireRoles=(roles)=>(req,res,next)=>{
  if (!req.user || !req.user.isActive) return res.status(401).json({code:'UNAUTHENTICATED',message:'Cần đăng nhập'});
  if (!roles.includes(req.user.role)) return res.status(403).json({code:'FORBIDDEN',message:'Không có quyền'});
  return next();
};
