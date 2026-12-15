// Motion that answers a user's action (Web Animations API, nothing to install). Rules every function keeps:
// transform/opacity only · 150–300 ms (the --motion-* tokens) · never blocks a click · nothing moves when the user asked
// for less motion — the words on screen (toast, label, counter) always carry the meaning, motion only shows where it went.
// --motion-personality (design tokens): snappy = small overshoot · calm = soft ease · fade = opacity only (healthcare).
const css = () => getComputedStyle(document.documentElement);
export const reduced = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const ms = (name, fallback) => {
  const v = css().getPropertyValue(`--motion-${name}`).trim();
  const n = parseFloat(v);
  return !v || Number.isNaN(n) ? fallback : v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : n;
};
const personality = () => css().getPropertyValue("--motion-personality").trim() || "calm";
const fadeOnly = () => personality() === "fade";
const ease = (kind) => (kind === "pop" && personality() === "snappy" ? "cubic-bezier(.34,1.56,.64,1)" : css().getPropertyValue(`--motion-ease-${kind === "exit" ? "exit" : "standard"}`).trim() || "cubic-bezier(.2,0,0,1)");
export const FAST = () => Math.min(300, Math.max(150, ms("duration-fast", 150)));
export const BASE = () => Math.min(300, Math.max(150, ms("duration-base", 200)));
export const SLOW = () => Math.min(300, Math.max(150, ms("duration-slow", 280)));
/** walk.mjs counts motions per page: data-motion-count on <html> */
const seen = (what) => {
  const d = document.documentElement.dataset;
  d.motionCount = String(Number(d.motionCount ?? 0) + 1);
  d.motionLast = what;
};
function play(el, frames, opt, what) {
  if (!el?.animate || reduced()) return Promise.resolve();
  if (fadeOnly()) frames = frames.map((f) => ({ offset: f.offset, opacity: f.opacity ?? 1 }));
  seen(what);
  return el.animate(frames, { duration: BASE(), easing: ease(), ...opt }).finished.catch(() => {});
}

