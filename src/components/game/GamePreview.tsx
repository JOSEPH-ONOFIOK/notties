"use client";

import { useEffect, useRef } from "react";
import { RUNNER_SPRITES, type RunnerFrame, type RunnerId } from "./runnerSprites";

/**
 * A tiny, self-playing Lab Escape scene for the dashboard's Play card: your gang's runner on the lab floor,
 * hopping slimes and grabbing goo. Pure decoration (no input, no score). Pauses when off screen and shows a
 * still frame for reduced-motion users.
 */
const W = 320;
const H = 150;
const GROUND = 122;
const SPEED = 0.16; // px per ms
const SPRITE_H = 62;
const GRAVITY = 0.0016;
const JUMP_V = -0.42;

type Thing = { x: number; kind: "slime" | "goo"; y: number; got?: boolean };

export function GamePreview({ gang, className = "" }: { gang: string | null; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    const id: RunnerId = gang && gang in RUNNER_SPRITES ? (gang as RunnerId) : "robin";
    const frames = RUNNER_SPRITES[id];
    const img = new Image();
    img.src = `/runner/${id}.webp`;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const s = { t: 0, dist: 0, y: 0, vy: 0, things: [] as Thing[], nextSlime: 260, nextGoo: 140 };
    const RX = 70;

    const step = (dt: number) => {
      s.t += dt;
      const dx = SPEED * dt;
      s.dist += dx;
      s.nextSlime -= dx;
      s.nextGoo -= dx;
      if (s.nextSlime <= 0) {
        s.things.push({ x: W + 20, kind: "slime", y: GROUND });
        s.nextSlime = 210 + Math.random() * 160;
      }
      if (s.nextGoo <= 0) {
        s.things.push({ x: W + 20, kind: "goo", y: GROUND - 30 - Math.random() * 40 });
        s.nextGoo = 90 + Math.random() * 90;
      }
      for (const o of s.things) o.x -= dx;
      s.things = s.things.filter((o) => o.x > -30 && !o.got);
      // Autopilot: jump when a slime gets close.
      const onGround = s.y >= 0;
      if (onGround && s.things.some((o) => o.kind === "slime" && o.x > RX && o.x - RX < 46)) s.vy = JUMP_V;
      s.vy += GRAVITY * dt;
      s.y = Math.min(0, s.y + s.vy * dt);
      if (s.y >= 0) s.vy = 0;
      for (const o of s.things) {
        if (o.kind === "goo" && Math.abs(o.x - RX) < 16 && Math.abs(o.y - (GROUND + s.y - SPRITE_H / 2)) < 30) o.got = true;
      }
    };

    const draw = () => {
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, "#0b1007");
      bg.addColorStop(1, "#1b2710");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      // tanks with bubbling goo
      const far = (s.dist * 0.18) % 120;
      for (let x = -far - 20; x < W + 120; x += 120) {
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(x, 40, 38, GROUND - 40);
        ctx.fillStyle = "rgba(205,255,0,0.10)";
        ctx.fillRect(x + 5, 52, 28, GROUND - 60);
        ctx.fillStyle = "rgba(205,255,0,0.3)";
        ctx.beginPath();
        ctx.arc(x + 19, GROUND - 10 - ((s.t / 14 + x) % 60), 2, 0, Math.PI * 2);
        ctx.fill();
      }
      // grid
      ctx.strokeStyle = "rgba(205,255,0,0.06)";
      ctx.lineWidth = 1;
      const off = (s.dist * 0.4) % 24;
      for (let x = -off; x < W; x += 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, GROUND);
        ctx.stroke();
      }
      // floor
      ctx.fillStyle = "#0a0d06";
      ctx.fillRect(0, GROUND, W, H - GROUND);
      ctx.fillStyle = "#cdff00";
      ctx.fillRect(0, GROUND, W, 2);
      ctx.fillStyle = "rgba(205,255,0,0.22)";
      const so = s.dist % 36;
      for (let x = -so; x < W; x += 36) ctx.fillRect(x, GROUND + 9, 18, 3);
      // goo + slimes
      for (const o of s.things) {
        if (o.kind === "goo") {
          const bob = Math.sin((s.t + o.x * 8) / 200) * 2;
          ctx.fillStyle = "#cdff00";
          ctx.shadowColor = "#cdff00";
          ctx.shadowBlur = 10;
          ctx.beginPath();
          ctx.arc(o.x, o.y + bob, 5.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.shadowBlur = 0;
          ctx.fillStyle = "rgba(255,255,255,0.7)";
          ctx.beginPath();
          ctx.arc(o.x - 2, o.y + bob - 2, 1.8, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const wob = Math.sin(s.t / 120 + o.x) * 1.5;
          ctx.fillStyle = "#6bd13a";
          ctx.beginPath();
          ctx.ellipse(o.x, GROUND, 14 + wob, 16 - wob / 2, 0, Math.PI, 0);
          ctx.fill();
          ctx.fillStyle = "#000";
          ctx.fillRect(o.x - 6, GROUND - 11, 3, 3);
          ctx.fillRect(o.x + 3, GROUND - 11, 3, 3);
        }
      }
      // runner (feet on the floor, centred on RX)
      if (img.complete && img.naturalWidth) {
        let f: RunnerFrame;
        if (s.y < -1) f = s.vy < -0.15 ? "rise" : s.vy > 0.15 ? "fall" : "apex";
        else f = (["run0", "run1", "run2", "run3", "run4", "run5"] as const)[Math.floor(s.t / 75) % 6];
        const [sx, sy, sw, sh] = frames[f];
        const k = SPRITE_H / frames.run0[3];
        const dw = sw * k;
        const dh = sh * k;
        ctx.drawImage(img, sx, sy, sw, sh, RX - dw / 2, GROUND + s.y - dh + 2, dw, dh);
      }
    };

    // Warm up so the first frame already has goo and a slime on screen.
    for (let i = 0; i < 120; i++) step(16);

    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let last = 0;
    let visible = true;
    const loop = (now: number) => {
      const dt = Math.min(50, last ? now - last : 16);
      last = now;
      step(dt);
      draw();
      raf = requestAnimationFrame(loop);
    };
    const start = () => {
      if (still || raf || !visible || document.hidden) return;
      last = 0;
      raf = requestAnimationFrame(loop);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    img.onload = () => draw();
    draw();
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(canvas);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    start();
    return () => {
      stop();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [gang]);

  return <canvas ref={ref} aria-hidden className={`block aspect-[32/15] w-full ${className}`} />;
}
