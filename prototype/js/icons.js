// The picture for every thing in the game, so it can be found without reading. Blocky shapes, drawn here.
(function (root) {
  'use strict';

  const INK = '#1d2140';
  const PAPER = '#f4efe6';
  const MINT = '#8fd8bd';
  const BUTTER = '#f6d37a';
  const SKY = '#9cc4f0';
  const LILAC = '#c3b1e8';
  const ROSE = '#f2a0b4';
  const CORAL = '#f2a08b';
  const STONE = '#a7a9bd';
  const LEAF = '#5fbf77';
  const WOOD = '#c98a5e';

  const box = (x, y, w, h, fill) => '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h
    + '" rx="1" fill="' + fill + '"/>';
  const shape = (points, fill) => '<path d="' + points + '" fill="' + fill + '"/>';
  const dot = (x, y, r, fill) => '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" fill="' + fill + '"/>';
  const line = (d, color, width) => '<path d="' + d + '" fill="none" stroke="' + color + '" stroke-width="' + width
    + '" stroke-linecap="round" stroke-linejoin="round"/>';
  const planet = (fill, marks) => dot(12, 12, 9, fill) + marks;

  const ART = {
    iron: shape('M3 19 L6 10 L11 7 L18 9 L21 19 Z', STONE) + box(9, 4, 6, 5, BUTTER),
    silicate: shape('M12 2 L17 9 L15 21 L9 21 L7 9 Z', LILAC) + shape('M12 2 L12 21 L9 21 L7 9 Z', '#a88fd8'),
    biomass: shape('M4 20 C3 9 11 3 21 4 C21 14 14 21 4 20 Z', LEAF) + line('M5 19 L16 9', PAPER, 2),
    seed: shape('M12 3 C18 8 19 17 12 21 C5 17 6 8 12 3 Z', WOOD) + line('M12 8 L12 17', PAPER, 2),
    energy: shape('M13 2 L5 13 L11 13 L9 22 L19 9 L13 9 L16 2 Z', BUTTER),
    ice: shape('M12 3 L20 7 L20 17 L12 21 L4 17 L4 7 Z', SKY) + shape('M12 3 L20 7 L12 11 L4 7 Z', PAPER),
    methane: dot(8, 14, 5, ROSE) + dot(15, 11, 6, ROSE) + dot(16, 16, 4, CORAL),
    stardust: shape('M9 2 L11 9 L17 11 L11 13 L9 20 L7 13 L1 11 L7 9 Z', BUTTER)
      + shape('M18 13 L19 17 L23 18 L19 19 L18 23 L17 19 L13 18 L17 17 Z', PAPER),
    star: shape('M12 2 L15 9 L22 9 L16 14 L19 21 L12 17 L5 21 L8 14 L2 9 L9 9 Z', BUTTER),
    walk: box(5, 3, 6, 10, PAPER) + box(5, 11, 8, 4, PAPER) + box(13, 9, 6, 10, MINT) + box(13, 17, 8, 4, MINT),
    pad: shape('M12 5 L22 12 L12 19 L2 12 Z', SKY) + shape('M12 9 L16 12 L12 15 L8 12 Z', INK),
    build: line('M6 19 L14 11', WOOD, 3.5) + shape('M10 6 L15 2 L22 9 L18 13 Z', STONE),
    flower: line('M12 12 L12 22', LEAF, 2.5) + dot(12, 5, 3.5, PAPER) + dot(7, 9, 3.5, PAPER)
      + dot(17, 9, 3.5, PAPER) + dot(9, 14, 3.5, PAPER) + dot(15, 14, 3.5, PAPER) + dot(12, 10, 3, BUTTER),
    ship: shape('M3 14 C5 8 19 8 21 14 L18 17 L6 17 Z', PAPER) + box(9, 7, 6, 5, SKY) + box(7, 17, 2, 4, STONE)
      + box(15, 17, 2, 4, STONE),
    plant: shape('M6 14 L18 14 L16 22 L8 22 Z', CORAL) + line('M12 14 L12 8', LEAF, 2.5)
      + shape('M12 9 C6 10 4 6 4 3 C9 3 12 5 12 9 Z', LEAF) + shape('M12 9 C18 10 20 6 20 3 C15 3 12 5 12 9 Z', MINT),
    pot: shape('M5 11 L19 11 L17 21 L7 21 Z', CORAL) + box(4, 9, 16, 3, WOOD),
    hand: box(7, 10, 11, 11, CORAL) + box(7, 4, 2.6, 8, CORAL) + box(10.2, 2, 2.6, 10, CORAL)
      + box(13.4, 3, 2.6, 9, CORAL) + box(3, 12, 6, 3, CORAL),
    lab: shape('M9 3 L15 3 L15 9 L21 20 L19 22 L5 22 L3 20 L9 9 Z', PAPER) + shape('M7 15 L17 15 L20 20 L4 20 Z', MINT)
      + box(8, 2, 8, 2.5, STONE),
    tasks: box(5, 4, 14, 18, PAPER) + box(9, 2, 6, 4, BUTTER) + line('M8 11 L10 13 L13 9', LEAF, 2)
      + line('M8 17 L16 17', STONE, 2),
    fly: shape('M12 2 C17 6 17 13 16 17 L8 17 C7 13 7 6 12 2 Z', PAPER) + dot(12, 9, 2.6, SKY)
      + shape('M8 12 L4 19 L8 17 Z', CORAL) + shape('M16 12 L20 19 L16 17 Z', CORAL)
      + shape('M9 18 L12 23 L15 18 Z', BUTTER),
    cargo: shape('M12 2 L21 7 L21 17 L12 22 L3 17 L3 7 Z', WOOD) + shape('M12 2 L21 7 L12 12 L3 7 Z', '#e0ae7c')
      + line('M12 12 L12 22', INK, 1.5),
    repair: line('M6 18 L14 10', STONE, 4) + line('M14 10 C11 6 16 2 19 4 L16 7 L17 9 L20 8 C21 12 17 13 14 10', STONE, 2.5),
    book: box(4, 3, 16, 18, LILAC) + box(7, 3, 2, 18, INK) + box(11, 7, 6, 2.5, PAPER) + box(11, 11, 6, 2.5, PAPER),
    hop: shape('M12 2 L20 11 L15 11 L15 17 L9 17 L9 11 L4 11 Z', MINT) + box(6, 20, 12, 2.5, STONE),
    map: shape('M3 5 L9 3 L15 6 L21 4 L21 19 L15 21 L9 18 L3 20 Z', PAPER) + line('M7 15 L11 9 L14 14 L18 8', CORAL, 2),
    speaker: shape('M3 9 L8 9 L13 4 L13 20 L8 15 L3 15 Z', PAPER) + line('M16 9 C18 11 18 13 16 15', PAPER, 2)
      + line('M19 6 C23 10 23 14 19 18', PAPER, 2),
    lock: box(5, 10, 14, 11, BUTTER) + line('M8 10 L8 7 C8 2 16 2 16 7 L16 10', STONE, 2.5) + box(11, 14, 2, 4, INK),
    check: line('M4 13 L10 19 L20 6', MINT, 4),
    close: line('M6 6 L18 18 M18 6 L6 18', PAPER, 3.5),
    wait: line('M6 3 L18 3 M6 21 L18 21', WOOD, 2.5) + shape('M7 4 L17 4 L13 12 L17 20 L7 20 L11 12 Z', PAPER)
      + shape('M9 19 L15 19 L12 15 Z', BUTTER),
    mix: line('M3 7 C10 7 12 17 19 17', MINT, 2.5) + line('M3 17 C10 17 12 7 19 7', LILAC, 2.5)
      + shape('M18 3 L23 7 L18 11 Z', LILAC) + shape('M18 13 L23 17 L18 21 Z', MINT),
    find: line('M3 3 L11 11 M9 3 L13 7 M3 9 L7 13', BUTTER, 2.5) + dot(15, 15, 6, STONE) + dot(14, 14, 2, '#7d8098'),
    earth: planet('#4d8fd6', shape('M6 7 L11 5 L12 9 L8 11 Z', LEAF) + shape('M11 13 L17 11 L18 16 L13 19 Z', LEAF)),
    orbit: dot(12, 12, 6, '#4d8fd6') + shape('M9 9 L13 8 L12 12 Z', LEAF)
      + line('M2 15 C4 20 20 10 22 7', PAPER, 2) + box(18, 4, 4, 4, BUTTER),
    moon: planet('#c9cbd8', dot(9, 9, 2.6, '#9a9db1') + dot(15, 14, 3, '#9a9db1') + dot(9, 16, 1.6, '#9a9db1')),
    mars: planet('#d9734f', dot(9, 10, 2.5, '#a94f34') + dot(15, 15, 3, '#a94f34') + box(9, 3, 6, 2.5, PAPER)),
    belt: shape('M3 14 L6 9 L11 11 L10 17 L5 18 Z', STONE) + shape('M13 5 L19 4 L21 9 L16 11 Z', '#8d8fa6')
      + shape('M13 15 L18 13 L22 17 L17 21 Z', STONE),
    europa: planet('#cfe6f7', line('M5 8 C10 10 13 9 18 6 M4 14 C9 12 15 16 20 14 M9 20 C11 16 14 15 16 19', WOOD, 1.2)),
    titan: planet('#e0a352', line('M4 9 C9 7 15 11 20 9 M4 15 C9 13 15 17 20 15', '#b87a34', 2)),
    help: dot(12, 12, 10, BUTTER) + line('M9 9 C9 5 16 5 15 10 C15 12 12 12 12 15', INK, 2.5) + dot(12, 18.5, 1.6, INK),
    grownups: dot(8, 6, 3.5, PAPER) + box(4, 10, 8, 11, PAPER) + dot(17, 9, 3, STONE) + box(14, 13, 6, 8, STONE),
  };

  // Which picture stands for which data row.
  const RESOURCES = {
    'Res.Mineral.Iron': 'iron', 'Res.Mineral.Silicate': 'silicate', 'Res.Organic.Biomass': 'biomass',
    'Res.Organic.SeedStock': 'seed', 'Res.Energy.Cell': 'energy', 'Res.Mineral.Ice': 'ice', 'Res.Gas.Methane': 'methane',
    'Res.Stardust': 'stardust',
  };
  const WORLDS = {
    'Sector.Hub': 'ship', 'Sector.Earth': 'earth', 'Sector.EarthOrbit': 'orbit', 'Sector.LunarCrater': 'moon',
    'Sector.MarsSurface': 'mars', 'Sector.AsteroidBelt': 'belt', 'Sector.EuropaIce': 'europa',
    'Sector.TitanDunes': 'titan',
  };
  const CONTRACTS = { sample: 'flower', harvest: 'hand', deliver: 'cargo', genome: 'lab', meteor: 'find', splice: 'mix',
    upgrade: 'build', visit: 'fly', event: 'find', trade: 'cargo', stardust: 'stardust', sequence: 'lab' };

  const markup = (name, extra) => '<svg class="icon' + (extra ? ' ' + extra : '')
    + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ART[name] || ART.star) + '</svg>';

  // A fresh SVG element; the art above is the only markup that ever goes in here.
  function icon(name, extra) {
    const holder = document.createElement('span');
    holder.innerHTML = markup(name, extra);
    return holder.firstChild;
  }

  const api = { names: Object.keys(ART), has: (name) => !!ART[name], markup, icon, RESOURCES, WORLDS, CONTRACTS };
  if (typeof module !== 'undefined') module.exports = api; else root.SIB_ICONS = api;
})(this);
