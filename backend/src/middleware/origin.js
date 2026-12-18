/** Same-origin browser mutations. Postman must supply the configured Origin too. */
export function requireTrustedOrigin(req,res,next) {
  const allowed=process.env.APP_ORIGIN || 'http://localhost:5173';
  if (req.get('origin')!==allowed) return res.status(403).json({code:'ORIGIN_FORBIDDEN',message:'Nguồn yêu cầu không hợp lệ'});
  return next();
}
