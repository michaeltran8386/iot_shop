import { useEffect, useRef } from "react";
/** native <dialog>: focus stays inside, Esc closes */
export function Modal({ title, onClose, children, wide = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    d.showModal();
    return () => d.close();
  }, []);
  const cancel = (e) => {
    e.preventDefault();
    onClose();
  };
  return (
    <dialog ref={ref} className={`modal${wide ? " wide" : ""}`} aria-label={title} onCancel={cancel}>
      <header><h2>{title}</h2><button type="button" className="icon" aria-label="Đóng" onClick={onClose}>×</button></header>
      {children}
    </dialog>
  );
}
