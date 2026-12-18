import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';

const GLITCH_CHARS = ['0xFF', 'ERR', '::', '7F', 'A0', '█', '▓', '░', '01', 'NULL', '//'];

function readPalette() {
  const styles = getComputedStyle(document.documentElement);
  const get = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
  return {
    fg: get('--fg', '#33ff66'),
    accent: get('--accent', '#00e5ff'),
    warn: get('--warn', '#ffb833'),
    bad: get('--bad', '#ff4554'),
    good: get('--good', '#51ff8f'),
  };
}

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

function easeOutQuart(t) {
  return 1 - (1 - t) ** 4;
}

function roundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCornerBrackets(ctx, x, y, w, h, len) {
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-right
  ctx.moveTo(x + w, y + h - len);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w - len, y + h);
  // Bottom-left
  ctx.moveTo(x + len, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + h - len);
  ctx.stroke();
}

function createGlitchSnapshot(rect) {
  const padX = Math.max(36, rect.width * 0.16);
  const padY = Math.max(18, rect.height * 0.08);
  const sliceCount = 7 + Math.floor(Math.random() * 5);
  const slices = [];
  for (let i = 0; i < sliceCount; i++) {
    const y = rect.top - padY * 0.5 + Math.random() * (rect.height + padY);
    const h = 2 + Math.random() * Math.random() * 16;
    const w = rect.width * (0.35 + Math.random() * 0.85);
    const x = rect.left - padX + Math.random() * (rect.width + padX * 2 - w * 0.6);
    const shift = (Math.random() < 0.5 ? -1 : 1) * (4 + Math.random() * 14);
    slices.push({
      x,
      y,
      w,
      h,
      shift,
      dropout: Math.random() < 0.22,
      bright: Math.random() < 0.35,
    });
  }

  const blockCount = 10 + Math.floor(Math.random() * 8);
  const blocks = [];
  for (let i = 0; i < blockCount; i++) {
    const w = 4 + Math.random() * 24;
    const h = 3 + Math.random() * 12;
    const onEdge = Math.random() < 0.65;
    let x, y;
    if (onEdge) {
      const side = Math.floor(Math.random() * 4);
      if (side === 0) {
        x = rect.left - 12 + Math.random() * (rect.width + 24);
        y = rect.top - 14 + Math.random() * 28;
      } else if (side === 1) {
        x = rect.left - 12 + Math.random() * (rect.width + 24);
        y = rect.top + rect.height - 14 + Math.random() * 28;
      } else if (side === 2) {
        x = rect.left - 24 + Math.random() * 36;
        y = rect.top + Math.random() * rect.height;
      } else {
        x = rect.left + rect.width - 12 + Math.random() * 36;
        y = rect.top + Math.random() * rect.height;
      }
    } else {
      x = rect.left + Math.random() * rect.width;
      y = rect.top + Math.random() * rect.height;
    }
    blocks.push({
      x,
      y,
      w,
      h,
      kind: Math.floor(Math.random() * 4), // 0: cyan, 1: magenta, 2: white/fg, 3: hollow
    });
  }

  const glyphCount = 5 + Math.floor(Math.random() * 5);
  const glyphs = [];
  for (let i = 0; i < glyphCount; i++) {
    glyphs.push({
      text: GLITCH_CHARS[Math.floor(Math.random() * GLITCH_CHARS.length)],
      x: rect.left - padX * 0.7 + Math.random() * (rect.width + padX * 1.4),
      y: rect.top - 8 + Math.random() * (rect.height + 16),
      colorIdx: Math.floor(Math.random() * 3),
    });
  }

  const staticLines = [];
  const lineCount = 8 + Math.floor(Math.random() * 8);
  for (let i = 0; i < lineCount; i++) {
    const w = rect.width * (0.2 + Math.random() * 1.05);
    staticLines.push({
      x: rect.left - padX + Math.random() * (rect.width + padX * 2 - w * 0.5),
      y: rect.top - padY * 0.4 + Math.random() * (rect.height + padY * 0.8),
      w,
      cyan: Math.random() < 0.5,
    });
  }

  return {
    frameShiftX: (Math.random() - 0.5) * 26,
    frameShiftY: (Math.random() - 0.5) * 10,
    slices,
    blocks,
    glyphs,
    staticLines,
  };
}

