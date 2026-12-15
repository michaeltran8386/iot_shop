import { useEffect, useRef } from "react";
import { tone } from "../lib/format.js";
import { changed } from "../lib/motion.js";
/** a status word in its colour; when the value changes the new colour fades in (not on the first draw) */
export function Chip({ children, as = "span" }) {
  const ref = useRef(null);
  const before = useRef(children);
  useEffect(() => {
    if (before.current !== children) changed(ref.current);
    before.current = children;
  }, [children]);
  return <span ref={ref} className={`chip ${as ?? tone(children)}`}>{children}</span>;
}
