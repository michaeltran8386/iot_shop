// Lightweight GPU-friendly canvas particle renderer for seasonal themes.
// Uses contrast-tuned rims so snowflakes, blossoms, and stars stay clearly visible on both light and dark surfaces.
import { useEffect, useRef } from "react";
import { reduced } from "../lib/motion.js";
import { BAT, BLOSSOM_PETAL } from "./holidayArt.js";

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

// Each shape is painted once into a small off-screen sprite (gradients, veins, highlights) and then only
// stamped per frame, so the richer drawing costs less than re-filling paths 60 times a second.
const SPRITE = 64; // close to the largest size on screen, so fine lines are not shredded by downscaling
const UNITS = 96; // painters draw in a 96-unit box around the origin

/** Radial gradient lit from the top left. */
function lit(ctx, r, stops) {
  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.05, 0, 0, r * 1.15);
  stops.forEach((color, i) => {
    grad.addColorStop(i / (stops.length - 1), color);
  });
  return grad;
}

const paintBlossom = (inner, mid, outer) => (ctx) => {
  const petal = new Path2D(BLOSSOM_PETAL);
  ctx.scale(4.2, 4.2);
  const grad = ctx.createRadialGradient(0, 0, 1, 0, 0, 10);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.5, mid);
  grad.addColorStop(1, outer);
  ctx.strokeStyle = inner;
  ctx.lineWidth = 0.4;
  for (let i = 0; i < 5; i++) {
    ctx.fillStyle = grad;
    ctx.fill(petal);
    ctx.stroke(petal);
    ctx.rotate((Math.PI * 2) / 5);
  }
  for (let i = 0; i < 5; i++) {
    ctx.rotate((Math.PI * 2) / 5);
    ctx.fillStyle = "#b91c1c";
    ctx.fillRect(-0.2, -3.6, 0.4, 3.6);
    ctx.beginPath();
    ctx.arc(0, -3.8, 0.7, 0, Math.PI * 2);
    ctx.fill();
  }
};

const paintPetal = (light, mid, dark) => (ctx) => {
  ctx.fillStyle = lit(ctx, 40, [light, mid, dark]);
  ctx.beginPath();
  ctx.moveTo(0, 38);
  ctx.bezierCurveTo(-34, 20, -34, -24, -6, -36);
  ctx.quadraticCurveTo(0, -28, 6, -37);
  ctx.bezierCurveTo(34, -26, 32, 18, 0, 38);
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.globalAlpha = 0.6;
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, 32);
  ctx.quadraticCurveTo(-8, 4, -4, -24);
  ctx.moveTo(2, 30);
  ctx.quadraticCurveTo(12, 4, 12, -20);
  ctx.stroke();
};

function paintCrystal(ctx) {
  const arms = () => {
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -40);
      for (const [y, len] of [
        [-16, 9],
        [-26, 11],
      ]) {
        ctx.moveTo(-len, y - len * 0.8);
        ctx.lineTo(0, y);
        ctx.lineTo(len, y - len * 0.8);
      }
      ctx.stroke();
    }
  };
  ctx.lineCap = "round";
  // Cool rim first, so white crystals still read on a light canvas
  ctx.strokeStyle = "rgba(14, 116, 168, 0.42)";
  ctx.lineWidth = 7.5;
  arms();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 4.2;
  arms();
}

