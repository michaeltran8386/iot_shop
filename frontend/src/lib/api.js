// One place for every call: token, JSON, readable errors (error.fields → message per input).
const KEY = "session";
/** keep = "remember me": localStorage; otherwise the login ends with the browser tab */
export const token = {
  get: () => sessionStorage.getItem(KEY) ?? localStorage.getItem(KEY),
  set: (t, keep = true) => {
    sessionStorage.removeItem(KEY);
    localStorage.removeItem(KEY);
    if (t) (keep ? localStorage : sessionStorage).setItem(KEY, t);
  },
};
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? (status ? `Lỗi ${status}` : "Không kết nối được máy chủ"));
    this.status = status;
    this.fields = body?.fields ?? {};
    /** the whole answer, e.g. code and resolution_options of a 422 hardware conflict */
    this.data = body ?? {};
  }
}
const auth = () => (token.get() ? { authorization: `Bearer ${token.get()}` } : {});
async function send(path, init) {
  let r;
  try {
    r = await fetch(`/api${path}`, init);
  } catch {
    throw new ApiError(0);
  }
  const body = await r.json().catch(() => null);
  if (r.status === 401 && token.get() && !path.startsWith("/auth/login")) {
    token.set(null);
    window.dispatchEvent(new Event("session-ended"));
  }
  if (!r.ok) throw new ApiError(r.status, body);
  return body;
}
const withBody = (method) => (path, body) => send(path, { method, headers: { "content-type": "application/json", ...auth() }, body: JSON.stringify(body ?? {}) });
export const api = {
  get: (path) => send(path, { headers: auth() }),
  post: withBody("POST"),
  put: withBody("PUT"),
  patch: withBody("PATCH"),
  del: (path) => send(path, { method: "DELETE", headers: auth() }),
};
/** table name → address: training_sessions → /training-sessions */
export const pathOf = (table) => `/${table.replace(/_/g, "-")}`;
export function query(o) {
  const q = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== "" && v !== null && v !== undefined)).toString();
  return q ? `?${q}` : "";
}
export const upload = (file) => send("/uploads", { method: "POST", headers: { "content-type": file.type || "application/octet-stream", ...auth() }, body: file });
export async function download(path, name) {
  const r = await fetch(`/api${path}`, { headers: auth() });
  if (!r.ok) throw new ApiError(r.status, await r.json().catch(() => null));
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await r.blob()), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
