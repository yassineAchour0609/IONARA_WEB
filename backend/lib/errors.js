class ApiError extends Error {
  constructor(status, code, field) { super(code); this.status = status; this.code = code; if (field) this.field = field; }
}
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
module.exports = { ApiError, asyncRoute };