function createBurst(effect, rect, palette) {
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const r = { left: rect.left, top: rect.top, width: rect.width, height: rect.height, cx, cy };
  const base = { effect, rect: r, palette, startedAt: performance.now() };

  if (effect === 'Glitch') {
    return {
      ...base,
      duration: 620,
      lastStep: -1,
      snap: createGlitchSnapshot(r),
    };
  }

  if (effect === 'Sparks') {
    const particles = [];
    const colors = [palette.warn, palette.accent, palette.fg, '#ffffff'];
    for (let i = 0; i < 34; i++) {
      const angle = (Math.PI * 2 * i) / 34 + (Math.random() - 0.5) * 0.25;
      const fromEdge = i % 3 !== 0;
      const spawnX = fromEdge ? cx + Math.cos(angle) * (rect.width * 0.28) : cx + (Math.random() - 0.5) * 20;
      const spawnY = fromEdge ? cy + Math.sin(angle) * (rect.height * 0.28) : cy + (Math.random() - 0.5) * 20;
      const speed = 260 + Math.random() * 440;
      particles.push({
        x: spawnX,
        y: spawnY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 40,
        size: 1.4 + Math.random() * 1.8,
        color: colors[i % colors.length],
        drag: 0.91 + Math.random() * 0.04,
        life: 0.55 + Math.random() * 0.45,
        ember: false,
      });
    }
    for (let i = 0; i < 14; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 70 + Math.random() * 170;
      particles.push({
        x: cx + (Math.random() - 0.5) * rect.width * 0.5,
        y: cy + (Math.random() - 0.5) * rect.height * 0.5,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 20,
        size: 1.2 + Math.random() * 1.6,
        color: i % 2 === 0 ? palette.warn : palette.accent,
        drag: 0.95,
        life: 0.7 + Math.random() * 0.3,
        phase: Math.random() * Math.PI * 2,
        ember: true,
      });
    }
    return { ...base, duration: 780, particles, lastTs: base.startedAt };
  }

  if (effect === 'Shockwave') {
    return {
      ...base,
      duration: 680,
      maxRadius: Math.max(rect.width, rect.height) * 0.92 + 84,
    };
  }

  if (effect === 'Echo') {
    return {
      ...base,
      duration: 820,
      waves: [
        { delay: 0, color: '#cef7ff' },
        { delay: 0.11, color: '#82c8ff' },
        { delay: 0.22, color: '#b996ff' },
        { delay: 0.33, color: palette.accent },
      ],
    };
  }

  if (effect === 'Scanline') {
    return {
      ...base,
      duration: 700,
    };
  }

  if (effect === 'Starburst') {
    const glints = Array.from({ length: 16 }, (_, i) => {
      const angle = (Math.PI * 2 * i) / 16 + (Math.random() - 0.5) * 0.35;
      return {
        angle,
        dist: 48 + Math.random() * (Math.max(rect.width, rect.height) * 0.58 + 36),
        size: 3.5 + Math.random() * 5,
        phase: Math.random() * Math.PI * 2,
        delay: Math.random() * 0.16,
      };
    });
    return {
      ...base,
      duration: 760,
      maxRay: Math.max(rect.width, rect.height) * 0.65 + 58,
      glints,
    };
  }

  return { ...base, duration: 600 };
}

