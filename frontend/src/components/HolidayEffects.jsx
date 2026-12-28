// Lightweight GPU-friendly canvas particle renderer for seasonal themes.
// Uses contrast-tuned halos so snowflakes, blossoms, and sparkles stay clearly visible on both light and dark surfaces.
import { useEffect, useRef } from "react";
import { reduced } from "../lib/motion.js";

/**
 * @typedef {{
 *   x: number,
 *   y: number,
 *   vx: number,
 *   vy: number,
 *   size: number,
 *   rot: number,
 *   vr: number,
 *   alpha: number,
 *   phase: number,
 *   tone: number
 * }} Particle
 */

const PALETTES = {
  blossom: ["#f59e0b", "#fbbf24", "#f43f5e", "#e11d48"],
  snow: ["#ffffff", "#e0f2fe", "#bae6fd", "#ffffff"],
  sun: ["#0284c7", "#f59e0b", "#38bdf8", "#fbbf24"],
  lantern: ["#f59e0b", "#ef4444", "#fbbf24", "#6366f1"],
  spooky: ["#4c1d95", "#ea580c", "#7c3aed", "#f97316"],
  petal: ["#d97706", "#eab308", "#2563eb", "#f59e0b"],
  star: ["#eab308", "#dc2626", "#f59e0b", "#be123c"],
};

function drawBlossom(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.beginPath();
    ctx.ellipse(0, p.size * 0.52, p.size * 0.28, p.size * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#fef08a";
  ctx.beginPath();
  ctx.arc(0, 0, p.size * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSnowflake(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  if (p.tone % 3 === 0) {
    // Crisp winter snow dot with cool cyan rim so it stays visible on light canvases too
    ctx.fillStyle = "rgba(14, 116, 144, 0.25)";
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.42, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.strokeStyle = "rgba(2, 132, 199, 0.36)";
    ctx.lineWidth = 2.6;
    ctx.lineCap = "round";
    const r = p.size;
    for (let i = 0; i < 3; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
    }
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 3; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(-r, 0);
      ctx.lineTo(r, 0);
      ctx.stroke();
    }
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawBatOrWisp(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.sin(p.phase) * 0.14);
  if (p.tone % 2 === 0) {
    const s = p.size * 1.15;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.2);
    ctx.quadraticCurveTo(-s * 0.55, -s * 0.45, -s, s * 0.1);
    ctx.quadraticCurveTo(-s * 0.45, s * 0.05, -s * 0.2, s * 0.35);
    ctx.lineTo(0, s * 0.45);
    ctx.lineTo(s * 0.2, s * 0.35);
    ctx.quadraticCurveTo(s * 0.45, s * 0.05, s, s * 0.1);
    ctx.quadraticCurveTo(s * 0.55, -s * 0.45, 0, s * 0.2);
    ctx.fill();
  } else {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, p.size * 0.45, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawStar(ctx, p, color, points = 5) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  const outer = p.size;
  const inner = p.size * 0.44;
  for (let i = 0; i < points * 2; i++) {
    const rad = i % 2 === 0 ? outer : inner;
    const ang = (i * Math.PI) / points - Math.PI / 2;
    if (i === 0) ctx.moveTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
    else ctx.lineTo(Math.cos(ang) * rad, Math.sin(ang) * rad);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawLantern(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.tone % 2 === 0) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(0, 0, p.size * 0.55, p.size * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#78350f";
    ctx.fillRect(-p.size * 0.28, -p.size * 0.78, p.size * 0.56, 2);
    ctx.fillRect(-p.size * 0.28, p.size * 0.66, p.size * 0.56, 2);
  } else {
    drawStar(ctx, { ...p, x: 0, y: 0, size: p.size * 0.68 }, color, 4);
  }
  ctx.restore();
}

function drawPetal(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, p.size * 0.34, p.size * 0.76, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSunBubble(ctx, p, color) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.5;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(0, 0, p.size * 0.58, 0, Math.PI * 2);
  ctx.globalAlpha *= 0.35;
  ctx.fill();
  ctx.globalAlpha *= 2.2;
  ctx.stroke();
  ctx.restore();
}

/**
 * @param {{ kind?: string, variant?: "portal" | "workspace", muted?: boolean }} props
 */
export function HolidayEffects({ kind = "none", variant = "portal", muted = false }) {
  const canvasRef = useRef(/** @type {HTMLCanvasElement | null} */ (null));

  useEffect(() => {
    if (muted || !kind || kind === "none" || reduced()) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const palette = PALETTES[kind] ?? PALETTES.star;
    const count = variant === "portal" ? 18 : 11;
    const riseUp = kind === "lantern" || kind === "sun";
    let w = window.innerWidth;
    let h = window.innerHeight;

    const syncSize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    syncSize();

    /** @type {Particle[]} */
    const particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * (kind === "spooky" ? 24 : 16),
      vy: (riseUp ? -1 : 1) * (18 + Math.random() * 26),
      size: (variant === "portal" ? 6 : 5) + Math.random() * 4.5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 1.1,
      alpha: (variant === "portal" ? 0.65 : 0.55) + Math.random() * 0.3,
      phase: i * 0.7 + Math.random() * Math.PI,
      tone: i % palette.length,
    }));

    let raf = 0;
    let last = performance.now();

    const frame = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      ctx.clearRect(0, 0, w, h);

      for (const p of particles) {
        p.phase += dt * 1.4;
        p.x += (p.vx + Math.sin(p.phase) * 11) * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;

        if (riseUp && p.y < -24) {
          p.y = h + 20;
          p.x = Math.random() * w;
        } else if (!riseUp && p.y > h + 24) {
          p.y = -20;
          p.x = Math.random() * w;
        }
        if (p.x < -24) p.x = w + 20;
        if (p.x > w + 24) p.x = -20;

        ctx.globalAlpha = p.alpha;
        const color = palette[p.tone];
        if (kind === "blossom") drawBlossom(ctx, p, color);
        else if (kind === "snow") drawSnowflake(ctx, p, color);
        else if (kind === "spooky") drawBatOrWisp(ctx, p, color);
        else if (kind === "lantern") drawLantern(ctx, p, color);
        else if (kind === "sun") drawSunBubble(ctx, p, color);
        else if (kind === "petal") drawPetal(ctx, p, color);
        else drawStar(ctx, p, color, 5);
      }
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(frame);
    };

    raf = requestAnimationFrame(frame);
    window.addEventListener("resize", syncSize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", syncSize);
    };
  }, [kind, variant, muted]);

  if (muted || !kind || kind === "none" || reduced()) return null;
  return <canvas ref={canvasRef} className={`holiday-effects-canvas ${variant === "workspace" ? "is-workspace" : ""}`} />;
}
