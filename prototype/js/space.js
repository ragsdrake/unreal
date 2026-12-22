// Living backdrop in the same block style: pixel planets, drifting stars, rocks, ships and the warp effect.
(function (root) {
  'use strict';

  function hash(x, y, z) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1103515245);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  function noise(x, y, z) {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const zi = Math.floor(z);
    const ease = (v) => v * v * (3 - 2 * v);
    const u = ease(x - xi);
    const v = ease(y - yi);
    const w = ease(z - zi);
    const mix = (a, b, t) => a + (b - a) * t;
    const c = (i, j, k) => hash(xi + i, yi + j, zi + k);
    return mix(mix(mix(c(0, 0, 0), c(1, 0, 0), u), mix(c(0, 1, 0), c(1, 1, 0), u), v),
      mix(mix(c(0, 0, 1), c(1, 0, 1), u), mix(c(0, 1, 1), c(1, 1, 1), u), v), w);
  }

  const PLANETS = {
    earth: (x, y, z) => {
      if (noise(x * 3.1 + 9, y * 4.2, z * 3.1) > 0.66) return '#eef2fb';
      const land = noise(x * 2.4, y * 2.4, z * 2.4);
      return land > 0.56 ? (land > 0.66 ? '#7fb787' : '#5f9a72') : (land > 0.45 ? '#4a83c2' : '#3568aa');
    },
    mars: (x, y, z) => {
      if (Math.abs(y) > 0.86) return '#f1e4da';
      const n = noise(x * 3, y * 3, z * 3);
      return n > 0.6 ? '#dd9c7b' : n > 0.42 ? '#c4704f' : '#9d5440';
    },
    giant: (x, y, z) => {
      const band = Math.floor((y + noise(x * 2, y * 5, z * 2) * 0.22) * 7);
      return ['#e0c398', '#c9a47a', '#efdcb8', '#b4845f'][((band % 4) + 4) % 4];
    },
    moon: (x, y, z) => (noise(x * 3.5, y * 3.5, z * 3.5) > 0.56 ? '#8f90a0' : '#c4c5cf'),
    jupiter: (x, y, z) => {
      if (z > 0 && (x - 0.3) * (x - 0.3) * 3 + (y - 0.32) * (y - 0.32) * 10 < 0.14) return '#b4604a';
      const band = Math.floor((y + noise(x * 2.2, y * 5, z * 2.2) * 0.2) * 9);
      return ['#e8d3b0', '#c99a72', '#f1e4cc', '#a9785c'][((band % 4) + 4) % 4];
    },
    saturn: (x, y, z) => {
      const band = Math.floor((y + noise(x * 2, y * 4, z * 2) * 0.12) * 6);
      return ['#e9d29a', '#d4b277', '#f2e0b0'][((band % 3) + 3) % 3];
    },
  };

  const SPRITES = {
    ship: {
      rows: ['....bb......', '..bbwwbb....', 'f.bwwwwwwbb.', 'FfbwwccwwwwB', 'f.bwwwwwwbb.', '..bbwwbb....',
        '....bb......'],
      colors: { b: '#8d96c4', w: '#f4efe6', c: '#6fc3e8', B: '#b7b0d6', f: '#f6d37a', F: '#f2a08b' },
    },
    satellite: {
      rows: ['ppp.....ppp', 'pqp..w..pqp', 'ppp.www.ppp', 'pqpwwgwwpqp', 'ppp.www.ppp', 'pqp..w..pqp', 'ppp.....ppp'],
      colors: { p: '#3f74b5', q: '#6fa0dd', w: '#c3ccdf', g: '#f6d37a' },
    },
  };

  const SCENES = {
    hub: { top: '#0f1230', bottom: '#232850', nebula: ['#5a3f8c', '#2f6c8c'], drift: 26 },
    orbit: { top: '#070b1f', bottom: '#152650', nebula: ['#2b4a8c', '#4b3a7a'], drift: 6 },
    mars: { top: '#1c1228', bottom: '#8a4a45', nebula: ['#7a3b4f', '#a5603f'], drift: 3 },
    belt: { top: '#0d0a1f', bottom: '#2a1f42', nebula: ['#6b3f8c', '#2f5c8c'], drift: 9 },
    lunar: { top: '#05060f', bottom: '#1b1e38', nebula: ['#2f4a6c', '#3b3564'], drift: 2 },
    europa: { top: '#040c1c', bottom: '#1c4464', nebula: ['#2f6c8c', '#4b4a8c'], drift: 2 },
    titan: { top: '#241408', bottom: '#b0763c', nebula: ['#a0662f', '#6b3f2c'], drift: 1 },
  };

  function createSpace(shade) {
    const stars = [];
    for (let i = 0; i < 190; i++) {
      stars.push({ u: hash(i, 1, 0), v: hash(i, 2, 0), layer: 1 + (i % 3), phase: hash(i, 3, 0) * 6.28 });
    }

    function planet(ctx, view, kind, cx, cy, radius, cells, angle) {
      const size = (radius * 2) / cells;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let j = 0; j < cells; j++) {
        const y = cy - radius + j * size;
        if (y > view.height || y + size < 0) continue;
        for (let i = 0; i < cells; i++) {
          const x = cx - radius + i * size;
          if (x > view.width || x + size < 0) continue;
          const nx = ((i + 0.5) / cells) * 2 - 1;
          const ny = ((j + 0.5) / cells) * 2 - 1;
          const d = nx * nx + ny * ny;
          if (d > 1) continue;
          const nz = Math.sqrt(1 - d);
          const color = PLANETS[kind](nx * cos + nz * sin, ny, nz * cos - nx * sin);
          const light = -0.5 * nx - 0.6 * ny + 0.62 * nz;
          ctx.fillStyle = shade(color, light > 0.7 ? 0 : light > 0.4 ? -0.18 : light > 0.12 ? -0.38 : -0.62);
          ctx.fillRect(Math.floor(x), Math.floor(y), Math.ceil(size) + 1, Math.ceil(size) + 1);
        }
      }
    }

    function sprite(ctx, name, x, y, pixel, t) {
      const { rows, colors } = SPRITES[name];
      rows.forEach((row, j) => {
        for (let i = 0; i < row.length; i++) {
          const key = row[i];
          if (!colors[key]) continue;
          if ((key === 'f' || key === 'F') && hash(Math.floor(t * 12), i, j) > 0.65) continue;
          ctx.fillStyle = colors[key];
          ctx.fillRect(Math.round(x + i * pixel), Math.round(y + j * pixel), Math.ceil(pixel), Math.ceil(pixel));
        }
      });
    }

    function rock(ctx, x, y, size, angle, color) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.fillStyle = shade(color, -0.35);
      ctx.fillRect(-size / 2, -size / 2, size, size);
      ctx.fillStyle = color;
      ctx.fillRect(-size / 2, -size / 2, size * 0.66, size * 0.66);
      ctx.fillStyle = shade(color, 0.2);
      ctx.fillRect(-size / 2, -size / 2, size * 0.3, size * 0.3);
      ctx.restore();
    }

    function glow(ctx, x, y, radius, color, alpha) {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
      gradient.addColorStop(0, color);
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha;
      ctx.fillStyle = gradient;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      ctx.globalAlpha = 1;
    }

    function shootingStar(ctx, view, t) {
      const period = 4.5;
      const id = Math.floor(t / period);
      const progress = (t - id * period) / 0.9;
      if (progress > 1) return;
      const x = view.width * (0.2 + 0.8 * hash(id, 5, 0)) - progress * 260;
      const y = view.height * 0.4 * hash(id, 6, 0) + progress * 110;
      for (let k = 0; k < 9; k++) {
        ctx.fillStyle = 'rgba(244,239,230,' + (1 - k / 9) * (1 - progress) + ')';
        ctx.fillRect(x + k * 9, y - k * 3.8, 4 - k * 0.3, 4 - k * 0.3);
      }
    }

    function draw(ctx, view, scene, t) {
      const look = SCENES[scene];
      const { width: w, height: h } = view;
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, look.top);
      sky.addColorStop(1, look.bottom);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      glow(ctx, w * (0.25 + 0.05 * Math.sin(t / 17)), h * 0.3, w * 0.45, look.nebula[0], 0.4);
      glow(ctx, w * (0.8 + 0.05 * Math.cos(t / 23)), h * 0.65, w * 0.4, look.nebula[1], 0.35);

      for (const star of stars) {
        const x = (((star.u * w - t * look.drift * star.layer * 0.35) % w) + w) % w;
        const size = star.layer === 3 ? 2.6 : star.layer === 2 ? 1.8 : 1.1;
        const alpha = 0.45 + 0.4 * Math.sin(t * (0.8 + star.layer * 0.4) + star.phase);
        ctx.fillStyle = 'rgba(244,239,230,' + Math.max(0.12, alpha) + ')';
        ctx.fillRect(x, star.v * h, size, size);
      }
      shootingStar(ctx, view, t);

      const unit = Math.min(w, h);
      const cross = (speed, offset, span) => ((((t * speed + offset) % (w + span)) + w + span) % (w + span)) - span;

      if (scene === 'hub') {
        planet(ctx, view, 'earth', w * 0.1, h * 0.88, unit * 0.22, 22, t * 0.09);
        sprite(ctx, 'satellite', cross(14, w * 0.7, 120), h * 0.12 + Math.sin(t / 3) * 6, unit / 190, t);
      } else if (scene === 'orbit') {
        glow(ctx, w * 0.86, h * 0.14, unit * 0.3, '#ffe2a8', 0.85);
        ctx.fillStyle = '#fff3d6';
        ctx.fillRect(w * 0.86 - unit * 0.035, h * 0.14 - unit * 0.035, unit * 0.07, unit * 0.07);
        planet(ctx, view, 'earth', w * 0.5, h + w * 0.44, w * 0.7, 54, t * 0.035);
        sprite(ctx, 'satellite', cross(22, 0, 160), h * 0.2 + Math.sin(t / 2.5) * 8, unit / 150, t);
      } else if (scene === 'mars') {
        planet(ctx, view, 'moon', w * 0.17 + Math.sin(t / 40) * 20, h * 0.2, unit * 0.075, 11, t * 0.2);
        planet(ctx, view, 'moon', w * 0.84, h * 0.33 + Math.sin(t / 31) * 12, unit * 0.035, 7, t * 0.3);
        sprite(ctx, 'ship', cross(16, w * 0.55, 220), h * 0.11 + Math.sin(t) * 3, unit / 120, t);
      } else if (scene === 'belt') {
        glow(ctx, w * 0.1, h * 0.1, unit * 0.16, '#ffd7a0', 0.8);
        planet(ctx, view, 'giant', w * 0.85, h * 0.2, unit * 0.2, 24, t * 0.06);
        for (let k = 0; k < 64; k++) {
          const a = (k / 64) * Math.PI * 2 + t * 0.05;
          if (Math.sin(a) < 0 && Math.abs(Math.cos(a)) < 0.66) continue;
          rock(ctx, w * 0.85 + Math.cos(a) * unit * 0.34, h * 0.2 + Math.sin(a) * unit * 0.08 + Math.cos(a) * unit * 0.04,
            3 + 4 * hash(k, 8, 0), a, '#d9c6a8');
        }
        for (let k = 0; k < 26; k++) {
          const depth = 0.3 + hash(k, 9, 0);
          rock(ctx, cross(9 * depth, hash(k, 10, 0) * (w + 80), 80),
            h * hash(k, 11, 0) + Math.sin(t * 0.4 + k) * 8, 5 + depth * depth * 16,
            t * (hash(k, 12, 0) - 0.5) * 1.2 + k, '#8b7c9c');
        }
      } else if (scene === 'europa') {
        planet(ctx, view, 'jupiter', w * 0.14, h * 0.2, unit * 0.27, 34, t * 0.05);
        planet(ctx, view, 'moon', w * 0.84, h * 0.14 + Math.sin(t / 25) * 8, unit * 0.04, 8, t * 0.25);
        sprite(ctx, 'satellite', cross(18, w * 0.6, 160), h * 0.36 + Math.sin(t / 2.8) * 6, unit / 190, t);
      } else if (scene === 'titan') {
        const cx = w * 0.82;
        const cy = h * 0.2;
        ring(ctx, cx, cy, unit * 0.2, t, true);
        planet(ctx, view, 'saturn', cx, cy, unit * 0.13, 20, t * 0.05);
        ring(ctx, cx, cy, unit * 0.2, t, false);
        sprite(ctx, 'ship', cross(9, w * 0.25, 220), h * 0.12 + Math.sin(t * 0.7) * 4, unit / 130, t);
      } else {
        planet(ctx, view, 'earth', w * 0.82, h * 0.2 + Math.sin(t / 12) * 6, unit * 0.14, 22, t * 0.08);
        sprite(ctx, 'ship', cross(11, w * 0.2, 220), h * 0.1 + Math.sin(t * 0.8) * 3, unit / 140, t);
      }
    }

    // Saturn's ring, drawn as two halves so the planet sits inside it.
    function ring(ctx, cx, cy, radius, t, behind) {
      for (let k = 0; k < 90; k++) {
        const a = (k / 90) * Math.PI * 2 + t * 0.04;
        if ((Math.sin(a) < 0) !== behind) continue;
        const reach = radius * (0.86 + 0.28 * hash(k, 19, 0));
        rock(ctx, cx + Math.cos(a) * reach, cy + Math.sin(a) * reach * 0.22 + Math.cos(a) * reach * 0.12,
          3 + 4 * hash(k, 20, 0), a, '#d9c6a8');
      }
    }

    // Fine dust drifting in front of planet surfaces.
    function dust(ctx, view, scene, t) {
      const tint = { mars: 'rgba(235,175,140,0.35)', lunar: 'rgba(210,212,225,0.22)',
        europa: 'rgba(235,248,255,0.55)', titan: 'rgba(240,190,110,0.32)' }[scene];
      if (!tint) return;
      ctx.fillStyle = tint;
      const snow = scene === 'europa';
      for (let k = 0; k < 34; k++) {
        const speed = 12 + 30 * hash(k, 13, 0);
        const x = (((hash(k, 14, 0) * view.width + t * speed * (snow ? 0.3 : 1)) % view.width) + view.width) % view.width;
        const y = snow ? (hash(k, 15, 0) * view.height + t * speed) % view.height
          : view.height * hash(k, 15, 0) + Math.sin(t + k) * 9;
        const size = 2 + 3 * hash(k, 16, 0);
        ctx.fillRect(x, y, size, size);
      }
    }

    function warp(ctx, view, progress, t) {
      const cx = view.width / 2;
      const cy = view.height / 2;
      const reach = Math.hypot(cx, cy);
      ctx.fillStyle = 'rgba(10,12,34,' + Math.min(0.85, progress * 1.1) + ')';
      ctx.fillRect(0, 0, view.width, view.height);
      ctx.lineCap = 'butt';
      for (let k = 0; k < 130; k++) {
        const angle = hash(k, 17, 0) * Math.PI * 2;
        const r = ((hash(k, 18, 0) + t * (0.3 + progress * 1.4)) % 1) * reach;
        const length = 6 + r * progress * 0.55;
        ctx.strokeStyle = k % 5 ? 'rgba(200,230,255,0.85)' : 'rgba(143,216,189,0.9)';
        ctx.lineWidth = 1 + (r / reach) * 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r);
        ctx.lineTo(cx + Math.cos(angle) * (r + length), cy + Math.sin(angle) * (r + length));
        ctx.stroke();
      }
    }

    return { draw, dust, warp };
  }

  root.SIB_SPACE = { createSpace };
})(this);
