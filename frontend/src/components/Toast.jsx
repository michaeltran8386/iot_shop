import { useEffect, useState } from "react";
/** toast("Đã lưu") from anywhere; toast(error) shows its message; toast("Đã xóa", { undo: () => … }) adds a "Hoàn tác" button for 5 s
 * @param {string|Error} m
 * @param {{undo?: () => void}} [opts]
 */
export const toast = (m, opts = {}) => {
  const { undo } = opts;
  window.dispatchEvent(new CustomEvent("toast", { detail: m instanceof Error ? { text: m.message, bad: true } : { text: m, undo } }));
};
export function Toasts() {
  const [items, set] = useState([]);
  useEffect(() => {
    const on = (e) => {
      const t = { ...e.detail, id: crypto.randomUUID() };
      set((x) => [...x, t]);
      setTimeout(() => set((x) => x.filter((y) => y.id !== t.id)), 5000);
    };
    window.addEventListener("toast", on);
    return () => window.removeEventListener("toast", on);
  }, []);
  const undo = (t) => {
    t.undo();
    set((x) => x.filter((y) => y.id !== t.id));
  };
  return (
    <div className="toasts" role="status">
      {items.map((t) => <p key={t.id} className={t.bad ? "bad" : ""}><span>{t.text}</span>{t.undo && <button type="button" onClick={() => undo(t)}>Hoàn tác</button>}</p>)}
    </div>
  );
}
