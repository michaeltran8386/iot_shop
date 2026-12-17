// Routes, menu and guard come from ux-access.json (ux.mjs access). One file per screen: src/screens/S-xx.jsx (default export).
import { Suspense, lazy } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout.jsx";
import { Loading } from "./components/States.jsx";
import { STUDENT_CODE_PATH, useAuth } from "./lib/auth.jsx";
import access from "./ux-access.json";

const files = import.meta.glob("./screens/S-*.jsx");
const SCREENS = Object.fromEntries(Object.entries(files).map(([f, load]) => [f.match(/S-\d+/)[0], lazy(/** @type {() => Promise<{default: any}>} */ (load))]));
const isPublic = (id) => (access.public ?? []).includes(id);

function Page({ id }) {
  const Screen = SCREENS[id];
  return Screen ? <Screen /> : (
    <main className="page">
      <h1>{access.screens[id].name}</h1>
      <p className="muted">Màn này chưa được làm: src/screens/{id}.jsx</p>
    </main>
  );
}

export default function App() {
  const { user, student, ready } = useAuth();
  if (!ready) return <Loading />;
  const mine = user ? access.roles[user.role] : null;
  // a new project needs a MSSV first (BR-17); old projects stay open
  const needsCode = Boolean(student && !student.student_code);
  // guestOnly screens (the landing page at "/") are hidden once signed in, so "/" still sends a user to their home
  const open = Object.entries(access.screens).filter(([id, s]) => isPublic(id) && !(user && "guestOnly" in s && s.guestOnly));
  return (
    <Routes>
      {open.map(([id, s]) => <Route key={id} path={s.path} element={<Suspense fallback={<Loading />}><Page id={id} /></Suspense>} />)}
      {mine && (
        <Route element={<Layout nav={mine.nav} shell={mine.shell} />}>
          {mine.screens.filter((id) => !isPublic(id)).flatMap((id) => [
            <Route key={id} path={access.screens[id].path} element={needsCode && id === "S-03" ? <Navigate to={STUDENT_CODE_PATH} replace /> : <Page id={id} />} />,
            <Route key={`${id}:one`} path={`${access.screens[id].path}/:id`} element={<Page id={id} />} />,
          ])}
        </Route>
      )}
      <Route path="*" element={<Navigate to={mine ? (needsCode ? STUDENT_CODE_PATH : mine.home) : (open[0]?.[1].path ?? "/")} replace />} />
    </Routes>
  );
}
