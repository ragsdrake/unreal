// The ship's deck in five looks, and the glass house around the planters. Blocks only, like everything else.
// The floor plan is the same in every look, so nothing moves when the player switches.
(function (root) {
  'use strict';

  const DESIGNS = [
    { id: 'explorer', name: 'Explorer', floor: ['#d8ddec', '#c9cfe3'], hull: '#6f7a99', back: '#b7b0d6', side: '#a9bfd9',
      trim: '#8d96c4', glow: '#8fd8bd', frame: '#f4efe6', engine: '#4b5182' },
    { id: 'garden', name: 'Garden Deck', floor: ['#d3a675', '#c4935f'], hull: '#5f8068', back: '#cfe8d2', side: '#b4d9c1',
      trim: '#8a6a4a', glow: '#f6d37a', frame: '#f4efe6', engine: '#47634f' },
    { id: 'lab', name: 'White Lab', floor: ['#f0f3f9', '#e2e7f2'], hull: '#8d96b0', back: '#f7f9fd', side: '#e4e9f4',
      trim: '#5a8fd0', glow: '#6fc3e8', frame: '#c3ccdf', engine: '#57648f' },
    { id: 'rocket', name: 'Retro Rocket', floor: ['#efd6ad', '#d9896f'], hull: '#a8564a', back: '#e48f7d', side: '#d67c6a',
      trim: '#d8b45c', glow: '#f6d37a', frame: '#d8b45c', engine: '#6e3b38' },
    { id: 'dome', name: 'Sky Dome', floor: ['#4a528a', '#424a7e'], hull: '#2c325c', back: '#343b68', side: '#2f3660',
      trim: '#8d96c4', glow: '#8fd8bd', frame: '#c3ccdf', engine: '#20254a' },
  ];
  // The garden suits a botanist's ship, so it is what a new station looks like.
  // Shown until the player picks one.
  const DEFAULT = 'lab';
  const byId = (id) => DESIGNS.find((d) => d.id === id) || DESIGNS.find((d) => d.id === DEFAULT);
  const COLS = 8;
  const HEIGHT = 2.4;
  const SPACE = '#161a38';

  // A flat four-cornered pane between points on the deck grid.
  const pane = (r, points, fill) => r.polygon(points.map(([x, y, z]) => r.project(x, y, z)), fill);

  function line(r, points, color, width) {
    const { ctx } = r;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, r.view.tw * width);
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.map(([x, y, z]) => r.project(x, y, z)).forEach(([sx, sy], i) => (i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy)));
    ctx.stroke();
  }

  function stars(r, from, to, z, height, t) {
    for (let k = 0; k < 8; k++) {
      const along = from + ((k * 0.47 + t * (0.25 + (k % 3) * 0.12)) % (to - from - 0.1));
      const [x, y] = r.project(along, 0, z + ((k * 0.31) % height));
      r.disc(x, y, 1.2, '#f4efe6');
    }
  }

  // ---------- floors ----------
  const floors = {
    explorer(r, d, rows) {
      checker(r, d, rows);
      for (let y = 0; y < rows; y++) r.box(1.94, y + 0.35, 0, 0.12, 0.3, 0.008, '#f6d37a');
    },
    garden(r, d, rows) {
      // Long planks with dark joints.
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < COLS; x++) {
          r.box(x, y, -0.05, 1, 1, 0.05, d.floor[y % 2]);
          if ((x + y * 3) % 3 === 0) r.box(x, y + 0.05, 0, 0.03, 0.9, 0.004, '#9d7146');
        }
        r.box(0, y, 0, COLS, 0.025, 0.004, '#9d7146');
      }
    },
    lab(r, d, rows) {
      checker(r, d, rows);
      for (const x of [2, 6]) r.box(x - 0.04, 0, 0, 0.08, rows, 0.008, d.glow);
    },
    rocket(r, d, rows) {
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < COLS; x++) r.box(x, y, -0.05, 1, 1, 0.05, d.floor[x % 4 === 3 ? 1 : 0]);
      }
      for (let y = 0; y < rows; y += 2) {
        for (const x of [0.08, COLS - 0.16]) r.box(x, y + 0.45, 0, 0.08, 0.08, 0.03, d.trim);
      }
    },
    dome(r, d, rows) {
      checker(r, d, rows);
      r.box(0, rows - 0.08, 0, COLS, 0.08, 0.02, d.glow);
      r.box(COLS - 0.08, 0, 0, 0.08, rows, 0.02, d.glow);
    },
  };

  function checker(r, d, rows) {
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < COLS; x++) r.box(x, y, -0.05, 1, 1, 0.05, d.floor[(x + y) % 2 ? 1 : 0]);
    }
  }

  // The two back walls, shared by most looks.
  function plainWalls(r, d, rows, height) {
    r.box(-0.25, -0.25, 0, COLS + 0.25, 0.25, height, d.back);
    r.box(-0.25, 0, 0, 0.25, rows, height, d.side);
  }

  // ---------- walls ----------
  const walls = {
    explorer(r, d, rows, t) {
      plainWalls(r, d, rows, HEIGHT);
      // Panel seams, a light rail on top and a supply pipe.
      for (let x = 2; x < COLS; x += 2) r.box(x, -0.01, 0.05, 0.04, 0.02, HEIGHT - 0.1, d.trim);
      for (let y = 2; y < rows; y += 2) r.box(-0.01, y, 0.05, 0.02, 0.04, HEIGHT - 0.1, d.trim);
      r.box(-0.25, -0.25, HEIGHT, COLS + 0.25, 0.25, 0.1, d.trim);
      r.box(-0.25, 0, HEIGHT, 0.25, rows, 0.1, d.trim);
      for (let x = 1; x < COLS; x += 2) {
        r.box(x, -0.1, HEIGHT + 0.1, 0.22, 0.1, 0.07, Math.floor(t * 2 + x) % 3 ? d.glow : '#f4efe6');
      }
      r.box(0, 0, 0.45, 0.08, rows, 0.08, '#d9896f');
      pane(r, [[3.1, 0, 2], [4.9, 0, 2], [4.9, 0, 1.3], [3.1, 0, 1.3]], SPACE);
      stars(r, 3.1, 4.9, 1.36, 0.56, t);
      const [sx, sy] = r.project(4.3, 0, 1.65);
      r.disc(sx, sy, r.view.th * 0.24, '#e3a684');
      r.box(0, 4.3, 1.3, 0.04, 0.9, 0.7, '#f6d37a');
      r.box(0.04, 4.45, 1.5, 0.01, 0.6, 0.3, '#f2a08b');
      r.box(5.9, 0, 1.7, 0.8, 0.04, 0.4, '#8fd8bd');
    },
    garden(r, d, rows, t) {
      plainWalls(r, d, rows, HEIGHT);
      r.box(-0.25, -0.25, HEIGHT, COLS + 0.25, 0.3, 0.12, d.trim);
      r.box(-0.25, 0.05, HEIGHT, 0.3, rows - 0.05, 0.12, d.trim);
      // A round window, built from three panes.
      for (const [from, to, low, high] of [[3.3, 4.7, 1.2, 2.1], [3.05, 3.3, 1.4, 1.9], [4.7, 4.95, 1.4, 1.9]]) {
        pane(r, [[from, 0, high], [to, 0, high], [to, 0, low], [from, 0, low]], SPACE);
      }
      stars(r, 3.3, 4.7, 1.3, 0.7, t);
      r.box(3.95, -0.01, 1.2, 0.07, 0.03, 0.9, d.frame);
      r.box(3.05, -0.01, 1.62, 1.9, 0.03, 0.06, d.frame);
      // Vines that grow down the walls, and flower boxes along the top.
      const vine = (x, y, wide, length) => {
        for (let i = 0; i < length; i++) {
          const z = HEIGHT - 0.2 - i * 0.2;
          const sway = (i % 2) * 0.09;
          r.box(x + (wide ? sway : 0), y + (wide ? 0 : sway), z, wide ? 0.18 : 0.06, wide ? 0.06 : 0.18, 0.16,
            i % 3 ? '#5fae6e' : '#7cc486');
        }
      };
      for (const [x, length] of [[0.4, 6], [1.3, 3], [6.3, 5], [7.3, 8]]) vine(x, 0, true, length);
      for (const [y, length] of [[1.2, 4], [3.4, 7], [5.8, 5]]) vine(0, y, false, length);
      const bloom = ['#f2a08b', '#f6d37a', '#d9b8ee'];
      for (let x = 0; x < COLS; x++) {
        r.box(x + 0.3, -0.2, HEIGHT + 0.12, 0.4, 0.18, 0.14, '#d9896f');
        r.box(x + 0.4, -0.16, HEIGHT + 0.26, 0.1, 0.1, 0.1 + (x % 2) * 0.08, bloom[x % 3]);
        r.box(x + 0.54, -0.14, HEIGHT + 0.26, 0.1, 0.1, 0.14, '#7cc486');
      }
      for (let y = 1; y < rows; y += 2) {
        r.box(-0.2, y + 0.3, HEIGHT + 0.12, 0.18, 0.4, 0.14, '#d9896f');
        r.box(-0.16, y + 0.44, HEIGHT + 0.26, 0.1, 0.1, 0.18, bloom[y % 3]);
      }
    },
    lab(r, d, rows, t) {
      plainWalls(r, d, rows, HEIGHT);
      r.box(0, 0, 1.02, COLS, 0.02, 0.14, d.trim);
      r.box(0, 0, 1.02, 0.02, rows, 0.14, d.trim);
      // A wide screen with a moving chart.
      pane(r, [[2.9, 0, 2.15], [5.1, 0, 2.15], [5.1, 0, 1.3], [2.9, 0, 1.3]], '#22284f');
      for (let i = 0; i < 8; i++) {
        const high = 0.14 + (Math.sin(t * 1.4 + i * 0.9) + 1) * 0.24;
        pane(r, [[3.05 + i * 0.25, 0, 1.38 + high], [3.22 + i * 0.25, 0, 1.38 + high], [3.22 + i * 0.25, 0, 1.38],
          [3.05 + i * 0.25, 0, 1.38]], i % 2 ? d.glow : '#8fd8bd');
      }
      // Small wall cabinets with status lamps, and two windows on the side.
      for (const x of [0.5, 6.2]) {
        r.box(x, 0, 1.5, 1, 0.1, 0.6, '#d3daea');
        r.box(x + 0.2, 0.1, 1.9, 0.1, 0.02, 0.08, Math.floor(t * 2 + x) % 2 ? '#8fd8bd' : '#f6d37a');
      }
      for (const y of [1.3, 4.3]) {
        pane(r, [[0, y, 2.1], [0, y + 1.2, 2.1], [0, y + 1.2, 1.45], [0, y, 1.45]], SPACE);
        r.box(-0.01, y + 0.57, 1.45, 0.03, 0.06, 0.65, d.frame);
      }
      r.box(-0.25, -0.25, HEIGHT, COLS + 0.25, 0.25, 0.08, d.frame);
      r.box(-0.25, 0, HEIGHT, 0.25, rows, 0.08, d.frame);
      r.box(-0.15, -0.15, HEIGHT, 0.08, 0.08, 0.9, d.trim);
      r.box(-0.2, -0.2, HEIGHT + 0.9, 0.18, 0.18, 0.12, Math.floor(t * 2) % 2 ? '#f2a08b' : d.frame);
    },
    rocket(r, d, rows, t) {
      plainWalls(r, d, rows, HEIGHT);
      r.box(-0.3, -0.3, HEIGHT, COLS + 0.35, 0.35, 0.18, '#f4efe6');
      r.box(-0.3, 0.05, HEIGHT, 0.35, rows - 0.05, 0.18, '#f4efe6');
      // Rows of rivets and three round portholes.
      for (let x = 0.25; x < COLS; x += 0.6) {
        for (const z of [0.2, 2.15]) r.box(x, -0.01, z, 0.07, 0.03, 0.07, d.trim);
      }
      for (let y = 0.3; y < rows; y += 0.6) {
        for (const z of [0.2, 2.15]) r.box(-0.01, y, z, 0.03, 0.07, 0.07, d.trim);
      }
      for (const x of [1.3, 3.9, 6.5]) {
        const [sx, sy] = r.project(x, 0, 1.55);
        const size = r.view.th * 0.62;
        r.disc(sx, sy, size, d.trim);
        r.disc(sx, sy, size * 0.74, SPACE);
        r.disc(sx - size * 0.2 + Math.sin(t + x) * size * 0.15, sy - size * 0.18, size * 0.09, '#f4efe6');
        r.disc(sx + size * 0.22, sy + size * 0.2, size * 0.06, '#f4efe6');
      }
      // Brass pipes and two tail fins at the far corners.
      r.box(0, 0.2, 0.55, 0.1, rows - 0.4, 0.1, d.trim);
      r.box(0, 0.2, 0.75, 0.07, rows - 0.4, 0.07, '#c3ccdf');
      for (let i = 0; i < 4; i++) {
        r.box(COLS + i * 0.22, -0.25, -0.5, 0.22, 0.25, 2.6 - i * 0.62, i % 2 ? '#e48f7d' : '#f4efe6');
        r.box(-0.25, rows + i * 0.22, -0.5, 0.25, 0.22, 2.6 - i * 0.62, i % 2 ? '#e48f7d' : '#f4efe6');
      }
    },
    dome(r, d, rows, t) {
      const low = 0.7;
      const top = 2.7;
      plainWalls(r, d, rows, low);
      // Tall glass between metal ribs that lean inward at the top.
      const glass = 'rgba(160,210,255,0.14)';
      pane(r, [[0, 0, top], [COLS, 0, top], [COLS, 0, low], [0, 0, low]], glass);
      pane(r, [[0, 0, top], [0, rows, top], [0, rows, low], [0, 0, low]], glass);
      for (let x = 0; x <= COLS; x += 2) {
        r.box(x - 0.05, -0.1, low, 0.1, 0.1, top - low, d.frame);
        line(r, [[x, 0, top], [x, 0.35, top + 0.3], [x, 0.8, top + 0.42]], d.frame, 0.06);
      }
      for (let y = 2; y <= rows; y += 2) {
        r.box(-0.1, y - 0.05, low, 0.1, 0.1, top - low, d.frame);
        line(r, [[0, y, top], [0.35, y, top + 0.3], [0.8, y, top + 0.42]], d.frame, 0.06);
      }
      r.box(-0.1, -0.1, top, COLS + 0.1, 0.1, 0.07, d.frame);
      r.box(-0.1, 0, top, 0.1, rows, 0.07, d.frame);
      r.box(0, 0, low, COLS, 0.03, 0.05, d.glow);
      r.box(0, 0, low, 0.03, rows, 0.05, d.glow);
      // A slow satellite outside.
      const along = (t * 0.35) % (COLS + 2) - 1;
      const [sx, sy] = r.project(along, 0, 2.1);
      if (along > 0 && along < COLS) {
        r.ctx.fillStyle = '#c3ccdf';
        r.ctx.fillRect(sx - 7, sy - 2, 14, 4);
        r.ctx.fillStyle = '#5a8fd0';
        r.ctx.fillRect(sx - 13, sy - 3, 5, 6);
        r.ctx.fillRect(sx + 8, sy - 3, 5, 6);
      }
    },
  };

  // The whole deck below and behind everything that stands on it.
  function draw(r, id, rows, t) {
    const d = byId(id);
    // Thrusters under the deck: the ship is flying.
    for (const [x, y] of [[0.7, rows - 0.4], [3, rows - 0.4], [COLS - 0.4, 0.7], [COLS - 0.4, 3]]) {
      r.box(x - 0.3, y - 0.3, -1.05, 0.6, 0.6, 0.45, d.engine);
      r.flame(x, y, -1.05, Math.floor(t * 14 + x));
      r.flame(x + 0.18, y + 0.18, -1.1, Math.floor(t * 11 + y));
    }
    r.box(-0.25, -0.25, -0.6, COLS + 0.25, rows + 0.25, 0.55, d.hull);
    // Running lights along the two front edges.
    for (let i = 0; i < COLS; i++) {
      r.box(i + 0.4, rows, -0.34, 0.2, 0.03, 0.12, Math.floor(t * 3 + i) % 4 ? d.trim : d.glow);
    }
    for (let i = 0; i < rows; i++) {
      r.box(COLS, i + 0.4, -0.34, 0.03, 0.2, 0.12, Math.floor(t * 3 + i + 2) % 4 ? d.trim : d.glow);
    }
    floors[d.id](r, d, rows);
    walls[d.id](r, d, rows, t);
  }

  // ---------- glass house ----------
  const GLASS = 'rgba(185,232,255,0.20)';
  const FAINT = 'rgba(185,232,255,0.09)';
  const EAVE = 1.15;
  const RIDGE = 1.75;

  // One planter's length of glass house, in two parts so that the plants stand between them.
  // `x` is the planter's tile, `y` its row, `ends` says whether it is the first or last one.
  function glassBack(r, id, x, y, ends) {
    const d = byId(id);
    pane(r, [[x, y, EAVE], [x + 1, y, EAVE], [x + 1, y, 0], [x, y, 0]], GLASS);
    pane(r, [[x, y, EAVE], [x + 1, y, EAVE], [x + 1, y + 0.5, RIDGE], [x, y + 0.5, RIDGE]], FAINT);
    if (ends.first) {
      pane(r, [[x, y, 0], [x, y + 1, 0], [x, y + 1, EAVE], [x, y + 0.5, RIDGE], [x, y, EAVE]], GLASS);
      r.box(x - 0.03, y - 0.03, 0, 0.07, 0.07, EAVE, d.frame);
    }
    r.box(x + 0.96, y - 0.03, 0, 0.07, 0.07, EAVE, d.frame);
    line(r, [[x, y, EAVE], [x + 1, y, EAVE]], d.frame, 0.045);
    line(r, [[x, y, 0.55], [x + 1, y, 0.55]], 'rgba(244,239,230,0.45)', 0.02);
  }

  function glassFront(r, id, x, y, ends) {
    const d = byId(id);
    pane(r, [[x, y + 0.5, RIDGE], [x + 1, y + 0.5, RIDGE], [x + 1, y + 1, EAVE], [x, y + 1, EAVE]], FAINT);
    pane(r, [[x, y + 1, EAVE], [x + 1, y + 1, EAVE], [x + 1, y + 1, 0.3], [x, y + 1, 0.3]], FAINT);
    // A glint, so the eye reads it as glass.
    line(r, [[x + 0.2, y + 1, 0.55], [x + 0.45, y + 1, 0.95]], 'rgba(255,255,255,0.55)', 0.025);
    r.box(x, y + 0.95, 0, 1, 0.08, 0.14, d.frame);
    line(r, [[x, y + 1, EAVE], [x + 1, y + 1, EAVE]], d.frame, 0.045);
    line(r, [[x, y + 0.5, RIDGE], [x + 1, y + 0.5, RIDGE]], d.frame, 0.06);
    for (const at of ends.first ? [x, x + 1] : [x + 1]) {
      line(r, [[at, y, EAVE], [at, y + 0.5, RIDGE], [at, y + 1, EAVE]], d.frame, 0.045);
      r.box(at - 0.035, y + 0.95, 0, 0.07, 0.07, EAVE, d.frame);
    }
    if (ends.last) {
      pane(r, [[x + 1, y, 0], [x + 1, y + 1, 0], [x + 1, y + 1, EAVE], [x + 1, y + 0.5, RIDGE], [x + 1, y, EAVE]], FAINT);
      line(r, [[x + 1, y, EAVE], [x + 1, y, 0]], d.frame, 0.045);
    }
  }

  const api = { DESIGNS, byId, draw, glassBack, glassFront };
  if (typeof module !== 'undefined') module.exports = api; else root.SIB_HUB = api;
})(this);
