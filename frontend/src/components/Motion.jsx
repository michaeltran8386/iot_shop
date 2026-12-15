// React side of lib/motion.js: numbers that count up, lists that glide when they reorder, a badge that bumps.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { BASE, SLOW, bump, reduced } from "../lib/motion.js";

/** KPI numbers count up the first time they show (and when they change); the final value is always the text */
export function CountUp({ value, format = (v) => new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 }).format(v) }) {
  const [shown, setShown] = useState(reduced() || typeof value !== "number" ? value : 0);
  const from = useRef(0);
  useEffect(() => {
    if (typeof value !== "number" || reduced()) return setShown(value);
    const start = performance.now();
    const a = from.current;
    const d = SLOW() * 2;
    let id = requestAnimationFrame(function step(t) {
      const k = Math.min(1, (t - start) / d);
      setShown(a + (value - a) * (1 - (1 - k) ** 3));
      if (k < 1) id = requestAnimationFrame(step);
      else from.current = value;
    });
    document.documentElement.dataset.motionCount = String(Number(document.documentElement.dataset.motionCount ?? 0) + 1);
    return () => cancelAnimationFrame(id);
  }, [value]);
  return <span className="num" role="status" aria-label={typeof value === "number" ? format(value) : undefined}>{typeof shown === "number" ? format(Number.isInteger(value) ? Math.round(shown) : Math.round(shown * 10) / 10) : (shown ?? "—")}</span>;
}

/** FLIP: children with data-flip="<key>" glide from their old place when sort/filter/delete moves them */
export function useFlip(ref, deps) {
  const last = useRef(new Map());
  const depsKey = Array.isArray(deps) ? deps.join("|") : String(deps ?? "");
  useLayoutEffect(() => {
    void depsKey;
    const box = ref.current;
    if (!box) return;
    const now = new Map();
    let moved = 0;
    for (const el of box.querySelectorAll("[data-flip]")) {
      const r = el.getBoundingClientRect();
      now.set(el.dataset.flip, r);
      const old = last.current.get(el.dataset.flip);
      if (!old || reduced() || !el.animate) continue;
      const dx = old.left - r.left;
      const dy = old.top - r.top;
      if (Math.abs(dx) + Math.abs(dy) < 2) continue;
      moved++;
      el.animate([{ transform: `translate(${dx}px,${dy}px)` }, { transform: "translate(0,0)" }], { duration: BASE(), easing: "cubic-bezier(.2,0,0,1)" });
    }
    if (moved) {
      const d = document.documentElement.dataset;
      d.motionCount = String(Number(d.motionCount ?? 0) + 1);
      d.motionLast = "flip";
    }
    last.current = now;
  }, [ref, depsKey]);
}

/** a number badge that bumps when it grows (cart, unread) */
export function Badge({ n, label }) {
  const ref = useRef(null);
  const prev = useRef(n);
  useEffect(() => {
    if (n > prev.current) bump(ref.current);
    prev.current = n;
  }, [n]);
  return n ? <b ref={ref} className="badge-n" role="status" aria-label={label}>{n}</b> : null;
}