/** add to cart / favourite: a small copy flies on a curve into the target (default [data-fly-target]), whose badge bumps */
export function flyTo(from, target = document.querySelector("[data-fly-target]")) {
  if (!from || !target) return Promise.resolve();
  if (reduced() || fadeOnly()) return bump(target);
  const a = from.getBoundingClientRect();
  const b = target.getBoundingClientRect();
  const dot = document.createElement("span");
  dot.className = "fly";
  dot.setAttribute("aria-hidden", "true");
  Object.assign(dot.style, { left: `${a.left + a.width / 2 - 14}px`, top: `${a.top + a.height / 2 - 14}px` });
  document.body.append(dot);
  const dx = b.left + b.width / 2 - (a.left + a.width / 2);
  const dy = b.top + b.height / 2 - (a.top + a.height / 2);
  const arc = Math.min(-60, dy / 2 - 80);
  return play(dot, [
    { transform: "translate(0,0) scale(1)", opacity: 1 },
    { offset: 0.5, transform: `translate(${dx * 0.5}px,${arc}px) scale(.8)`, opacity: 1 },
    { transform: `translate(${dx}px,${dy}px) scale(.3)`, opacity: 0.6 },
  ], { duration: SLOW(), easing: "cubic-bezier(.5,0,.5,1)" }, "fly").then(() => {
    dot.remove();
    return bump(target);
  });
}
/** a badge or icon says "+1" */
export const bump = (el) => play(el, [{ transform: "scale(1)" }, { offset: 0.4, transform: "scale(1.25)" }, { transform: "scale(1)" }], { duration: FAST(), easing: ease("pop") }, "bump");
/** a row leaves (delete): fades and folds, the rows below then slide up (useFlip) */
export const collapse = (el) => play(el, [{ opacity: 1, transform: "scaleY(1)" }, { opacity: 0, transform: "scaleY(.4) translateX(16px)" }], { duration: BASE(), easing: ease("exit"), fill: "forwards" }, "collapse");
/** approve → right, reject → left; the next card then rises (rise) */
export const slideOut = (el, dir = 1) => play(el, [{ opacity: 1, transform: "translateX(0)" }, { opacity: 0, transform: `translateX(${dir * 48}px)` }], { duration: BASE(), easing: ease("exit"), fill: "forwards" }, dir > 0 ? "approve" : "reject");
export const rise = (el) => play(el, [{ opacity: 0, transform: "translateY(12px)" }, { opacity: 1, transform: "translateY(0)" }], { duration: BASE() }, "rise");
/** wrong input: the field shakes and gets the focus (the focus moves even when motion is off) */
export function shake(el) {
  const input = el?.matches?.("input,select,textarea") ? el : el?.querySelector?.("input,select,textarea");
  input?.focus({ preventScroll: false });
  return play(el, [0, -6, 6, -4, 4, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: SLOW(), easing: "linear" }, "shake");
}
/** status chip changed: the new colour fades in over the old one */
export const changed = (el) => play(el, [{ opacity: 0.35, transform: "scale(.92)" }, { opacity: 1, transform: "scale(1)" }], { duration: BASE(), easing: ease("pop") }, "status");
/** the bell swings when a new notification arrives */
export const swing = (el) => play(el, [0, 14, -10, 6, 0].map((r) => ({ transform: `rotate(${r}deg)` })), { duration: SLOW(), easing: "ease-out" }, "bell");
/** slot picked: a fill spreads from the click point */
export function ripple(el, e) {
  if (!el || reduced()) return Promise.resolve();
  const r = el.getBoundingClientRect();
  const dot = document.createElement("span");
  dot.className = "ripple";
  dot.setAttribute("aria-hidden", "true");
  const size = Math.max(r.width, r.height) * 2;
  Object.assign(dot.style, { width: `${size}px`, height: `${size}px`, left: `${(e?.clientX ?? r.left + r.width / 2) - r.left - size / 2}px`, top: `${(e?.clientY ?? r.top + r.height / 2) - r.top - size / 2}px` });
  el.append(dot);
  return play(dot, [{ transform: "scale(0)", opacity: 0.35 }, { transform: "scale(1)", opacity: 0 }], { duration: SLOW() }, "ripple").then(() => dot.remove());
}
/** open a detail: the picked row and the detail header share one view transition (where the browser has it) */
export function openWith(el, go) {
  if (!document.startViewTransition || reduced()) return go();
  if (el) el.style.viewTransitionName = "picked";
  seen("open");
  const t = document.startViewTransition(() => new Promise((done) => {
    if (el) el.style.viewTransitionName = "";
    go();
    requestAnimationFrame(() => requestAnimationFrame(done));
  }));
  return t.finished.catch(() => {});
}
/** the one moment at the end of the main task (blueprint motion.signature): stamp · finish · pulse · ribbon · lightup */
export function moment({ kind = "pulse", text = "", icon = "" } = {}) {
  if (reduced()) return Promise.resolve();
  const box = document.createElement("div");
  box.className = `moment moment-${kind}`;
  box.setAttribute("aria-hidden", "true");
  box.innerHTML = kind === "finish" ? `<i class="tape"></i><b class="runner">${icon || "🏁"}</b>` : kind === "stamp" ? `<b class="stamp">${text}</b>` : kind === "ribbon" ? `<b class="ribbon">${text}</b>` : kind === "lightup" ? `<b class="stars">${"<i></i>".repeat(5)}</b><b class="label">${text}</b>` : `<i class="ring"></i><b class="check">✓</b>`;
  document.body.append(box);
  const t = SLOW();
  const steps = {
    stamp: [[".stamp", [{ opacity: 0, transform: "rotate(-12deg) scale(1.8)" }, { opacity: 1, transform: "rotate(-12deg) scale(1)" }], { duration: t, easing: ease("pop") }]],
    finish: [[".runner", [{ transform: "translateX(-46vw)" }, { transform: "translateX(6vw)" }], { duration: t * 2.2, easing: "cubic-bezier(.3,0,.2,1)" }], [".tape", [{ transform: "scaleX(1)", opacity: 1 }, { transform: "scaleX(1.15)", opacity: 0 }], { duration: t, delay: t * 1.6 }]],
    ribbon: [[".ribbon", [{ transform: "translateX(-60vw) skewX(-12deg)" }, { transform: "translateX(0) skewX(-12deg)" }], { duration: t * 1.3, easing: ease("pop") }]],
    lightup: [[".stars i", [{ opacity: 0.15, transform: "scale(.6)" }, { opacity: 1, transform: "scale(1)" }], { duration: t, easing: ease("pop") }, true], [".label", [{ opacity: 0 }, { opacity: 1 }], { duration: t, delay: t }]],
    pulse: [[".ring", [{ transform: "scale(.4)", opacity: 0.6 }, { transform: "scale(1.6)", opacity: 0 }], { duration: t * 2 }], [".check", [{ opacity: 0, transform: "scale(.6)" }, { opacity: 1, transform: "scale(1)" }], { duration: t }]],
  }[kind] ?? [];
  seen(`moment:${kind}`);
  const runs = steps.flatMap(([sel, frames, opt, each]) => [...box.querySelectorAll(sel)].map((el, i) => el.animate(frames, { fill: "both", easing: ease(), ...opt, delay: (opt.delay ?? 0) + (each ? i * 70 : 0) }).finished));
  return Promise.all(runs)
    .then(() => box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: t, delay: 500, fill: "forwards" }).finished)
    .catch(() => {})
    .finally(() => box.remove());
}
