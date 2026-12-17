// Checks a Google ID token (the `credential` of Google Identity Services) without any extra package.
// Only a token signed by Google, made for OUR client id, not expired and with a confirmed email is accepted.
import { createPublicKey, verify } from "node:crypto";
import { HttpError } from "./errors.js";

const KEYS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const ISSUERS = ["https://accounts.google.com", "accounts.google.com"];
export const FPT_DOMAIN = "fpt.edu.vn";
export const googleClientId = () => process.env.GOOGLE_CLIENT_ID?.trim() || "";

let keys = new Map();
let freshUntil = 0;
let lastTry = 0;
async function googleKey(kid) {
  const now = Date.now();
  // Google rotates its keys: ask again when ours are old, or when a key is unknown (at most every 30 s)
  if (now > freshUntil || (!keys.has(kid) && now - lastTry > 30e3)) {
    lastTry = now;
    try {
      const r = await fetch(KEYS_URL, { signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const body = /** @type {{keys: any[]}} */ (await r.json());
      keys = new Map(body.keys.map((k) => [k.kid, createPublicKey({ key: k, format: "jwk" })]));
      freshUntil = now + 3600e3;
    } catch (e) {
      console.error("[google] không tải được khóa công khai:", e.message);
      if (!keys.has(kid)) throw new HttpError(503, "Chưa kết nối được tới Google, vui lòng thử lại sau ít phút");
    }
  }
  return keys.get(kid);
}

const bad = () => new HttpError(401, "Phiên đăng nhập Google không hợp lệ hoặc đã hết hạn, vui lòng thử lại");
const part = (s) => {
  try {
    const o = JSON.parse(Buffer.from(String(s), "base64url").toString("utf8"));
    if (o && typeof o === "object") return o;
  } catch {
    // falls through: not a token
  }
  throw bad();
};

/**
 * @param {unknown} credential
 * @returns {Promise<{sub: string, email: string, name: string, isFpt: boolean}>}
 */
export async function verifyGoogleToken(credential) {
  const clientId = googleClientId();
  if (!clientId) throw new HttpError(503, "Đăng nhập Google chưa được cấu hình trên máy chủ");
  if (typeof credential !== "string" || credential.length > 8192) throw bad();
  const bits = credential.split(".");
  if (bits.length !== 3) throw bad();
  const head = part(bits[0]);
  if (head.alg !== "RS256" || typeof head.kid !== "string") throw bad();
  const key = await googleKey(head.kid);
  if (!key || !verify("RSA-SHA256", Buffer.from(`${bits[0]}.${bits[1]}`), key, Buffer.from(bits[2], "base64url"))) throw bad();

  const p = part(bits[1]);
  const now = Date.now() / 1000;
  const skew = 60;
  if (!ISSUERS.includes(p.iss) || p.aud !== clientId || typeof p.exp !== "number" || p.exp + skew < now || typeof p.iat !== "number" || p.iat - skew > now) throw bad();
  const email = String(p.email ?? "").trim().toLowerCase();
  if (!p.sub || !email || p.email_verified !== true) throw bad();

  // Google vouches for the owner of a Gmail address or of a school (Workspace) address, not for other mails typed into a Google account
  const isFpt = p.hd === FPT_DOMAIN && email.endsWith(`@${FPT_DOMAIN}`);
  if (!isFpt && !email.endsWith("@gmail.com")) throw new HttpError(403, "Chỉ đăng nhập được bằng mail FPT (@fpt.edu.vn) hoặc Gmail cá nhân");
  return { sub: String(p.sub), email, name: String(p.name ?? "").normalize("NFC").trim().slice(0, 80), isFpt };
}
