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

  // The Earth follows real geography: simplified coastlines as longitude, latitude pairs, coarse enough to
  // stay readable as blocks. Antarctica is handled by latitude.
  const COASTS = [
    // North and Central America
    '-168,66 -162,70 -156,71 -140,70 -128,70 -115,69 -96,69 -85,70 -82,67 -87,64 -94,62 -95,59 -92,57 -85,55 -82,52 '
      + '-79,51 -77,55 -78,58 -77,62 -72,62 -65,60 -62,57 -56,53 -56,51 -66,50 -70,47 -65,48 -61,46 -66,44 -70,43 '
      + '-74,40 -76,35 -81,31 -80,25 -82,27 -84,30 -90,29 -94,29 -97,26 -97,22 -95,19 -91,19 -90,21 -87,21 -88,16 '
      + '-84,15 -83,10 -78,9 -80,7 -85,10 -94,16 -105,20 -110,24 -115,30 -117,33 -121,35 -124,40 -125,49 -133,56 '
      + '-140,60 -152,59 -162,55 -158,59 -165,60 -164,63 -168,66',
    // Canadian Arctic islands
    '-125,71 -115,73 -100,73 -105,69 -118,69', '-80,73 -65,67 -62,66 -68,63 -78,65 -88,72',
    '-95,77 -90,82 -70,83 -62,82 -76,78 -82,76',
    // Greenland
    '-45,60 -52,64 -54,68 -58,75 -72,78 -62,82 -40,83 -20,82 -18,76 -22,70 -32,68 -40,65',
    // South America
    '-77,8 -72,12 -62,11 -52,5 -50,0 -35,-5 -35,-8 -39,-14 -41,-22 -48,-25 -53,-34 -58,-35 -57,-38 -62,-39 -65,-43 '
      + '-68,-47 -66,-50 -69,-52 -68,-55 -72,-54 -75,-50 -73,-37 -71,-30 -70,-18 -76,-14 -81,-6 -80,1 -77,8',
    // Africa and Madagascar
    '-17,15 -17,21 -13,28 -10,30 -6,36 10,37 11,33 19,30 20,32 32,31 34,28 37,21 39,16 43,12 51,12 48,5 41,-2 '
      + '39,-6 40,-16 35,-20 35,-24 32,-29 27,-34 20,-35 18,-32 15,-27 12,-18 12,-6 9,-1 10,4 4,6 -4,5 -8,4 -13,9',
    '44,-12 50,-15 47,-25 44,-25 43,-17',
    // Europe and Asia in one piece; the Mediterranean, Black Sea and Baltic are left open.
    '-9,37 -9,43 -2,43 -1,46 -5,48 2,51 8,54 8,57 11,56 11,54 19,54 21,57 24,59 30,60 22,61 21,64 25,66 22,66 '
      + '18,63 17,60 19,60 16,56 13,55 11,59 8,58 5,59 5,62 12,66 18,70 28,71 41,67 34,66 40,64 44,66 44,68 54,68 '
      + '68,69 68,73 80,73 87,75 105,78 113,74 140,73 160,70 180,69 180,65 170,60 163,60 162,56 157,51 156,57 '
      + '163,62 143,59 135,55 141,53 140,48 130,42 129,35 126,35 126,38 118,39 121,37 122,31 118,24 111,21 106,17 '
      + '109,12 105,9 100,13 99,8 104,1 98,8 97,17 90,22 87,21 80,16 80,10 77,8 73,16 72,21 67,25 57,26 52,28 48,30 '
      + '56,26 60,22 55,17 45,13 43,13 39,21 35,28 34,28 32,31 35,33 36,36 31,36 27,37 27,40 29,41 41,41 38,47 31,46 '
      + '28,43 27,41 23,40 22,37 20,40 13,45 16,41 18,40 16,38 11,42 8,44 3,43 0,40 -2,37 -5,36',
    // Islands: Britain, Ireland, Iceland, Japan, Sri Lanka
    '-6,50 1,51 2,53 -2,58 -5,58 -6,56 -3,54 -5,52', '-10,52 -6,52 -6,55 -10,54', '-24,65 -14,65 -16,67 -23,66',
    '130,31 141,35 142,39 141,41 145,44 141,45 140,41 136,37 132,34', '80,9 82,7 80,6',
    // South-east Asia and Oceania
    '95,5 106,-6 104,-6 95,4', '109,1 117,7 119,1 116,-4 110,-3', '105,-6 115,-8 114,-9 105,-7',
    '131,-1 141,-3 150,-10 141,-9 132,-3', '119,1 125,1 121,-5', '120,18 122,18 126,7 122,7 119,10',
    '114,-22 122,-18 130,-12 136,-12 137,-16 141,-12 143,-11 146,-19 153,-25 153,-29 150,-37 146,-39 140,-38 '
      + '136,-35 132,-32 124,-33 115,-34 114,-28',
    '173,-35 178,-38 174,-41 172,-44 167,-46 171,-41',
    // Caribbean
    '-85,22 -74,20 -78,23', '-74,19 -68,19 -72,18',
  ].map((text) => text.split(' ').map((pair) => pair.split(',').map(Number)));
  const CASPIAN = [[47, 45], [52, 46], [54, 42], [53, 37], [50, 37], [49, 41]];
  // Rough boxes [west, east, south, north] where the land is mostly dry and sandy.
  const DESERTS = [[-15, 35, 16, 31], [35, 60, 16, 32], [48, 72, 26, 37], [55, 108, 37, 46], [118, 142, -31, -20],
    [-115, -103, 25, 37], [-71, -68, -28, -18], [14, 24, -28, -19]];

  function inside(ring, lon, lat) {
    let hit = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [ax, ay] = ring[i];
      const [bx, by] = ring[j];
      if ((ay > lat) !== (by > lat) && lon < ((bx - ax) * (lat - ay)) / (by - ay) + ax) hit = !hit;
    }
    return hit;
  }

  // 1 = land, looked up in a grid of 1.5 degree cells that is filled once.
  const STEP = 1.5;
  const COLS = 360 / STEP;
  const ROWS = 180 / STEP;
  let grid = null;

  function landGrid() {
    if (grid) return grid;
    grid = new Uint8Array(COLS * ROWS);
    // The box around each coast rules most of them out without tracing the outline.
    const boxes = COASTS.map((ring) => {
      const lons = ring.map((point) => point[0]);
      const lats = ring.map((point) => point[1]);
      return { ring, west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) };
    });
    for (let r = 0; r < ROWS; r++) {
      const lat = 90 - (r + 0.5) * STEP;
      for (let c = 0; c < COLS; c++) {
        const lon = -180 + (c + 0.5) * STEP;
        const coast = boxes.some((b) => lon >= b.west && lon <= b.east && lat >= b.south && lat <= b.north
          && inside(b.ring, lon, lat)) && !inside(CASPIAN, lon, lat);
        const antarctica = lat < -70 + 3 * Math.sin((lon * Math.PI) / 60);
        grid[r * COLS + c] = coast || antarctica ? 1 : 0;
      }
    }
    return grid;
  }

  function isLand(lon, lat) {
    const c = ((Math.floor((lon + 180) / STEP) % COLS) + COLS) % COLS;
    const r = Math.max(0, Math.min(ROWS - 1, Math.floor((90 - lat) / STEP)));
    return landGrid()[r * COLS + c] === 1;
  }

  // What lies at a place: ice, desert, forest (with its climate) or sea.
  function surfaceAt(lon, lat) {
    if (isLand(lon, lat)) {
      const greenland = lat > 60 && lon > -60 && lon < -18 && !(lat < 67 && lon < -30 && lat > 63 && lon > -26);
      if (lat < -60 || lat > 76 || (greenland && lat > 61)) return 'ice';
      if (DESERTS.some(([w, e, s, n]) => lon >= w && lon <= e && lat >= s && lat <= n)) return 'desert';
      if (lat > 58) return 'tundra';
      return Math.abs(lat) < 14 ? 'jungle' : 'forest';
    }
    if (lat > 80) return 'ice';
    const reach = 3;
    const coast = isLand(lon + reach, lat) || isLand(lon - reach, lat) || isLand(lon, lat + reach) || isLand(lon, lat - reach);
    return coast ? 'shallows' : 'ocean';
  }

  const EARTH_COLORS = { ice: '#e9f0fa', desert: '#d9b977', tundra: '#7d9c86', jungle: '#3f8a55', forest: '#69a866',
    shallows: '#4585c6', ocean: '#2c5da0' };
  const KINDS = Object.keys(EARTH_COLORS);
  const CLOUD_LEVELS = 5;
  // How much each of the four light steps is darkened, from full sun to night.
  const SHADES = [0, 0.14, 0.32, 0.58];
  const CITY = [242, 199, 107];

  const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

  // One colour for every kind of ground, cloud thickness and light step.
  const PALETTE = KINDS.map((kind) => {
    const ground = rgb(EARTH_COLORS[kind]);
    const cloud = rgb('#f7f9ff');
    return [...Array(CLOUD_LEVELS).keys()].map((level) => {
      const cover = (level / (CLOUD_LEVELS - 1)) * 0.8;
      return SHADES.map((dark) => ground.map((v, i) => Math.round((v * (1 - cover) + cloud[i] * cover) * (1 - dark))));
    });
  });

  // What the painter needs for each 1.5 degree cell, worked out once: ground, cloud above it and city lights.
  let atlas = null;

  function earthAtlas() {
    if (atlas) return atlas;
    atlas = { kind: new Uint8Array(COLS * ROWS), cloud: new Uint8Array(COLS * ROWS), city: new Uint8Array(COLS * ROWS) };
    for (let r = 0; r < ROWS; r++) {
      const lat = 90 - (r + 0.5) * STEP;
      const up = Math.sin((lat * Math.PI) / 180);
      const round = Math.cos((lat * Math.PI) / 180);
      for (let c = 0; c < COLS; c++) {
        const lon = -180 + (c + 0.5) * STEP;
        const at = r * COLS + c;
        const kind = surfaceAt(lon, lat);
        atlas.kind[at] = KINDS.indexOf(kind);
        // Clouds drift with the globe and stay see-through, so coastlines remain visible below them.
        const x = Math.sin((lon * Math.PI) / 180) * round;
        const z = Math.cos((lon * Math.PI) / 180) * round;
        const thickness = 0.65 * noise(x * 3.2 + 7, up * 6.5, z * 3.2) + 0.35 * noise(x * 8, up * 14 + 3, z * 8);
        atlas.cloud[at] = Math.round(Math.max(0, Math.min(0.16, thickness - 0.6)) / 0.16 * (CLOUD_LEVELS - 1));
        const settled = kind === 'forest' || kind === 'desert';
        atlas.city[at] = settled && hash(Math.floor(lon / 3), Math.floor(lat / 3), 21) > 0.8 ? 1 : 0;
      }
    }
    return atlas;
  }

  const PLANETS = {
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
    earth: { top: '#6fb3e8', bottom: '#d9f0f7', nebula: ['#ffffff', '#ffffff'], drift: 0, day: true },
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

    // The globe is painted one pixel per block into a small canvas, then scaled up. It is repainted only after it
    // has turned by half a block, so a large and detailed Earth costs very little per frame.
    const globes = {};

    // Which blocks of the globe are on screen, and for each: its latitude row, its longitude before the
    // globe turns, and its light step. None of this changes while the globe spins.
    function shape(cells, from, to, rows, tilt) {
      const tiltCos = Math.cos(tilt);
      const tiltSin = Math.sin(tilt);
      const at = [];
      const row = [];
      const lon = [];
      const step = [];
      for (let j = 0; j < rows; j++) {
        const ny = ((j + 0.5) / cells) * 2 - 1;
        for (let i = from; i < to; i++) {
          const nx = ((i + 0.5) / cells) * 2 - 1;
          const d = nx * nx + ny * ny;
          if (d > 1) continue;
          const nz = Math.sqrt(1 - d);
          // A positive tilt leans the north pole towards the viewer; a negative one shows the middle latitudes
          // along the top edge, which is what is visible from orbit.
          const up = -ny * tiltCos + nz * tiltSin;
          const front = nz * tiltCos + ny * tiltSin;
          const lat = (Math.asin(Math.max(-1, Math.min(1, up))) * 180) / Math.PI;
          const light = -0.5 * nx - 0.6 * ny + 0.62 * nz;
          at.push((j * cells + i) * 4);
          row.push(Math.min(ROWS - 1, Math.floor((90 - lat) / STEP)));
          lon.push((Math.atan2(nx, front) * 180) / Math.PI);
          step.push(light > 0.7 ? 0 : light > 0.4 ? 1 : light > 0.12 ? 2 : 3);
        }
      }
      return { at, row, lon, step };
    }

    function paintEarth(globe, turn) {
      const { kind, cloud, city } = earthAtlas();
      const { at, row, lon, step } = globe.shape;
      const pixels = globe.image.data;
      for (let k = 0; k < at.length; k++) {
        const east = (((lon[k] + turn + 180) % 360) + 360) % 360;
        const cell = row[k] * COLS + Math.min(COLS - 1, Math.floor(east / STEP));
        const night = step[k] === 3;
        const color = night && city[cell] && !cloud[cell] ? CITY : PALETTE[kind[cell]][cloud[cell]][step[k]];
        const p = at[k];
        pixels[p] = color[0];
        pixels[p + 1] = color[1];
        pixels[p + 2] = color[2];
        pixels[p + 3] = 255;
      }
      globe.paint.putImageData(globe.image, 0, 0);
    }

    function earth(ctx, view, { cx, cy, radius, cells, angle, tilt, home }) {
      // The atmosphere is a thin rim, also around the huge globe seen from orbit.
      const rim = radius + Math.min(radius * 0.14, 34);
      const halo = ctx.createRadialGradient(cx, cy, radius * 0.96, cx, cy, rim);
      halo.addColorStop(0, 'rgba(130,185,255,0.55)');
      halo.addColorStop(1, 'rgba(130,185,255,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, rim, 0, Math.PI * 2);
      ctx.arc(cx, cy, radius * 0.96, 0, Math.PI * 2, true);
      ctx.fill();

      // Blocks beyond the edges of the screen are never seen and are not painted.
      const size = (radius * 2) / cells;
      const clamp = (v) => Math.max(0, Math.min(cells, v));
      const from = clamp(Math.floor((radius - cx) / size));
      const to = clamp(Math.ceil((view.width - (cx - radius)) / size));
      const rows = clamp(Math.ceil((view.height - (cy - radius)) / size));
      const fit = cells + '|' + from + '|' + to + '|' + rows;
      const id = home + '|' + tilt;
      let globe = globes[id];
      if (!globe || globe.fit !== fit) {
        const canvas = document.createElement('canvas');
        canvas.width = cells;
        canvas.height = cells;
        const paint = canvas.getContext('2d');
        globe = globes[id] = { fit, canvas, paint, image: paint.createImageData(cells, cells), turn: null,
          shape: shape(cells, from, to, rows, tilt) };
      }
      // Repainted only after turning by about half a block. Turning eastwards moves the map to the right.
      const step = 1 / cells;
      const turn = Math.round(angle / step);
      if (globe.turn !== turn) {
        globe.turn = turn;
        paintEarth(globe, home - (turn * step * 180) / Math.PI);
      }
      const smooth = ctx.imageSmoothingEnabled;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(globe.canvas, cx - radius, cy - radius, radius * 2, radius * 2);
      ctx.imageSmoothingEnabled = smooth;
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

    // Blocks of about the given size in pixels, within a range that keeps coastlines readable and cheap.
    const blocks = (radius, pixel) => Math.max(34, Math.min(160, Math.round((radius * 2) / pixel)));

    // Daylight on the home world: sun, block clouds and two rows of hills instead of stars.
    function daySky(ctx, w, h, t) {
      glow(ctx, w * 0.84, h * 0.16, Math.min(w, h) * 0.28, '#fff0b8', 0.95);
      const sun = Math.min(w, h) * 0.07;
      ctx.fillStyle = '#fff6cf';
      ctx.fillRect(w * 0.84 - sun / 2, h * 0.16 - sun / 2, sun, sun);
      const block = Math.max(6, Math.min(w, h) / 46);
      for (let k = 0; k < 6; k++) {
        const span = w + block * 16;
        const x = ((hash(k, 21, 0) * span + t * (4 + 5 * hash(k, 22, 0))) % span) - block * 16;
        const y = h * (0.06 + 0.3 * hash(k, 23, 0));
        ctx.fillStyle = 'rgba(255,255,255,0.86)';
        ctx.fillRect(x + block * 3, y, block * 6, block * 1.5);
        ctx.fillRect(x, y + block * 1.5, block * 13, block * 2);
        ctx.fillStyle = 'rgba(210,230,245,0.9)';
        ctx.fillRect(x + block, y + block * 3.5, block * 11, block * 0.8);
      }
      for (const [base, rise, color] of [[0.66, 0.16, '#9cc6a8'], [0.76, 0.12, '#7fb487']]) {
        const step = block * 3;
        ctx.fillStyle = color;
        for (let i = 0; i * step < w + step; i++) {
          const height = (Math.sin(i * 0.33 + base * 9) + Math.sin(i * 0.11 + 2)) * 0.5 * h * rise;
          const top = Math.round((h * base - height) / block) * block;
          ctx.fillRect(i * step, top, step + 1, h - top);
        }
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
      if (look.day) return daySky(ctx, w, h, t);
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
        const radius = unit * 0.15;
        const room = radius * 1.2;
        earth(ctx, view, { cx: Math.max(room, w * 0.12), cy: Math.max(room, h * 0.18), radius,
          cells: blocks(radius, 4.5), angle: t * 0.09, tilt: 0.35, home: 15 });
        sprite(ctx, 'satellite', cross(14, w * 0.7, 120), h * 0.12 + Math.sin(t / 3) * 6, unit / 190, t);
      } else if (scene === 'orbit') {
        glow(ctx, w * 0.86, h * 0.14, unit * 0.3, '#ffe2a8', 0.85);
        ctx.fillStyle = '#fff3d6';
        ctx.fillRect(w * 0.86 - unit * 0.035, h * 0.14 - unit * 0.035, unit * 0.07, unit * 0.07);
        const radius = Math.max(w * 0.7, h * 1.1);
        earth(ctx, view, { cx: w * 0.5, cy: h * 0.46 + radius, radius, cells: blocks(radius, 6), angle: t * 0.035,
          tilt: -0.4, home: 10 });
        sprite(ctx, 'satellite', cross(22, 0, 160), h * 0.2 + Math.sin(t / 2.5) * 8, unit / 150, t);
      } else if (scene === 'mars') {
        planet(ctx, view, 'moon', w * 0.17 + Math.sin(t / 40) * 20, h * 0.2, unit * 0.075, 11, t * 0.2);
        planet(ctx, view, 'moon', w * 0.84, h * 0.33 + Math.sin(t / 31) * 12, unit * 0.035, 7, t * 0.3);
        sprite(ctx, 'ship', cross(16, w * 0.55, 220), h * 0.11 + Math.sin(t) * 3, unit / 120, t);
      } else if (scene === 'belt') {
        glow(ctx, w * 0.1, h * 0.1, unit * 0.16, '#ffd7a0', 0.8);
        // Moved in from the edge far enough for the whole planet and its ring to be seen.
        const radius = unit * 0.17;
        const gx = Math.min(w * 0.85, w - radius * 1.8);
        const gy = Math.max(radius * 1.15, h * 0.2);
        planet(ctx, view, 'giant', gx, gy, radius, 24, t * 0.06);
        for (let k = 0; k < 64; k++) {
          const a = (k / 64) * Math.PI * 2 + t * 0.05;
          if (Math.sin(a) < 0 && Math.abs(Math.cos(a)) < 0.66) continue;
          rock(ctx, gx + Math.cos(a) * radius * 1.7, gy + Math.sin(a) * radius * 0.4 + Math.cos(a) * radius * 0.2,
            3 + 4 * hash(k, 8, 0), a, '#d9c6a8');
        }
        for (let k = 0; k < 26; k++) {
          const depth = 0.3 + hash(k, 9, 0);
          rock(ctx, cross(9 * depth, hash(k, 10, 0) * (w + 80), 80),
            h * hash(k, 11, 0) + Math.sin(t * 0.4 + k) * 8, 5 + depth * depth * 16,
            t * (hash(k, 12, 0) - 0.5) * 1.2 + k, '#8b7c9c');
        }
      } else if (scene === 'europa') {
        const radius = unit * 0.23;
        planet(ctx, view, 'jupiter', Math.max(radius * 1.08, w * 0.14), Math.max(radius * 1.08, h * 0.2), radius, 34,
          t * 0.05);
        planet(ctx, view, 'moon', w * 0.84, h * 0.14 + Math.sin(t / 25) * 8, unit * 0.04, 8, t * 0.25);
        sprite(ctx, 'satellite', cross(18, w * 0.6, 160), h * 0.36 + Math.sin(t / 2.8) * 6, unit / 190, t);
      } else if (scene === 'titan') {
        const cx = Math.min(w * 0.82, w - unit * 0.24);
        const cy = Math.max(unit * 0.14, h * 0.2);
        ring(ctx, cx, cy, unit * 0.2, t, true);
        planet(ctx, view, 'saturn', cx, cy, unit * 0.13, 20, t * 0.05);
        ring(ctx, cx, cy, unit * 0.2, t, false);
        sprite(ctx, 'ship', cross(9, w * 0.25, 220), h * 0.12 + Math.sin(t * 0.7) * 4, unit / 130, t);
      } else {
        const radius = unit * 0.14;
        earth(ctx, view, { cx: w * 0.82, cy: Math.max(radius * 1.2, h * 0.2) + Math.sin(t / 12) * 6, radius,
          cells: blocks(radius, 4.5), angle: t * 0.05, tilt: 0.35, home: -60 });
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

  root.SIB_SPACE = { createSpace, surfaceAt };
})(this);