function drawGlitch(ctx, burst, t) {
  const { rect, palette } = burst;
  // Brief quiet gap before one final micro-glitch snap near the end
  if (t > 0.72 && t < 0.81) return;

  // Stepped frame clock: snappy ~26ms digital ticks early, slightly wider near end
  const stepMs = t < 0.55 ? 28 : 42;
  const step = Math.floor((t * burst.duration) / stepMs);
  if (step !== burst.lastStep) {
    burst.lastStep = step;
    burst.snap = createGlitchSnapshot(rect);
  }

  const snap = burst.snap;
  const intensity = t > 0.81 ? 0.38 * (1 - (t - 0.81) / 0.19) : Math.pow(1 - t * 0.92, 0.85);
  const cyan = '#00f0ff';
  const magenta = '#ff2a85';

  ctx.save();

  // 1. Chromatic wireframe ghosts of the cleared window
  const gx = snap.frameShiftX * intensity;
  const gy = snap.frameShiftY * intensity;
  ctx.lineWidth = 2;
  ctx.globalCompositeOperation = 'lighter';

  ctx.globalAlpha = 0.75 * intensity;
  ctx.strokeStyle = cyan;
  roundedRectPath(ctx, rect.left - Math.abs(gx) - 3, rect.top + gy, rect.width, rect.height, 7);
  ctx.stroke();

  ctx.strokeStyle = magenta;
  roundedRectPath(ctx, rect.left + Math.abs(gx) + 3, rect.top - gy, rect.width, rect.height, 7);
  ctx.stroke();

  // 2. Horizontal slice tears with RGB channel separation
  for (const s of snap.slices) {
    if (s.dropout) {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.52 * intensity;
      ctx.fillStyle = '#03080a';
      ctx.fillRect(s.x, s.y, s.w, s.h);
      continue;
    }

    ctx.globalCompositeOperation = 'lighter';
    const split = s.shift * (0.55 + intensity * 0.75);

    ctx.globalAlpha = 0.62 * intensity;
    ctx.fillStyle = cyan;
    ctx.fillRect(s.x - split, s.y, s.w, s.h);

    ctx.fillStyle = magenta;
    ctx.fillRect(s.x + split, s.y, s.w, s.h);

    if (s.bright) {
      ctx.globalAlpha = 0.78 * intensity;
      ctx.fillStyle = '#e8ffff';
      ctx.fillRect(s.x, s.y + s.h * 0.3, s.w * 0.85, Math.max(1.2, s.h * 0.35));
    }
  }

  // 3. Corrupted memory blocks
  for (const b of snap.blocks) {
    if (b.kind === 3) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.72 * intensity;
      ctx.strokeStyle = palette.fg;
      ctx.lineWidth = 1;
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    } else {
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = (b.kind === 2 ? 0.75 : 0.55) * intensity;
      ctx.fillStyle = b.kind === 0 ? cyan : b.kind === 1 ? magenta : '#effffa';
      ctx.fillRect(b.x, b.y, b.w, b.h);
    }
  }

  // 4. Corrupted hex / telemetry fragments
  ctx.font = 'bold 11px monospace';
  ctx.globalCompositeOperation = 'lighter';
  for (const g of snap.glyphs) {
    ctx.globalAlpha = 0.85 * intensity;
    ctx.fillStyle = g.colorIdx === 0 ? cyan : g.colorIdx === 1 ? magenta : palette.fg;
    ctx.fillText(g.text, g.x, g.y);
  }

  // 5. Razor-thin horizontal signal static streaks
  ctx.globalAlpha = 0.7 * intensity;
  for (const line of snap.staticLines) {
    ctx.fillStyle = line.cyan ? cyan : '#ffffff';
    ctx.fillRect(line.x, line.y, line.w, 1.2);
  }

  // Initial impact scan flash
  if (t < 0.14) {
    ctx.globalAlpha = (1 - t / 0.14) * 0.24;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
  }

  ctx.restore();
}

function drawSparks(ctx, burst, t, now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - burst.lastTs) / 1000));
  burst.lastTs = now;
  const { rect, palette, particles } = burst;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Brief ignition flash
  if (t < 0.16) {
    const k = 1 - t / 0.16;
    const grad = ctx.createRadialGradient(rect.cx, rect.cy, 0, rect.cx, rect.cy, 44 * (1.2 - k * 0.4));
    grad.addColorStop(0, `rgba(255, 255, 255, ${0.75 * k})`);
    grad.addColorStop(0.5, palette.warn);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = k * 0.8;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(rect.cx, rect.cy, 48, 0, Math.PI * 2);
    ctx.fill();
  }

  const stepFactor = dt * 60;
  for (const p of particles) {
    const decay = Math.pow(p.drag, stepFactor);
    p.vx *= decay;
    p.vy = p.vy * decay + (p.ember ? 85 : 220) * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const lifeT = t / p.life;
    if (lifeT >= 1) continue;
    const alpha = Math.pow(1 - lifeT, 1.4);

    if (p.ember) {
      const flicker = 0.55 + 0.45 * Math.sin(now * 0.03 + p.phase);
      ctx.globalAlpha = alpha * flicker;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      continue;
    }

    const tailX = p.x - p.vx * 0.042;
    const tailY = p.y - p.vy * 0.042;

    ctx.lineCap = 'round';
    ctx.globalAlpha = alpha * 0.9;
    ctx.strokeStyle = p.color;
    ctx.lineWidth = p.size * 1.45;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();

    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.8, p.size * 0.55);
    ctx.beginPath();
    ctx.moveTo((tailX + p.x) * 0.5, (tailY + p.y) * 0.5);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  }

  ctx.restore();
}

