// Pure geometry helpers shared by the seasonal emblems, hero scenes and canvas particles.
import { useId } from "react";

const r2 = (n) => Math.round(n * 100) / 100;

/** Gradient ids must be unique per rendered SVG, otherwise a hidden copy can blank the visible one. */
export function useSvgIds() {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return {
    id: (/** @type {string} */ name) => `hm${uid}${name}`,
    url: (/** @type {string} */ name) => `url(#hm${uid}${name})`,
  };
}

/** Star outline centred on (cx, cy). */
export function starPath(cx, cy, outer, inner = outer * 0.4, points = 5) {
  let d = "";
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const a = (i * Math.PI) / points - Math.PI / 2;
    d += `${i ? "L" : "M"}${r2(cx + Math.cos(a) * rad)} ${r2(cy + Math.sin(a) * rad)}`;
  }
  return `${d}Z`;
}

/** Lower fringe of a pine tier: drooping branch tips from right to left. */
function pineFringe(half, tips) {
  const step = (half * 2) / tips;
  return `q${r2(-step * 0.55)} ${r2(step * 0.42)} ${r2(-step)} 0`.repeat(tips);
}

export function pineTier(cx, top, half, bottom, tips = 5) {
  const h = bottom - top;
  return (
    `M${cx} ${top}Q${r2(cx + half * 0.3)} ${r2(top + h * 0.62)} ${r2(cx + half)} ${bottom}` +
    `${pineFringe(half, tips)}Q${r2(cx - half * 0.3)} ${r2(top + h * 0.62)} ${cx} ${top}Z`
  );
}

export function pineSnow(cx, half, bottom, tips = 5) {
  return `M${r2(cx + half)} ${bottom}${pineFringe(half, tips)}`;
}

/** Notched blossom petal growing upward from the origin, 10 units long. */
export const BLOSSOM_PETAL =
  "M0 0C-3.7-2-5.4-6.4-3-9C-2-10-.7-9.7 0-8.8C.7-9.7 2-10 3-9C5.4-6.4 3.7-2 0 0Z";

/** Bat silhouette centred on the origin, 24 units wide. */
export const BAT =
  "M0-1.6L1.2-3.4L1.7-1.8C3.4-4.4 7.4-5.6 12-4.2C10.2-2.8 9.8-1 10 .8C8.4-.2 6.8 0 5.8 1.6C4.6.6 3 .9 2 2.2L0 4.4L-2 2.2C-3 .9-4.6.6-5.8 1.6C-6.8 0-8.4-.2-10 .8C-9.8-1-10.2-2.8-12-4.2C-7.4-5.6-3.4-4.4-1.7-1.8L-1.2-3.4Z";

export const FIVE = [0, 72, 144, 216, 288];
