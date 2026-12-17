import { createContext, useContext, useEffect, useState } from "react";
import access from "../ux-access.json";
import { api, token } from "./api.js";

/** where a student without a MSSV is sent (BR-17) */
export const STUDENT_CODE_PATH = access.screens["S-13"].path;
const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [me, setMe] = useState(/** @type {{user: any, can: any, student?: any}} */ ({ user: null, can: {} }));
  const known = !!token.get() || access.accounts?.mode === "none";
  const [ready, setReady] = useState(!known);
  useEffect(() => {
    if (known) api.get("/auth/me").then(setMe, () => {}).finally(() => setReady(true));
    const end = () => setMe({ user: null, can: {} });
    window.addEventListener("session-ended", end);
    return () => window.removeEventListener("session-ended", end);
  }, [known]);
  const signIn = (r, keep = true) => {
    token.set(r.token, keep);
    setMe(r);
  };
  const signOut = async () => {
    await api.post("/auth/logout").catch(() => {});
    token.set(null);
    setMe({ user: null, can: {} });
  };
  /** can("create", "horses"): show a button only to those who may use it */
  const can = (action, table) => !!me.can[table]?.includes(action);
  /** MSSV and duplicate report of the student: { student_code, source, suggested_code, claim } */
  const setStudent = (student) => setMe((o) => ({ ...o, student }));
  return <Ctx.Provider value={{ user: me.user, student: me.student ?? null, setStudent, ready, can, setMe, signIn, signOut }}>{children}</Ctx.Provider>;
}
