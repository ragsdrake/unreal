// Isometric toy-diorama drawing: flat-shaded boxes, matte pastels, soft contact shadows.
(function (root) {
  'use strict';

  const THEMES = {
    earth: { top: ['#9fcf7c', '#93c572', '#abd888'], meadow: ['#86b567', '#7eac60', '#8fbd6f'], side: '#8a6a4a', rock: '#a9a8b4', plant: '#4f9e63', sky: '#8fc7ee' },
    mars: { top: ['#dd9c7b', '#d39172', '#e3a684'], side: '#9d6253', rock: '#b4705d', plant: '#9cc68f', sky: '#3a2436' },
    orbit: { top: ['#b9c3d8', '#aeb8cf', '#c3ccdf'], side: '#6f7a99', rock: '#8d96b0', plant: '#8fd8bd', sky: '#121a36' },
    belt: { top: ['#9b8f9f', '#8f8394', '#a79baa'], side: '#5d5268', rock: '#7b6f86', plant: '#d9b8ee', sky: '#171329' },
    lunar: { top: ['#c4c5cf', '#b8b9c4', '#cfd0d9'], side: '#7c7d8d', rock: '#9fa0ae', plant: '#a9d8d2', sky: '#141627' },
    europa: { top: ['#cfe6f2', '#c2dcec', '#dcf0f8'], side: '#6b93b8', rock: '#9fc4dc', plant: '#9fe0d0', sky: '#0b2038' },
    titan: { top: ['#d9a15e', '#cd9453', '#e3ae6c'], side: '#8a5a35', rock: '#a8723f', plant: '#c8c87a', sky: '#3a2410' },
  };

  function shade(hex, amount) {
    const n = parseInt(hex.slice(1), 16);
    const mix = amount > 0 ? 255 : 0;
    const k = Math.abs(amount);
    const channel = (shift) => Math.round(((n >> shift) & 255) * (1 - k) + mix * k);
    return 'rgb(' + channel(16) + ',' + channel(8) + ',' + channel(0) + ')';
  }

  function createRenderer(canvas) {
    const ctx = canvas.getContext('2d');
    const view = { tw: 64, th: 32, ox: 0, oy: 0, width: 0, height: 0 };
    // Where this frame's name tags sit, so that they can keep out of each other's way.
    let placed = [];

    function fit(cols, rows, headroom) {
      const ratio = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const spanX = (cols + rows) / 2;
      const spanY = (cols + rows) / 4 + headroom / 2;
      view.tw = Math.max(20, Math.min((width - 24) / spanX, (height - 24) / spanY, 96));
      view.th = view.tw / 2;
      view.width = width;
      view.height = height;
      placed = [];
      view.ox = width / 2 - ((cols - rows) / 2) * (view.tw / 2);
      view.oy = (height - spanY * view.tw) / 2 + (headroom / 2) * view.tw;
    }

    function project(x, y, z) {
      return [view.ox + ((x - y) * view.tw) / 2, view.oy + ((x + y) * view.th) / 2 - (z || 0) * view.th];
    }

    function unproject(sx, sy) {
      const a = (sx - view.ox) / (view.tw / 2);
      const b = (sy - view.oy) / (view.th / 2);
      return [(a + b) / 2, (b - a) / 2];
    }

    function polygon(points, fill) {
      ctx.beginPath();
      points.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = fill;
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    function box(x, y, z, w, d, h, color) {
      const top = z + h;
      polygon([project(x, y + d, top), project(x + w, y + d, top), project(x + w, y + d, z), project(x, y + d, z)],
        shade(color, -0.12));
      polygon([project(x + w, y, top), project(x + w, y + d, top), project(x + w, y + d, z), project(x + w, y, z)],
        shade(color, -0.27));
      polygon([project(x, y, top), project(x + w, y, top), project(x + w, y + d, top), project(x, y + d, top)],
        shade(color, 0.07));
    }

    function shadow(x, y, z, radius) {
      const [sx, sy] = project(x, y, z);
      const r = (radius * view.tw) / 2;
      const gradient = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
      gradient.addColorStop(0, 'rgba(20,16,48,0.34)');
      gradient.addColorStop(1, 'rgba(20,16,48,0)');
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(1, 0.5);
      ctx.translate(-sx, -sy);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Blocky crew member: 4 stepped walk frames, 2 work frames. `air` lifts the body above its shadow.
    function character(px, py, ground, frame, mode, air, jetpack, suit) {
      shadow(px, py, ground, 0.55 / (1 + air * 0.6));
      const z = ground + air;
      const swing = mode === 'walk' ? [0.09, 0, -0.09, 0][frame % 4] : 0;
      const bob = mode === 'walk' && frame % 2 ? 0.06 : 0;
      const x = px - 0.17;
      const y = py - 0.17;
      box(x, y + 0.03 - swing, z, 0.13, 0.14, 0.34, '#4b5182');
      box(x + 0.21, y + 0.03 + swing, z, 0.13, 0.14, 0.34, '#4b5182');
      const lift = mode === 'work' ? (frame % 2 ? 0.22 : 0.08) : 0;
      if (jetpack) {
        box(x + 0.05, y - 0.13, z + 0.38, 0.24, 0.13, 0.42, '#8d96c4');
        if (air > 0.05) flame(px, py - 0.22, z + 0.38, frame);
      }
      const trim = suit || '#f2a08b';
      box(x - 0.1, y + 0.06 + swing, z + 0.36 + bob + lift, 0.09, 0.11, 0.34, trim);
      box(x, y, z + 0.34 + bob, 0.34, 0.26, 0.46, '#f4efe6');
      if (suit) box(x + 0.02, y + 0.26, z + 0.46 + bob, 0.3, 0.02, 0.12, suit);
      box(x + 0.35, y + 0.06 - swing, z + 0.36 + bob + lift, 0.09, 0.11, 0.34, trim);
      box(x - 0.02, y - 0.03, z + 0.82 + bob, 0.38, 0.34, 0.36, '#f4efe6');
      box(x + 0.03, y + 0.3, z + 0.9 + bob, 0.28, 0.03, 0.2, '#6fc3e8');
    }

    // Stepped block flame pointing down.
    function flame(x, y, z, frame) {
      const length = 2 + (frame % 2);
      for (let i = 1; i <= length; i++) {
        const size = 0.16 - i * 0.03;
        box(x - size / 2, y - size / 2, z - i * 0.11, size, size, 0.09, i === 1 ? '#f6d37a' : '#f2a08b');
      }
    }

    // Bouncing block arrow over the next thing to tap, with a ring pulsing where the finger should go.
    function marker(x, y, z, t, tapZ) {
      if (tapZ !== undefined) {
        const [tx, ty] = project(x, y, tapZ);
        const pulse = (t * 1.2) % 1;
        ctx.strokeStyle = 'rgba(246,211,122,' + (1 - pulse).toFixed(2) + ')';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(tx, ty, view.tw * (0.2 + pulse * 0.45), view.th * (0.2 + pulse * 0.45), 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      const [sx, sy] = project(x, y, z);
      const unit = Math.max(5, view.tw / 9);
      const top = sy - unit * 8 + Math.round(Math.sin(t * 5) * 2) * (unit / 2);
      const rows = [[2, 0], [2, 1], [2, 2], [8, 3], [6, 4], [4, 5], [2, 6]];
      ctx.fillStyle = '#1d2140';
      for (const [width, row] of rows) {
        ctx.fillRect(sx - (width * unit) / 2 - 2, top + row * unit - 2, width * unit + 4, unit + 4);
      }
      ctx.fillStyle = '#f6d37a';
      for (const [width, row] of rows) ctx.fillRect(sx - (width * unit) / 2, top + row * unit, width * unit, unit + 0.5);
    }

    // loose: rising reward numbers, which may cross other tags without pushing them around.
    function label(x, y, z, text, color, loose) {
      let [sx, sy] = project(x, y, z);
      ctx.font = '700 ' + Math.max(10, Math.min(13, view.tw / 5)) + 'px "Chakra Petch", system-ui, sans-serif';
      const width = ctx.measureText(text).width + 12;
      const left = Math.max(2, Math.min(view.width - width - 2, sx - width / 2));
      if (!loose) {
        const hits = () => placed.find((o) => left < o.left + o.width && left + width > o.left && Math.abs(sy - o.sy) < 21);
        for (let other = hits(); other; other = hits()) sy = other.sy - 21;
        placed.push({ left, width, sy });
      }
      ctx.fillStyle = 'rgba(24,26,52,0.86)';
      ctx.beginPath();
      ctx.roundRect(left, sy - 10, width, 20, 6);
      ctx.fill();
      ctx.fillStyle = color || '#f4efe6';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillText(text, left + 6, sy + 1);
    }

    function disc(sx, sy, radius, fill) {
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.arc(sx, sy, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    return { ctx, view, fit, project, unproject, polygon, box, shadow, character, flame, marker, label, disc, shade,
      THEMES };
  }

  // A block plant. look = {shape, color, accent}; stage runs from 0 (seed) to 1 (ripe).
  function flora(r, x, y, z, look, stage, t) {
    const k = 0.3 + 0.7 * stage;
    const ripe = stage >= 1;
    const leaf = '#7fbf8e';
    const { color, accent, shape } = look;
    // A cube centred on the tile, offset by (dx, dy).
    const cube = (dx, dy, dz, w, h, c) => r.box(x + 0.5 + dx - w / 2, y + 0.5 + dy - w / 2, z + dz, w, w, h, c);
    const sway = Math.floor(t * 1.5 + x + y) % 2 ? 0.02 : 0;
    if (stage < 0.2) {
      cube(0, 0, 0, 0.12, 0.08, leaf);
      cube(0, 0, 0.08, 0.06, 0.08, color);
    } else if (shape === 'bulb') {
      cube(0, 0, 0, 0.1, 0.34 * k, leaf);
      cube(-0.14, 0.05, 0.08 * k, 0.16 * k, 0.07, leaf);
      cube(0.14, -0.05, 0.16 * k, 0.16 * k, 0.07, leaf);
      cube(sway, 0, 0.34 * k, 0.34 * k, 0.3 * k, color);
      if (ripe) cube(sway, 0, 0.64, 0.14, 0.1, accent);
    } else if (shape === 'fern') {
      for (const [dx, dy, h] of [[-0.17, -0.17, 0.5], [-0.17, 0.17, 0.36], [0.17, -0.17, 0.4], [0, 0, 0.66],
        [0.17, 0.17, 0.3]]) {
        cube(dx * k, dy * k, 0, 0.1, h * k, leaf);
        cube(dx * k * 1.25 + sway, dy * k * 1.25, h * k, 0.18 * k, 0.09, ripe && !dx ? accent : color);
      }
    } else if (shape === 'stalk') {
      for (let i = 0; i < 3; i++) cube(i % 2 ? sway : 0, 0, i * 0.24 * k, i % 2 ? 0.2 : 0.13, 0.24 * k, i % 2 ? color : leaf);
      cube(sway, 0, 0.72 * k, 0.24 * k, 0.2 * k, color);
      if (ripe) cube(sway, 0, 0.92, 0.12, 0.14, accent);
    } else if (shape === 'crystal') {
      r.ctx.globalAlpha = 0.92;
      for (const [dx, dy, h, w] of [[-0.12, -0.1, 0.85, 0.18], [0.14, -0.08, 0.55, 0.15], [-0.04, 0.16, 0.42, 0.14]]) {
        cube(dx, dy, 0, w * k, h * k, color);
        cube(dx, dy, h * k, w * k * 0.6, 0.1 * k, accent);
      }
      r.ctx.globalAlpha = 1;
    } else if (shape === 'star') {
      cube(0, 0, 0, 0.09, 0.55 * k, leaf);
      cube(-0.12, 0.04, 0.12 * k, 0.14 * k, 0.06, leaf);
      const top = 0.55 * k;
      cube(sway - 0.2 * k, 0, top, 0.2 * k, 0.1 * k, color);
      cube(sway, -0.2 * k, top, 0.2 * k, 0.1 * k, color);
      cube(sway, 0, top + 0.04, 0.2 * k, 0.16 * k, accent);
      cube(sway + 0.2 * k, 0, top, 0.2 * k, 0.1 * k, color);
      cube(sway, 0.2 * k, top, 0.2 * k, 0.1 * k, color);
    } else if (shape === 'cap') {
      cube(0, 0, 0, 0.15, 0.42 * k, accent);
      cube(sway, 0, 0.42 * k, 0.6 * k, 0.13 * k, color);
      cube(sway, 0, 0.55 * k, 0.38 * k, 0.1 * k, color);
      cube(sway - 0.08, -0.04, 0.65 * k, 0.08, 0.04, accent);
      cube(sway + 0.1, 0.08, 0.65 * k, 0.08, 0.04, accent);
    } else {
      const turns = Math.max(2, Math.round(7 * k));
      cube(0, 0, 0, 0.07, turns * 0.11, leaf);
      for (let i = 0; i < turns; i++) {
        const angle = i * 1.7;
        cube(Math.cos(angle) * 0.16, Math.sin(angle) * 0.16, i * 0.11, 0.13, 0.1, i % 2 ? color : leaf);
      }
      if (ripe) cube(0, 0, turns * 0.11, 0.18, 0.14, accent);
    }
    if (ripe) cube(0.22, -0.22, 1.02 + Math.sin(t * 4 + x) * 0.06, 0.07, 0.07, '#f6d37a');
  }

  // Gold motes around a radiant plant.
  function radiance(r, x, y, z, t) {
    for (let i = 0; i < 4; i++) {
      const angle = t * 1.8 + i * 1.57;
      const h = 0.2 + ((t * 0.5 + i * 0.27) % 0.9);
      r.box(x + 0.47 + Math.cos(angle) * 0.34, y + 0.47 + Math.sin(angle) * 0.34, z + h, 0.07, 0.07, 0.07, '#ffe08a');
    }
  }

  // Finds and world events lying on a tile. o.age is seconds since it appeared.
  const finds = {
    meteor(r, x, y, z, t, o) {
      const fall = Math.max(0, 1.2 - o.age);
      const h = z + fall * 6;
      const ox = x - fall * 1.6;
      r.shadow(x + 0.55, y + 0.55, z, 0.9 / (1 + fall));
      if (fall > 0) {
        for (let i = 4; i >= 1; i--) {
          const size = 0.34 - i * 0.055;
          r.box(ox + 0.35 - i * 0.22, y + 0.35, h + 0.2 + i * 0.5, size, size, size, i % 2 ? '#f6d37a' : '#f08a5d');
        }
      }
      r.box(ox + 0.24, y + 0.26, h, 0.5, 0.46, 0.34, '#5a4a62');
      r.box(ox + 0.32, y + 0.34, h + 0.34, 0.28, 0.26, 0.16, '#6f5c76');
      r.box(ox + 0.56, y + 0.72, h + 0.08, 0.14, 0.03, 0.14, '#f08a5d');
      r.box(ox + 0.74, y + 0.42, h + 0.1, 0.03, 0.14, 0.12, '#f6d37a');
    },
    pod(r, x, y, z, t) {
      const h = z + 0.55 + Math.sin(t * 1.6) * 0.18;
      r.shadow(x + 0.55, y + 0.55, z, 0.5);
      r.box(x + 0.26, y + 0.28, h, 0.48, 0.44, 0.36, '#f4efe6');
      r.box(x + 0.24, y + 0.26, h + 0.13, 0.52, 0.48, 0.09, '#f2a08b');
      r.box(x + 0.44, y + 0.46, h + 0.36, 0.1, 0.1, 0.12, Math.floor(t * 4) % 2 ? '#8fd8bd' : '#4b5182');
    },
    geyser(r, x, y, z, t) {
      r.box(x + 0.12, y + 0.12, z, 0.76, 0.76, 0.08, '#6b93b8');
      r.box(x + 0.28, y + 0.28, z + 0.08, 0.44, 0.44, 0.04, '#1c4464');
      for (let i = 0; i < 9; i++) {
        const rise = (t * 1.3 + i / 9) % 1;
        const size = 0.3 - rise * 0.2;
        const drift = Math.sin(i * 2.4) * rise * 0.45;
        r.box(x + 0.5 - size / 2 + drift, y + 0.5 - size / 2 + Math.cos(i * 2.4) * rise * 0.45,
          z + 0.1 + Math.sin(rise * 2.4) * 1.7, size, size, size, i % 2 ? '#eef9ff' : '#bfe9f5');
      }
    },
    devil(r, x, y, z, t) {
      r.shadow(x + 0.5, y + 0.5, z, 0.8);
      for (let i = 0; i < 26; i++) {
        const up = i / 26;
        const angle = t * 7 + i * 0.9;
        const radius = 0.1 + up * 0.38;
        const size = 0.08 + up * 0.1;
        r.box(x + 0.5 + Math.cos(angle) * radius - size / 2, y + 0.5 + Math.sin(angle) * radius - size / 2,
          z + up * 1.7, size, size, size * 0.8, ['#e3a684', '#c4704f', '#f1d2bb'][i % 3]);
      }
    },
    crystal(r, x, y, z, t, o) {
      const drop = Math.max(0, 1.2 - o.age) * 4;
      const h = z + drop + 0.12 + Math.sin(t * 2 + x * 3) * 0.07;
      r.shadow(x + 0.5, y + 0.5, z, 0.45);
      r.box(x + 0.4, y + 0.4, h, 0.2, 0.2, 0.34, '#d9b8ee');
      r.box(x + 0.45, y + 0.45, h + 0.34, 0.1, 0.1, 0.12, '#f4efe6');
      r.box(x + 0.6, y + 0.56, h, 0.12, 0.12, 0.2, '#9cc4f0');
    },
    puddle(r, x, y, z, t, o) {
      const grow = Math.min(1, o.age / 0.8);
      const size = 0.72 * grow;
      r.box(x + 0.5 - size / 2, y + 0.5 - size / 2, z, size, size, 0.05, '#4f9f8a');
      r.box(x + 0.5 - size / 4, y + 0.5 - size / 4, z + 0.05, size / 2, size / 2, 0.01, '#8fd8bd');
      const fall = (t * 1.4 + x * 0.37 + y * 0.61) % 1;
      r.box(x + 0.46, y + 0.46, z + (1 - fall) * 2.2, 0.08, 0.08, 0.18, '#a9e8d4');
    },
    rainpool(r, x, y, z, t, o) {
      const grow = Math.min(1, o.age / 0.8);
      const size = 0.72 * grow;
      r.box(x + 0.5 - size / 2, y + 0.5 - size / 2, z, size, size, 0.05, '#4f97cc');
      r.box(x + 0.5 - size / 4, y + 0.5 - size / 4, z + 0.05, size / 2, size / 2, 0.01, '#a9dcf5');
      const fall = (t * 1.4 + x * 0.37 + y * 0.61) % 1;
      r.box(x + 0.46, y + 0.46, z + (1 - fall) * 2.2, 0.07, 0.07, 0.18, '#cdeaff');
    },
    relic(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.8);
      r.box(x + 0.2, y + 0.3, z, 0.6, 0.4, 0.1, '#7c7d8d');
      r.box(x + 0.32, y + 0.38, z + 0.1, 0.36, 0.22, 0.6, '#d8b45c');
      r.box(x + 0.4, y + 0.6, z + 0.26, 0.2, 0.02, 0.28, '#8fd8bd');
      r.box(x + 0.47, y + 0.62, z + 0.22, 0.06, 0.02, 0.36, '#3d4470');
      r.box(x + 0.45, y + 0.45, z + 0.95 + Math.sin(t * 3) * 0.08, 0.1, 0.1, 0.1, '#ffe08a');
    },
  };

  // Props. Each takes the renderer, a tile position and ground height; t is animation time in seconds.
  const props = {
    tree(r, x, y, z, t, o) {
      const s = o.scale;
      const sway = Math.floor(t * 0.8 + x + y) % 2 ? 0.03 : 0;
      r.shadow(x + 0.5, y + 0.5, z, 0.9 * s);
      r.box(x + 0.4, y + 0.4, z, 0.2, 0.2, 0.55 * s, '#8a6a4a');
      r.box(x + 0.12 + sway, y + 0.12, z + 0.5 * s, 0.76, 0.76, 0.5 * s, '#5fae6e');
      r.box(x + 0.24 + sway, y + 0.24, z + 1 * s, 0.52, 0.52, 0.36 * s, '#7cc486');
    },
    // The research ship parked beside Earth Base.
    lander(r, x, y, z, t) {
      // Its landing pad, with yellow corner marks.
      r.box(x - 0.2, y - 0.25, z, 1.7, 2.35, 0.05, '#9ea6b8');
      for (const [dx, dy] of [[-0.12, -0.17], [1.2, -0.17], [-0.12, 1.85], [1.2, 1.85]]) {
        r.box(x + dx, y + dy, z + 0.05, 0.22, 0.16, 0.02, '#f6d37a');
      }
      for (const [dx, dy] of [[0.15, 0.2], [0.95, 0.2], [0.15, 1.5], [0.95, 1.5]]) {
        r.box(x + dx, y + dy, z + 0.05, 0.12, 0.12, 0.2, '#4b5182');
      }
      r.box(x, y, z + 0.25, 1.25, 1.8, 0.6, '#c3ccdf');
      r.box(x + 0.15, y + 0.2, z + 0.85, 0.95, 1.2, 0.42, '#f4efe6');
      r.box(x + 0.35, y + 1.4, z + 0.85, 0.55, 0.4, 0.3, '#6fc3e8');
      r.box(x + 0.2, y + 1.8, z + 0.42, 0.85, 0.04, 0.22, '#f2a08b');
      r.box(x + 0.55, y + 0.45, z + 1.27, 0.1, 0.1, 0.45, '#8d96c4');
      r.box(x + 0.52, y + 0.42, z + 1.72, 0.16, 0.16, 0.14, Math.floor(t * 2) % 2 ? '#f6d37a' : '#f08a5d');
    },
    // The base hut: white walls, a stepped red roof, a door and a lit window.
    hut(r, x, y, z) {
      r.shadow(x + 0.8, y + 0.8, z, 1.5);
      r.box(x, y, z, 1.25, 1.15, 0.72, '#f4efe6');
      r.box(x - 0.1, y - 0.1, z + 0.72, 1.45, 1.35, 0.14, '#d9705f');
      r.box(x + 0.1, y + 0.1, z + 0.86, 1.05, 0.95, 0.16, '#e48f7d');
      r.box(x + 0.32, y + 0.32, z + 1.02, 0.6, 0.5, 0.14, '#d9705f');
      r.box(x + 0.2, y + 1.15, z, 0.34, 0.03, 0.46, '#8a6a4a');
      r.box(x + 0.72, y + 1.15, z + 0.24, 0.32, 0.03, 0.26, '#8fd0f0');
      r.box(x + 1.25, y + 0.3, z + 0.24, 0.03, 0.4, 0.26, '#8fd0f0');
      r.box(x + 0.9, y + 0.25, z + 1.0, 0.16, 0.16, 0.34, '#9ea6b8');
    },
    bush(r, x, y, z) {
      r.shadow(x + 0.45, y + 0.45, z, 0.55);
      r.box(x + 0.16, y + 0.2, z, 0.52, 0.46, 0.26, '#5fae6e');
      r.box(x + 0.28, y + 0.3, z + 0.26, 0.3, 0.28, 0.18, '#7cc486');
      r.box(x + 0.62, y + 0.56, z, 0.2, 0.2, 0.18, '#7cc486');
      r.box(x + 0.3, y + 0.68, z + 0.18, 0.09, 0.04, 0.09, '#f2a0b4');
    },
    fence(r, x, y, z, t, o) {
      const alongX = o.along === 'x';
      r.box(x + 0.45, y + 0.45, z, 0.1, 0.1, 0.36, '#c98a5e');
      r.box(x + (alongX ? 0 : 0.47), y + (alongX ? 0.47 : 0), z + 0.22, alongX ? 1 : 0.06, alongX ? 0.06 : 1, 0.07,
        '#e0ae7c');
    },
    planter(r, x, y, z, t, o) {
      r.shadow(x + 0.55, y + 0.55, z, 0.85);
      r.box(x + 0.08, y + 0.12, z, 0.84, 0.76, 0.24, '#d9896f');
      r.box(x + 0.14, y + 0.18, z + 0.24, 0.72, 0.64, 0.03, '#6b4a3a');
      if (o.look) flora(r, x, y, z + 0.27, o.look, o.stage, t);
      if (o.radiant) radiance(r, x, y, z + 0.27, t);
    },
    trader(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.7);
      const bob = Math.floor(t * 2) % 2 ? 0.04 : 0;
      r.box(x + 0.28, y + 0.3, z, 0.44, 0.4, 0.5, '#6d5a96');
      r.box(x + 0.3, y + 0.32, z + 0.5, 0.4, 0.36, 0.08, '#f6d37a');
      r.box(x + 0.3, y + 0.32, z + 0.58 + bob, 0.4, 0.36, 0.34, '#9cd6a5');
      r.box(x + 0.37, y + 0.68, z + 0.72 + bob, 0.09, 0.02, 0.09, '#1d2140');
      r.box(x + 0.55, y + 0.68, z + 0.72 + bob, 0.09, 0.02, 0.09, '#1d2140');
      r.box(x + 0.22, y + 0.26, z + 0.92 + bob, 0.56, 0.48, 0.08, '#d9896f');
      r.box(x + 0.36, y + 0.36, z + 1 + bob, 0.28, 0.28, 0.16, '#d9896f');
      r.box(x + 0.76, y + 0.44, z + 0.2, 0.2, 0.2, 0.22, '#d8a86d');
    },
    tradership(r, x, y, z, t) {
      const h = z + Math.sin(t * 1.2) * 0.12;
      r.box(x + 0.3, y - 0.5, h + 0.1, 0.9, 0.5, 0.18, '#8d96c4');
      r.box(x + 0.1, y, h, 1.3, 2.1, 0.55, '#d9896f');
      r.box(x + 0.25, y + 0.2, h + 0.55, 1, 1.3, 0.4, '#e4bb82');
      r.box(x + 0.45, y + 1.5, h + 0.55, 0.6, 0.45, 0.28, '#6fc3e8');
      r.box(x + 0.3, y + 2.1, h + 0.1, 0.9, 0.5, 0.18, '#8d96c4');
      r.box(x + 0.6, y + 0.5, h + 0.95, 0.12, 0.12, 0.5, '#c3ccdf');
      r.box(x + 0.57, y + 0.47, h + 1.45, 0.18, 0.18, 0.16, Math.floor(t * 3) % 2 ? '#f6d37a' : '#f08a5d');
      r.flame(x + 0.45, y + 0.2, h, Math.floor(t * 12));
      r.flame(x + 1.05, y + 1.8, h, Math.floor(t * 10));
    },
    rug(r, x, y, z, t, o) {
      r.box(x + 0.08, y + 0.08, z, o.w - 0.16, o.d - 0.16, 0.03, '#6d5a96');
      r.box(x + 0.26, y + 0.26, z + 0.03, o.w - 0.52, o.d - 0.52, 0.01, '#8fa0d8');
      r.box(x + o.w / 2 - 0.18, y + o.d / 2 - 0.18, z + 0.04, 0.36, 0.36, 0.01, '#f6d37a');
    },
    lamp(r, x, y, z, t) {
      r.shadow(x + 0.5, y + 0.5, z, 0.4);
      r.box(x + 0.32, y + 0.32, z, 0.36, 0.36, 0.14, '#4b5182');
      r.box(x + 0.35, y + 0.35, z + 0.14, 0.3, 0.3, 0.8, '#7a4c86');
      for (let i = 0; i < 3; i++) {
        const up = 0.2 + (Math.sin(t * (0.6 + i * 0.25) + i * 2.1) + 1) * 0.29;
        r.box(x + 0.4 + (i % 2) * 0.08, y + 0.64, z + up, 0.13, 0.02, 0.13, i % 2 ? '#f6d37a' : '#f08a5d');
      }
      r.box(x + 0.34, y + 0.34, z + 0.94, 0.32, 0.32, 0.12, '#4b5182');
    },
    aquarium(r, x, y, z, t) {
      r.box(x + 0.1, y + 0.2, z, 1.8, 0.6, 0.34, '#6f7a99');
      r.box(x + 0.14, y + 0.24, z + 0.34, 1.72, 0.52, 0.55, '#3f8fb8');
      for (let i = 0; i < 4; i++) {
        const sway = Math.sin(t * 1.4 + i * 1.7) * 0.04;
        r.box(x + 0.3 + i * 0.42 + sway, y + 0.76, z + 0.36, 0.08, 0.02, 0.22 + (i % 2) * 0.14, '#8fd8bd');
      }
      for (let i = 0; i < 2; i++) {
        const along = 0.25 + ((t * (0.16 + i * 0.07) + i * 0.5) % 1) * 1.35;
        r.box(x + along, y + 0.77, z + 0.5 + i * 0.18, 0.14, 0.02, 0.08, i ? '#f6d37a' : '#f2a08b');
      }
      r.box(x + 0.12, y + 0.22, z + 0.89, 1.76, 0.56, 0.08, '#c3ccdf');
    },
    arcade(r, x, y, z, t) {
      r.shadow(x + 0.5, y + 0.5, z, 0.8);
      r.box(x + 0.1, y + 0.16, z, 0.62, 0.68, 0.7, '#7a4c86');
      r.box(x + 0.1, y + 0.16, z + 0.7, 0.4, 0.68, 0.75, '#6d5a96');
      r.box(x + 0.5, y + 0.24, z + 0.82, 0.03, 0.52, 0.45, Math.floor(t * 2) % 2 ? '#8fd8bd' : '#6fc3e8');
      r.box(x + 0.56, y + 0.3, z + 0.7, 0.1, 0.1, 0.1, '#f6d37a');
      r.box(x + 0.56, y + 0.56, z + 0.7, 0.1, 0.1, 0.06, '#f08a5d');
      r.box(x + 0.1, y + 0.16, z + 1.45, 0.46, 0.68, 0.14, '#f6d37a');
    },
    telescope(r, x, y, z, t) {
      r.shadow(x + 0.5, y + 0.5, z, 0.55);
      r.box(x + 0.3, y + 0.3, z, 0.08, 0.08, 0.5, '#4b5182');
      r.box(x + 0.62, y + 0.36, z, 0.08, 0.08, 0.5, '#4b5182');
      r.box(x + 0.42, y + 0.64, z, 0.08, 0.08, 0.5, '#4b5182');
      r.box(x + 0.38, y + 0.38, z + 0.46, 0.24, 0.24, 0.16, '#8d96c4');
      for (let i = 0; i < 4; i++) {
        r.box(x + 0.34 + i * 0.15, y + 0.38, z + 0.6 + i * 0.09, 0.2, 0.22, 0.2, i === 3 ? '#f6d37a' : '#f4efe6');
      }
    },
    // o.px/o.py are the smooth position between two tiles.
    cat(r, x, y, z, t, o) {
      const px = o.px;
      const py = o.py;
      const fur = '#f0a45c';
      r.shadow(px + 0.5, py + 0.5, z, 0.4);
      if (o.asleep) {
        const breath = Math.sin(t * 2) * 0.015;
        r.box(px + 0.26, py + 0.34, z, 0.46, 0.32, 0.2 + breath, fur);
        r.box(px + 0.58, py + 0.44, z + 0.04, 0.22, 0.24, 0.2, fur);
        r.box(px + 0.62, py + 0.68, z + 0.12, 0.12, 0.02, 0.02, '#3d2d35');
        return;
      }
      const step = o.moving && Math.floor(t * 8) % 2 ? 0.05 : 0;
      r.box(px + 0.3, py + 0.38, z + step, 0.08, 0.08, 0.12, '#c97f43');
      r.box(px + 0.56, py + 0.38, z + 0.05 - step, 0.08, 0.08, 0.12, '#c97f43');
      r.box(px + 0.26, py + 0.36, z + 0.12, 0.44, 0.28, 0.2, fur);
      r.box(px + 0.2, py + 0.46, z + 0.26, 0.07, 0.07, 0.28 + Math.sin(t * 3) * 0.04, '#c97f43');
      r.box(px + 0.56, py + 0.36, z + 0.24, 0.26, 0.28, 0.24, fur);
      r.box(px + 0.58, py + 0.37, z + 0.48, 0.07, 0.07, 0.09, '#c97f43');
      r.box(px + 0.58, py + 0.55, z + 0.48, 0.07, 0.07, 0.09, '#c97f43');
      r.box(px + 0.82, py + 0.41, z + 0.35, 0.02, 0.06, 0.06, '#1d2140');
      r.box(px + 0.82, py + 0.53, z + 0.35, 0.02, 0.06, 0.06, '#1d2140');
    },
    crate(r, x, y, z, t) {
      const lift = Math.abs(Math.sin(t * 2.4)) * 0.07;
      r.shadow(x + 0.5, y + 0.5, z, 0.65);
      r.box(x + 0.2, y + 0.2, z + lift, 0.6, 0.6, 0.5, '#d8a86d');
      r.box(x + 0.44, y + 0.18, z + lift, 0.12, 0.64, 0.52, '#8fd8bd');
      r.box(x + 0.18, y + 0.44, z + lift, 0.64, 0.12, 0.52, '#8fd8bd');
      r.box(x + 0.42, y + 0.42, z + lift + 0.52, 0.16, 0.16, 0.12, '#f6d37a');
    },
    sprig(r, x, y, z, t) {
      const h = z + 0.55 + Math.sin(t * 3) * 0.08;
      r.shadow(x + 0.5, y + 0.5, z, 0.3);
      r.box(x + 0.38, y + 0.38, h, 0.24, 0.24, 0.22, '#f4efe6');
      r.box(x + 0.42, y + 0.62, h + 0.07, 0.16, 0.02, 0.09, '#8fd8bd');
      r.box(x + 0.48, y + 0.48, h + 0.22, 0.04, 0.04, 0.14, '#4b5182');
      r.box(x + 0.45, y + 0.45, h + 0.36, 0.1, 0.1, 0.07, '#7fbf8e');
      r.box(x + 0.48, y + 0.48, h - 0.12, 0.05, 0.05, 0.08, Math.floor(t * 10) % 2 ? '#f6d37a' : '#f2a08b');
    },
    wild(r, x, y, z, t, o) {
      r.shadow(x + 0.55, y + 0.55, z, 0.75);
      r.box(x + 0.2, y + 0.62, z, 0.14, 0.14, 0.1, o.theme.rock);
      flora(r, x, y, z, o.look, o.stage, t);
      r.box(x + 0.68, y + 0.66, z, 0.12, 0.12, 0.14, o.theme.plant);
    },
    debris(r, x, y, z, t, o) {
      // Flickers shortly before it is gone.
      if (o.left < 6 && Math.floor(o.left * 6) % 2) r.ctx.globalAlpha = 0.45;
      finds[o.kind](r, x, y, z, t, o);
      r.ctx.globalAlpha = 1;
    },
    console(r, x, y, z) {
      r.box(x + 0.05, y + 0.1, z, 1.9, 0.7, 0.6, '#8d96c4');
      r.box(x + 0.2, y + 0.15, z + 0.6, 0.7, 0.12, 0.55, '#3d4470');
      r.box(x + 1.1, y + 0.15, z + 0.6, 0.7, 0.12, 0.55, '#3d4470');
      r.box(x + 0.28, y + 0.27, z + 0.72, 0.54, 0.02, 0.32, '#8fd8bd');
      r.box(x + 1.18, y + 0.27, z + 0.72, 0.54, 0.02, 0.32, '#9cc4f0');
      r.box(x + 0.5, y + 0.55, z + 0.6, 1, 0.2, 0.08, '#f6d37a');
    },
    genelab(r, x, y, z, t) {
      r.box(x + 0.05, y + 0.1, z, 1.9, 0.75, 0.55, '#e7e2f2');
      r.box(x + 0.2, y + 0.2, z + 0.55, 0.5, 0.45, 0.12, '#6f7a99');
      const glow = Math.floor(t * 2) % 2 ? '#a5e6b4' : '#94dba6';
      r.box(x + 0.25, y + 0.25, z + 0.67, 0.4, 0.35, 0.75, glow);
      r.box(x + 0.2, y + 0.2, z + 1.42, 0.5, 0.45, 0.1, '#6f7a99');
      r.box(x + 1, y + 0.3, z + 0.55, 0.14, 0.14, 0.34, '#f2a08b');
      r.box(x + 1.3, y + 0.3, z + 0.55, 0.14, 0.14, 0.24, '#9cc4f0');
      r.box(x + 1.6, y + 0.3, z + 0.55, 0.14, 0.14, 0.42, '#d9b8ee');
    },
    cargo(r, x, y, z) {
      r.box(x + 0.1, y + 0.1, z, 0.8, 0.8, 0.65, '#d8a86d');
      r.box(x + 0.15, y + 1.05, z, 0.75, 0.8, 0.5, '#c99a62');
      r.box(x + 0.2, y + 0.3, z + 0.65, 0.6, 0.6, 0.45, '#e4bb82');
      r.box(x + 0.9, y + 0.35, z + 0.25, 0.03, 0.3, 0.2, '#f6d37a');
    },
    workshop(r, x, y, z) {
      r.box(x + 0.1, y + 0.05, z, 0.7, 0.9, 0.6, '#e48f7d');
      r.box(x + 0.15, y + 0.15, z + 0.6, 0.5, 0.25, 0.14, '#4b5182');
      r.box(x + 0.3, y + 0.55, z + 0.6, 0.1, 0.3, 0.1, '#c3ccdf');
    },
    bed(r, x, y, z) {
      r.box(x + 0.1, y + 0.1, z, 0.85, 1.7, 0.35, '#6f7a99');
      r.box(x + 0.14, y + 0.6, z + 0.35, 0.77, 1.16, 0.14, '#9cc4f0');
      r.box(x + 0.22, y + 0.18, z + 0.35, 0.6, 0.36, 0.14, '#f4efe6');
    },
    pot(r, x, y, z) {
      r.shadow(x + 0.5, y + 0.5, z, 0.6);
      r.box(x + 0.3, y + 0.3, z, 0.4, 0.4, 0.34, '#d9896f');
      r.box(x + 0.34, y + 0.34, z + 0.34, 0.32, 0.32, 0.3, '#7fbf8e');
      r.box(x + 0.42, y + 0.42, z + 0.64, 0.18, 0.18, 0.26, '#9cd6a5');
    },
    pad(r, x, y, z, t) {
      r.box(x + 0.08, y + 0.08, z, 0.84, 0.84, 0.07, '#4b5182');
      const on = Math.floor(t * 2) % 2;
      r.box(x + 0.22, y + 0.22, z + 0.07, 0.56, 0.56, 0.02, on ? '#8fd8bd' : '#79c2a8');
      r.box(x + 0.34, y + 0.34, z + 0.09, 0.32, 0.32, 0.01, '#4b5182');
    },
    boulder(r, x, y, z, t, o) {
      r.shadow(x + 0.55, y + 0.55, z, 0.8);
      const s = o.ready ? o.scale : o.scale * 0.6;
      r.box(x + 0.18, y + 0.22, z, 0.62 * s, 0.56 * s, 0.4 * s, o.theme.rock);
      r.box(x + 0.3, y + 0.3, z + 0.4 * s, 0.34 * s, 0.32 * s, 0.24 * s, o.theme.rock);
      if (o.ready) r.box(x + 0.4, y + 0.38, z + 0.64 * s, 0.12, 0.12, 0.08, '#f6d37a');
    },
    decor(r, x, y, z, t, o) {
      const px = x + o.dx - 0.1;
      const py = y + o.dy - 0.1;
      if (o.kind === 0) {
        r.box(px, py, z, 0.2 * o.scale, 0.18 * o.scale, 0.12 * o.scale, o.theme.rock);
      } else if (o.kind === 1) {
        r.box(px, py, z, 0.07, 0.07, 0.3 * o.scale, o.theme.plant);
        r.box(px - 0.04, py - 0.04, z + 0.3 * o.scale, 0.15, 0.15, 0.1, '#f2a08b');
      } else {
        r.box(px, py, z, 0.1, 0.1, 0.22 * o.scale, o.theme.plant);
        r.box(px + 0.11, py + 0.05, z, 0.08, 0.08, 0.14 * o.scale, o.theme.plant);
      }
    },
    'Machine.ThermalGenerator'(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.95);
      r.box(x + 0.15, y + 0.15, z, 0.7, 0.7, 0.45, '#e48f7d');
      r.box(x + 0.25, y + 0.25, z + 0.45, 0.22, 0.22, 0.55, '#c3ccdf');
      r.box(x + 0.55, y + 0.5, z + 0.45, 0.2, 0.2, 0.34, '#c3ccdf');
      const heat = Math.floor(t * 3) % 3;
      r.box(x + 0.3, y + 0.3, z + 1.05 + heat * 0.12, 0.12, 0.12, 0.1, '#f6d37a');
    },
    'Machine.MineralExtractor'(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.95);
      r.box(x + 0.12, y + 0.12, z, 0.76, 0.76, 0.22, '#f6d37a');
      r.box(x + 0.2, y + 0.42, z + 0.22, 0.12, 0.12, 0.85, '#4b5182');
      r.box(x + 0.68, y + 0.42, z + 0.22, 0.12, 0.12, 0.85, '#4b5182');
      r.box(x + 0.2, y + 0.42, z + 1.07, 0.6, 0.12, 0.12, '#4b5182');
      const drill = Math.floor(t * 4) % 2 ? 0.3 : 0.45;
      r.box(x + 0.4, y + 0.38, z + drill, 0.2, 0.2, 0.55, '#c3ccdf');
    },
    'Machine.SilicateHarvester'(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.95);
      r.box(x + 0.12, y + 0.2, z, 0.76, 0.6, 0.35, '#9cc4f0');
      const arm = Math.floor(t * 2) % 2 ? 0.1 : 0;
      r.box(x + 0.2, y + 0.3, z + 0.35, 0.16, 0.16, 0.45 + arm, '#d9b8ee');
      r.box(x + 0.45, y + 0.45, z + 0.35, 0.2, 0.2, 0.65 - arm, '#e9d3f7');
      r.box(x + 0.68, y + 0.3, z + 0.35, 0.14, 0.14, 0.3 + arm, '#d9b8ee');
    },
    'Machine.IceDrill'(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.95);
      r.box(x + 0.12, y + 0.12, z, 0.76, 0.76, 0.24, '#8d96c4');
      r.box(x + 0.24, y + 0.24, z + 0.24, 0.5, 0.5, 0.42, '#dcf0f8');
      const spin = Math.floor(t * 6) % 2 ? 0.05 : 0;
      r.box(x + 0.4 - spin, y + 0.4, z + 0.66, 0.2 + spin * 2, 0.2, 0.3, '#6b93b8');
      r.box(x + 0.44, y + 0.44 - spin, z + 0.96, 0.12, 0.12 + spin * 2, 0.34, '#c3ccdf');
      r.box(x + 0.72, y + 0.7, z + 0.24, 0.16, 0.16, 0.14, '#bfe9f5');
    },
    'Machine.MethanePump'(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.95);
      r.box(x + 0.12, y + 0.12, z, 0.76, 0.76, 0.18, '#4b5182');
      r.box(x + 0.18, y + 0.2, z + 0.18, 0.4, 0.55, 0.6, '#e8a04f');
      r.box(x + 0.18, y + 0.2, z + 0.78, 0.4, 0.55, 0.1, '#f6d37a');
      r.box(x + 0.68, y + 0.4, z + 0.18, 0.14, 0.14, 0.85, '#c3ccdf');
      r.box(x + 0.56, y + 0.43, z + 0.62, 0.16, 0.08, 0.08, '#c3ccdf');
      const puff = (t * 1.6) % 1;
      r.ctx.globalAlpha = 0.8 * (1 - puff);
      r.box(x + 0.66 - puff * 0.1, y + 0.38, z + 1.05 + puff * 0.55, 0.18 + puff * 0.14, 0.18, 0.14, '#cfe9c8');
      r.ctx.globalAlpha = 1;
    },
    'Machine.BotanyPod'(r, x, y, z, t) {
      r.shadow(x + 0.55, y + 0.55, z, 0.95);
      r.box(x + 0.12, y + 0.12, z, 0.76, 0.76, 0.25, '#e7e2f2');
      const sway = Math.floor(t * 1.5) % 2 ? 0.05 : 0;
      r.box(x + 0.3 + sway, y + 0.3, z + 0.25, 0.18, 0.18, 0.45, '#7fbf8e');
      r.box(x + 0.52, y + 0.5 + sway, z + 0.25, 0.16, 0.16, 0.3, '#9cd6a5');
      r.box(x + 0.26 + sway, y + 0.26, z + 0.7, 0.26, 0.26, 0.2, '#f2a08b');
      r.ctx.globalAlpha = 0.25;
      r.box(x + 0.14, y + 0.14, z + 0.25, 0.72, 0.72, 0.85, '#bfe9f5');
      r.ctx.globalAlpha = 1;
    },
  };

  root.SIB_RENDER = { createRenderer, props, flora, THEMES };
})(this);
