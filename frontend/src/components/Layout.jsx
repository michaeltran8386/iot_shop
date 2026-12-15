import { Suspense, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { useGet } from "../lib/data.js";
import { datetime } from "../lib/format.js";
import { swing } from "../lib/motion.js";
import { Badge } from "./Motion.jsx";
import { Loading } from "./States.jsx";
import { Toasts } from "./Toast.jsx";

function Bell() {
  const [open, setOpen] = useState(false);
  const go = useNavigate();
  const ref = useRef(null);
  const { data, reload } = useGet("/me/notifications", ["notifications"]);
  const unread = data?.unread ?? 0;
  const before = useRef(unread);
  useEffect(() => {
    if (unread > before.current) swing(ref.current);
    before.current = unread;
  }, [unread]);
  const pick = async (n) => {
    if (!n.read_at) await api.post(`/me/notifications/${n.id}/read`).then(reload, () => {});
    setOpen(false);
    if (n.link) go(n.link);
  };
  return (
    <div className="bell">
      <button ref={ref} type="button" className="icon" data-motion="bell" aria-expanded={open} aria-label={`Thông báo, ${unread} chưa đọc`} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2.2 2.2 0 0 0 4 0" /></svg>
        {unread ? <b>{unread}</b> : null}
      </button>
      {open && (
        <ul className="pop">
          {data?.items.map((n) => (
            <li key={n.id} className={n.read_at ? "" : "new"}>
              <button type="button" onClick={() => pick(n)}><strong>{n.title}</strong><span>{n.body}</span><small>{datetime(n.created_at)}</small></button>
            </li>
          ))}
          {!data?.items.length && <li className="muted pad">Chưa có thông báo nào dành cho bạn.</li>}
        </ul>
      )}
    </div>
  );
}
const Icon = ({ d }) => (d ? <svg viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg> : null);
/**
 * shell (ux-access.json, chosen per role in the blueprint): sidebar · rail · inbox · cockpit · topnav · tabbar.
 * Phones: ≤ 5 menu items in a frame other than sidebar/topnav → a bottom tab bar; otherwise a drawer.
 * count: { "S-07": 3 } — a number badge on a menu item (cart, favourites); flyTo() aims at the item marked target.
 */
export function Layout({ nav, shell = "sidebar", count = undefined }) {
  const { user, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const bottom = !["sidebar", "topnav"].includes(shell) && nav.length <= 5;
  const short = ["rail", "inbox"].includes(shell) || bottom;
  return (
    <div className="shell" data-shell={shell} data-bottom={bottom || undefined}>
      <a className="skip" href="#main">Tới nội dung chính</a>
      <header className="top">
        <button type="button" className="icon menu" aria-expanded={open} aria-label="Menu" onClick={() => setOpen(!open)}>☰</button>
        <strong className="brand">{document.title}</strong>
        <span className="grow" />
        <Bell />
        <span className="who"><b>{user.full_name}</b><small>{user.role}</small></span>
        {user.id && <button type="button" className="btn quiet" onClick={signOut}>Đăng xuất</button>}
      </header>
      <nav className={`side${open ? " open" : ""}`} aria-label="Menu chính">
        {nav.map((n) => (
          <NavLink key={n.id} to={n.path} title={short ? n.name : undefined} data-fly-target={n.target || undefined} onClick={() => setOpen(false)}>
            <Icon d={n.icon} />
            <span>{short ? (n.short ?? n.name) : n.name}</span>
            {n.target && <Badge n={count?.[n.id]} label={`${count?.[n.id] ?? 0} mục`} />}
          </NavLink>
        ))}
      </nav>
      <div className="content" id="main"><Suspense fallback={<Loading />}><Outlet /></Suspense></div>
      <Toasts />
    </div>
  );
}