function paintSnowball(ctx) {
  ctx.fillStyle = "rgba(14, 116, 168, 0.22)";
  ctx.beginPath();
  ctx.arc(0, 0, 25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = lit(ctx, 21, ["#ffffff", "#f3faff", "#bfdcee"]);
  ctx.beginPath();
  ctx.arc(0, 0, 21, 0, Math.PI * 2);
  ctx.fill();
}

const paintBat = (fill, rim) => (ctx) => {
  const bat = new Path2D(BAT);
  ctx.scale(3.7, 3.7);
  ctx.fillStyle = fill;
  ctx.fill(bat);
  ctx.strokeStyle = rim;
  ctx.lineWidth = 0.5;
  ctx.stroke(bat);
  ctx.fillStyle = "#fde047";
  ctx.beginPath();
  ctx.arc(-0.6, -1, 0.36, 0, Math.PI * 2);
  ctx.arc(0.6, -1, 0.36, 0, Math.PI * 2);
  ctx.fill();
};

function paintPumpkin(ctx) {
  ctx.fillStyle = "#4d7c0f";
  ctx.fillRect(-4, -36, 8, 14);
  for (const [x, rx] of [
    [-20, 16],
    [20, 16],
    [-9, 15],
    [9, 15],
    [0, 12],
  ]) {
    ctx.save();
    ctx.translate(x, 2);
    ctx.fillStyle = lit(ctx, 27, ["#ffb765", "#f5791a", "#a93806"]);
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, 27, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = "#ffe066";
  ctx.fill(new Path2D("M-20 0L-11-12L-5 0ZM20 0L11-12L5 0ZM-22 8C-8 14 8 14 22 8C16 24-16 24-22 8Z"));
}

function paintGlow(ctx, color, r) {
  const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  grad.addColorStop(0, color);
  grad.addColorStop(1, "rgba(255, 170, 60, 0)");
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
}

/** Paper sky lantern lit from below. */
function paintSkyLantern(ctx) {
  paintGlow(ctx, "rgba(255, 170, 60, 0.55)", 47);
  const paper = ctx.createLinearGradient(0, -34, 0, 32);
  paper.addColorStop(0, "#f08a24");
  paper.addColorStop(0.6, "#ffc85a");
  paper.addColorStop(1, "#fff3b8");
  ctx.fillStyle = paper;
  ctx.beginPath();
  ctx.moveTo(-17, 28);
  ctx.bezierCurveTo(-22, 8, -30, -8, -22, -24);
  ctx.quadraticCurveTo(0, -42, 22, -24);
  ctx.bezierCurveTo(30, -8, 22, 8, 17, 28);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "rgba(154, 72, 8, 0.45)";
  ctx.lineWidth = 1.8;
  ctx.stroke(new Path2D("M-7 28C-9 6-13-10-8-32M7 28C9 6 13-10 8-32"));
  ctx.fillStyle = "#9a4808";
  ctx.beginPath();
  ctx.ellipse(0, 28, 17, 4, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff7cf";
  ctx.beginPath();
  ctx.ellipse(0, 26, 6, 5, 0, 0, Math.PI * 2);
  ctx.fill();
}

/** Round silk lantern with ribs, caps and a tassel. */
function paintSilkLantern(ctx) {
  ctx.translate(0, -6);
  ctx.fillStyle = lit(ctx, 28, ["#ffb08a", "#ea3a2c", "#8f1414"]);
  ctx.beginPath();
  ctx.ellipse(0, 0, 28, 25, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "rgba(254, 215, 170, 0.6)";
  ctx.lineWidth = 1.6;
  for (const rx of [10, 20]) {
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, 25, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "#e0a021";
  ctx.fillRect(-13, -29, 26, 6);
  ctx.fillRect(-13, 22, 26, 6);
  for (const x of [-5, -0.8, 3.4]) ctx.fillRect(x, 28, 1.8, 18);
}

function paintBubble(ctx) {
  const skin = ctx.createRadialGradient(0, 0, 16, 0, 0, 36);
  skin.addColorStop(0, "rgba(186, 230, 253, 0.12)");
  skin.addColorStop(0.75, "rgba(125, 211, 252, 0.4)");
  skin.addColorStop(1, "rgba(14, 116, 190, 0.75)");
  ctx.fillStyle = skin;
  ctx.beginPath();
  ctx.arc(0, 0, 36, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineCap = "round";
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(0, 0, 25, Math.PI * 1.05, Math.PI * 1.42);
  ctx.stroke();
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, 0, 27, Math.PI * 0.12, Math.PI * 0.32);
  ctx.stroke();
}

/** Five-pointed star folded along its ridges: one light and one shaded facet per arm. */
const paintFacetStar = (light, dark) => (ctx) => {
  for (let i = 0; i < 5; i++) {
    for (const [side, color] of [
      [-1, light],
      [1, dark],
    ]) {
      ctx.fillStyle = String(color);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(0, -42);
      ctx.lineTo(Math.sin((Number(side) * Math.PI) / 5) * 17, -Math.cos(Math.PI / 5) * 17);
      ctx.closePath();
      ctx.fill();
    }
    ctx.rotate((Math.PI * 2) / 5);
  }
};

/** @type {Record<string, ((ctx: CanvasRenderingContext2D) => void)[]>} */
const PAINTERS = {
  blossom: [
    paintBlossom("#d97706", "#fbbf24", "#fef08a"),
    paintPetal("#fff3a8", "#fbbf24", "#d97706"),
    paintBlossom("#be185d", "#f9739b", "#ffd6e2"),
    paintPetal("#ffe1ea", "#fb87a8", "#d6336c"),
  ],
  snow: [paintSnowball, paintCrystal, paintSnowball, paintCrystal],
  sun: [paintBubble, paintFacetStar("#fde68a", "#f59e0b"), paintBubble],
  lantern: [paintSkyLantern, paintSilkLantern, paintSkyLantern],
  spooky: [paintBat("#6d3fd1", "#d6c8ff"), paintPumpkin, paintBat("#4c1d95", "#b79cff")],
  petal: [paintPetal("#ffd9e0", "#f05277", "#a3123f"), paintPetal("#fff1c4", "#fbbf24", "#c97a0a"), paintPetal("#ffe8ef", "#fb9ab8", "#d4487a")],
  star: [paintFacetStar("#fde047", "#d99a0c"), paintFacetStar("#f87171", "#b91c1c")],
};

/** Shapes that must stay upright instead of tumbling. */
const UPRIGHT = new Set(["lantern", "spooky", "sun"]);

function makeSprites(kind) {
  return (PAINTERS[kind] ?? PAINTERS.star).flatMap((paint) => {
    const sprite = document.createElement("canvas");
    sprite.width = SPRITE;
    sprite.height = SPRITE;
    const ctx = sprite.getContext("2d");
    if (!ctx) return [];
    ctx.translate(SPRITE / 2, SPRITE / 2);
    ctx.scale(SPRITE / UNITS, SPRITE / UNITS);
    paint(ctx);
    return [sprite];
  });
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

    const sprites = makeSprites(kind);
    if (!sprites.length) return undefined;
    const upright = UPRIGHT.has(kind);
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
      ctx.imageSmoothingQuality = "high";
    };
    syncSize();

    /** @type {Particle[]} */
    const particles = Array.from({ length: count }, (_, i) => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * (kind === "spooky" ? 24 : 16),
      vy: (riseUp ? -1 : 1) * (18 + Math.random() * 26),
      size: (variant === "portal" ? 9 : 7.5) + Math.random() * 5.5,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 1.1,
      alpha: (variant === "portal" ? 0.65 : 0.55) + Math.random() * 0.3,
      phase: i * 0.7 + Math.random() * Math.PI,
      tone: i % sprites.length,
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
        const box = p.size * 2.3;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(upright ? Math.sin(p.phase) * 0.14 : p.rot);
        // Bats beat their wings; loose petals flip over as they fall
        if (kind === "spooky" && p.tone !== 1) ctx.scale(1, 0.72 + Math.sin(p.phase * 7) * 0.3);
        else if (kind === "petal" || (kind === "blossom" && p.tone % 2)) ctx.scale(0.62 + Math.cos(p.phase) * 0.38, 1);
        ctx.drawImage(sprites[p.tone], -box / 2, -box / 2, box, box);
        ctx.restore();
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