function drawShockwave(ctx, burst, t) {
  const { rect, palette, maxRadius } = burst;
  const p = easeOutCubic(t);
  const radius = 16 + p * maxRadius;
  const alpha = Math.pow(1 - t, 1.35);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Core flash
  if (t < 0.22) {
    const k = 1 - t / 0.22;
    const flashR = 26 + (1 - k) * 58;
    const grad = ctx.createRadialGradient(rect.cx, rect.cy, 0, rect.cx, rect.cy, flashR);
    grad.addColorStop(0, `rgba(255, 255, 255, ${0.72 * k})`);
    grad.addColorStop(0.45, palette.accent);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalAlpha = k * 0.85;
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(rect.cx, rect.cy, flashR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Primary shockfront ring (thins dynamically as it expands)
  ctx.shadowColor = palette.accent;
  ctx.shadowBlur = 14 * alpha;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = Math.max(0.9, 5.2 * (1 - p * 0.82));
  ctx.globalAlpha = alpha * 0.95;
  ctx.beginPath();
  ctx.arc(rect.cx, rect.cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  // Tight phosphor fringe just inside primary ring
  ctx.shadowBlur = 6 * alpha;
  ctx.strokeStyle = palette.fg;
  ctx.lineWidth = Math.max(0.6, 2 * (1 - p * 0.75));
  ctx.globalAlpha = alpha * 0.6;
  ctx.beginPath();
  ctx.arc(rect.cx, rect.cy, Math.max(4, radius - 6 * (1 - t * 0.4)), 0, Math.PI * 2);
  ctx.stroke();

  // Secondary delayed aftershock ripple
  if (t > 0.12) {
    const t2 = (t - 0.12) / 0.88;
    const p2 = easeOutCubic(t2);
    const r2 = 12 + p2 * maxRadius * 0.78;
    const a2 = Math.pow(1 - t2, 1.5) * 0.55;
    ctx.shadowBlur = 8 * a2;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(0.6, 2.2 * (1 - p2 * 0.8));
    ctx.globalAlpha = a2;
    ctx.beginPath();
    ctx.arc(rect.cx, rect.cy, r2, 0, Math.PI * 2);
    ctx.stroke();
  }

  // 12 crisp radial pressure ticks around shockfront
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.3;
  ctx.globalAlpha = alpha * 0.72;
  const tickLen = 8 + p * 12;
  ctx.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (Math.PI * 2 * i) / 12;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    ctx.moveTo(rect.cx + cos * (radius - tickLen), rect.cy + sin * (radius - tickLen));
    ctx.lineTo(rect.cx + cos * (radius + 2), rect.cy + sin * (radius + 2));
  }
  ctx.stroke();

  ctx.restore();
}

function drawEcho(ctx, burst, t) {
  const { rect, waves } = burst;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (let i = 0; i < waves.length; i++) {
    const w = waves[i];
    if (t < w.delay) continue;
    const lt = Math.min(1, (t - w.delay) / (1 - w.delay));
    const p = easeOutQuart(lt);
    const scale = 1 + p * 0.52;
    const bw = rect.width * scale;
    const bh = rect.height * scale;
    const bx = rect.cx - bw / 2;
    const by = rect.cy - bh / 2;
    const alpha = Math.pow(1 - lt, 1.45) * (0.9 - i * 0.12);

    ctx.strokeStyle = w.color;
    ctx.shadowColor = w.color;
    ctx.shadowBlur = 10 * alpha;
    ctx.lineWidth = Math.max(0.8, (2.4 - i * 0.35) * (1 - lt * 0.55));
    ctx.globalAlpha = alpha;
    roundedRectPath(ctx, bx, by, bw, bh, 8 + p * 6);
    ctx.stroke();

    if (i === 0) {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.globalAlpha = alpha * 0.9;
      drawCornerBrackets(ctx, bx - 4, by - 4, bw + 8, bh + 8, 14);
    }
  }

  ctx.restore();
}

function drawScanline(ctx, burst, t) {
  const { rect, palette } = burst;
  const sweepT = Math.min(1, t / 0.68);
  const sweepP = easeOutCubic(sweepT);
  const beamY = rect.top - 10 + sweepP * (rect.height + 20);
  const trailAlpha = t < 0.68 ? 1 : Math.pow(1 - (t - 0.68) / 0.32, 1.3);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // Clip CRT phosphor raster trail to the cleared window footprint
  ctx.save();
  roundedRectPath(ctx, rect.left, rect.top, rect.width, rect.height, 7);
  ctx.clip();

  const trailHeight = Math.max(40, rect.height * 0.65);
  const trailTop = Math.max(rect.top, beamY - trailHeight);
  const trailBottom = Math.min(rect.top + rect.height, beamY);

  if (trailBottom > trailTop) {
    const grad = ctx.createLinearGradient(0, trailTop, 0, trailBottom);
    grad.addColorStop(0, 'rgba(138, 255, 177, 0)');
    grad.addColorStop(0.75, 'rgba(138, 255, 177, 0.16)');
    grad.addColorStop(1, 'rgba(202, 255, 218, 0.38)');
    ctx.globalAlpha = trailAlpha;
    ctx.fillStyle = grad;
    ctx.fillRect(rect.left, trailTop, rect.width, trailBottom - trailTop);

    // Crisp 4px-pitch CRT raster lines inside trail
    ctx.fillStyle = palette.good;
    for (let y = Math.floor(trailTop / 4) * 4; y < trailBottom; y += 4) {
      const dist = (beamY - y) / trailHeight;
      const lineA = Math.max(0, 1 - dist) * 0.55 * trailAlpha;
      if (lineA <= 0.01) continue;
      ctx.globalAlpha = lineA;
      ctx.fillRect(rect.left, y, rect.width, 1);
    }
  }
  ctx.restore();

  // Horizontal phosphor beam overshooting the window left/right edges
  const beamAlpha = t < 0.68 ? 1 - sweepT * 0.25 : Math.pow(1 - (t - 0.68) / 0.32, 1.8);
  const overshoot = 36 + (1 - sweepP) * 28;
  const x1 = rect.left - overshoot;
  const x2 = rect.left + rect.width + overshoot;

  const beamGrad = ctx.createLinearGradient(x1, 0, x2, 0);
  beamGrad.addColorStop(0, 'rgba(138, 255, 177, 0)');
  beamGrad.addColorStop(0.14, palette.good);
  beamGrad.addColorStop(0.5, '#f0fff4');
  beamGrad.addColorStop(0.86, palette.good);
  beamGrad.addColorStop(1, 'rgba(138, 255, 177, 0)');

  ctx.shadowColor = palette.good;
  ctx.shadowBlur = 14 * beamAlpha;
  ctx.globalAlpha = beamAlpha * 0.95;
  ctx.fillStyle = beamGrad;
  ctx.fillRect(x1, beamY - 2, x2 - x1, 4);

  ctx.shadowBlur = 0;
  ctx.globalAlpha = beamAlpha;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(rect.left - 8, beamY - 0.75, rect.width + 16, 1.5);

  // Corner lock-on brackets
  ctx.strokeStyle = palette.good;
  ctx.lineWidth = 1.6;
  ctx.globalAlpha = trailAlpha * 0.78;
  drawCornerBrackets(ctx, rect.left - 5, rect.top - 5, rect.width + 10, rect.height + 10, 14);

  ctx.restore();
}

function drawDiamondRay(ctx, angle, length, halfWidth) {
  ctx.save();
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(length * 0.24, -halfWidth);
  ctx.lineTo(length, 0);
  ctx.lineTo(length * 0.24, halfWidth);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawFourPointStar(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r);
  ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r);
  ctx.closePath();
  ctx.fill();
}

function drawStarburst(ctx, burst, t) {
  const { rect, palette, maxRay, glints } = burst;
  const p = easeOutQuart(t);
  const alpha = Math.pow(1 - t, 1.3);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(rect.cx, rect.cy);

  // Primary 8 tapered diamond rays
  const rayLen = 14 + p * maxRay;
  const rayWidth = Math.max(1.2, 6.5 * (1 - t * 0.78));
  const rayGrad = ctx.createRadialGradient(0, 0, 2, 0, 0, rayLen);
  rayGrad.addColorStop(0, '#ffffff');
  rayGrad.addColorStop(0.35, '#fff3a3');
  rayGrad.addColorStop(0.75, palette.warn);
  rayGrad.addColorStop(1, 'rgba(255, 243, 163, 0)');

  ctx.fillStyle = rayGrad;
  ctx.globalAlpha = alpha * 0.92;
  const spin = t * 0.14;
  for (let i = 0; i < 8; i++) {
    drawDiamondRay(ctx, (Math.PI * 2 * i) / 8 + spin, rayLen, rayWidth);
  }

  // Secondary 8 offset shorter rays counter-rotating gently
  const secLen = rayLen * 0.62;
  const secWidth = rayWidth * 0.65;
  ctx.globalAlpha = alpha * 0.68;
  for (let i = 0; i < 8; i++) {
    drawDiamondRay(ctx, (Math.PI * 2 * i) / 8 + Math.PI / 8 - spin * 0.8, secLen, secWidth);
  }

  // Central nova flash
  if (t < 0.35) {
    const k = 1 - t / 0.35;
    const coreR = 14 + (1 - k) * 34;
    const coreGrad = ctx.createRadialGradient(0, 0, 0, 0, 0, coreR);
    coreGrad.addColorStop(0, `rgba(255, 255, 255, ${0.95 * k})`);
    coreGrad.addColorStop(0.45, `rgba(255, 243, 163, ${0.65 * k})`);
    coreGrad.addColorStop(1, 'rgba(255, 243, 163, 0)');
    ctx.globalAlpha = k;
    ctx.fillStyle = coreGrad;
    ctx.beginPath();
    ctx.arc(0, 0, coreR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Twinkling 4-point star glints drifting outward
  for (const g of glints) {
    if (t < g.delay) continue;
    const gt = Math.min(1, (t - g.delay) / (1 - g.delay));
    const gp = easeOutCubic(gt);
    const gx = Math.cos(g.angle) * g.dist * gp;
    const gy = Math.sin(g.angle) * g.dist * gp;
    const twinkle = 0.5 + 0.5 * Math.sin(gt * Math.PI * 5 + g.phase);
    const ga = Math.pow(1 - gt, 1.2) * (0.45 + 0.55 * twinkle);
    const gr = g.size * (0.65 + 0.45 * twinkle) * (1 - gt * 0.35);

    ctx.globalAlpha = ga;
    ctx.fillStyle = '#fff9d6';
    drawFourPointStar(ctx, gx, gy, gr);
  }

  ctx.restore();
}

const ClearEffects = forwardRef(function ClearEffects(_, ref) {
  const canvasRef = useRef(null);
  const burstsRef = useRef([]);
  const rafRef = useRef(0);
  const timeoutsRef = useRef(new Set());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(window.innerWidth * dpr);
      canvas.height = Math.floor(window.innerHeight * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize);
      cancelAnimationFrame(rafRef.current);
      for (const id of timeoutsRef.current) clearTimeout(id);
      timeoutsRef.current.clear();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    trigger(effect, rect, targetEl) {
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const palette = readPalette();
      burstsRef.current.push(createBurst(effect, rect, palette));

      // Couple the Glitch effect directly to the cleared terminal window
      if (effect === 'Glitch' && targetEl) {
        targetEl.classList.remove('fx-glitch-target');
        void targetEl.offsetWidth;
        targetEl.classList.add('fx-glitch-target');
        const tid = setTimeout(() => {
          targetEl.classList.remove('fx-glitch-target');
          timeoutsRef.current.delete(tid);
        }, 560);
        timeoutsRef.current.add(tid);
      }

      if (rafRef.current) return;

      const tick = (now) => {
        const w = window.innerWidth;
        const h = window.innerHeight;
        ctx.clearRect(0, 0, w, h);

        const next = [];
        for (const burst of burstsRef.current) {
          const t = (now - burst.startedAt) / burst.duration;
          if (t >= 1) continue;
          const clamped = Math.max(0, t);
          if (burst.effect === 'Glitch') drawGlitch(ctx, burst, clamped);
          else if (burst.effect === 'Sparks') drawSparks(ctx, burst, clamped, now);
          else if (burst.effect === 'Shockwave') drawShockwave(ctx, burst, clamped);
          else if (burst.effect === 'Echo') drawEcho(ctx, burst, clamped);
          else if (burst.effect === 'Scanline') drawScanline(ctx, burst, clamped);
          else if (burst.effect === 'Starburst') drawStarburst(ctx, burst, clamped);
          next.push(burst);
        }

        burstsRef.current = next;
        if (next.length > 0) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          ctx.clearRect(0, 0, w, h);
          rafRef.current = 0;
        }
      };

      rafRef.current = requestAnimationFrame(tick);
    },
  }));

  return <canvas ref={canvasRef} className="clear-fx-canvas" aria-hidden="true" />;
});

export default ClearEffects;
