import React, { useEffect, useRef } from 'react';

// Lightweight animated cyberdeck hex-rain / grid canvas for the live desktop.
// Gently pulses brightness whenever a window is breached (`pulseKey` changes).
export default function DesktopBg({ pulseKey }) {
  const canvasRef = useRef(null);
  const pulseRef = useRef(0);

  useEffect(() => {
    if (pulseKey > 0) pulseRef.current = 1;
  }, [pulseKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;
    const FONT = 13;
    const COL_GAP = 34;
    const CHARS = '0123456789ABCDEF:::><';
    let drops = [];

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const cols = Math.ceil(width / COL_GAP);
      drops = Array.from({ length: cols }, () => ({
        y: Math.random() * height,
        speed: 0.35 + Math.random() * 0.75,
        char: CHARS[Math.floor(Math.random() * CHARS.length)],
        tick: Math.floor(Math.random() * 40),
      }));
    };

    resize();
    window.addEventListener('resize', resize);

    let last = 0;
    const frame = (ts) => {
      rafId = requestAnimationFrame(frame);
      if (ts - last < 45) return; // ~22fps — super light on CPU!
      last = ts;

      const styles = getComputedStyle(document.documentElement);
      const fg = styles.getPropertyValue('--fg').trim() || '#33ff66';
      const accent = styles.getPropertyValue('--accent').trim() || '#00e5ff';

      pulseRef.current *= 0.91;
      const p = pulseRef.current;

      ctx.clearRect(0, 0, width, height);

      // Subtle tactical grid
      ctx.strokeStyle = fg;
      ctx.globalAlpha = 0.045 + p * 0.06;
      ctx.lineWidth = 1;
      const GRID = 48;
      ctx.beginPath();
      for (let x = 0; x < width; x += GRID) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
      }
      for (let y = 0; y < height; y += GRID) {
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
      }
      ctx.stroke();

      // Slow ambient hex telemetry streams
      ctx.font = `${FONT}px monospace`;
      for (let i = 0; i < drops.length; i++) {
        const d = drops[i];
        d.y += d.speed * (1.2 + p * 2.5);
        d.tick++;
        if (d.tick % 16 === 0) {
          d.char = CHARS[Math.floor(Math.random() * CHARS.length)];
        }
        if (d.y > height + 20) {
          d.y = -20 - Math.random() * 100;
        }
        const x = i * COL_GAP + 10;
        ctx.fillStyle = i % 5 === 0 ? accent : fg;
        ctx.globalAlpha = 0.11 + p * 0.16;
        ctx.fillText(d.char, x, d.y);
      }
      ctx.globalAlpha = 1;
    };

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return <canvas ref={canvasRef} className="desktop-canvas" aria-hidden="true" />;
}
