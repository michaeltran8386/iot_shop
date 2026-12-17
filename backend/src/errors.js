export class HttpError extends Error {
  /** @param {number} status @param {string} message what the user reads @param {Record<string,string>} [fields] message per input */
  constructor(status, message, fields) {
    super(message);
    this.status = status;
    this.fields = fields;
    /** @type {string | undefined} a name the screens can act on */
    this.code = undefined;
  }
}
/** async route → errors reach the one error handler */
export const h = (fn) => (req, res, next) => Promise.resolve().then(() => fn(req, res, next)).catch(next);
// four arguments on purpose: that is how Express recognises an error handler
export function errorHandler(err, req, res, _next) {
  const status = err.status ?? (err.type === "entity.parse.failed" ? 400 : err.type === "entity.too.large" ? 413 : 500);
  if (status >= 500) console.error(`${req.method} ${req.path}`, err);
  res.status(status).json({ error: status >= 500 && !(err instanceof HttpError) ? "Máy chủ gặp lỗi, vui lòng thử lại" : err.message, ...(err.fields ? { fields: err.fields } : {}), ...(err instanceof HttpError && err.code ? { code: err.code } : {}) });
}
