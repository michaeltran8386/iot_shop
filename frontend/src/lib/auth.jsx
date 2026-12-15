import { createContext, useContext, useEffect, useState } from "react";
import access from "../ux-access.json";
import { api, token } from "./api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);
export function AuthProvider({ children }) {
  const [me, setMe] = useState({ user: null, can: {} });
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
  return <Ctx.Provider value={{ user: me.user, ready, can, setMe, signIn, signOut }}>{children}</Ctx.Provider>;
}
