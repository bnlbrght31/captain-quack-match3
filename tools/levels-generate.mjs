// Levels 76–300: fifteen seas, one new item each (docs/plans/2026-12-12-seas-76-300.md).
// Generated from a seeded random generator so the designs never change between runs. In each
// sea, levels 1–3 use only the new item (levels 1–2 are gentle), then levels 4–15 mix in one or
// two items from earlier seas at a random difficulty. tools/calibrate.ts sets moves and stars.

/** A small seeded random generator (mulberry32), so every run makes the same levels. */
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FULL = ['........', '........', '........', '........', '........', '........', '........', '........'];
const SHAPES = {
  full: FULL,
  six: ['......', '......', '......', '......', '......', '......'],
  seven: ['.......', '.......', '.......', '.......', '.......', '.......', '.......'],
  corners: ['#......#', '........', '........', '........', '........', '........', '........', '#......#'],
  diamond: ['##....##', '#......#', '........', '........', '........', '........', '#......#', '##....##'],
  plus: ['##....##', '##....##', '........', '........', '........', '........', '##....##', '##....##'],
  stripes: ['........', '.#....#.', '........', '........', '........', '........', '.#....#.', '........'],
  ship: ['........', '........', '........', '........', '#......#', '##....##', '###..###'],
  ring7: ['.......', '.......', '.......', '...#...', '.......', '.......', '.......'],
};
// Smaller boards keep the item goals short.
const EASY_SHAPES = ['six', 'seven', 'seven'];
const ANY_SHAPES = ['seven', 'seven', 'six', 'full', 'corners', 'diamond', 'plus', 'ring7', 'ship'];
/** Whirlpools, crabs and clams need clear columns and paths: keep to plain boards. */
const PLAIN_SHAPES = ['six', 'seven', 'full'];

const PIECE_LETTERS = ['C', 'W', 'M', 'D', 'N', 'B'];

// ---- the seas ----------------------------------------------------------------------------------

const NAMES = {
  chest: ['Pieces of Eight', 'Gold Rush', 'Chest Quest', 'Coin Toss', 'Buried Booty', 'Treasure Map', 'Jingle Coins', 'X Marks the Spot', 'Pirate Pockets', 'Shiny Shores', 'Gold Doubloons', 'Lucky Penny', 'Coin Cove', 'Treasure Trove', 'Captain’s Fortune'],
  castle: ['Sandy Towers', 'Bucket and Spade', 'Moat Madness', 'Castle Crumble', 'Tall Towers', 'Beach Kingdom', 'Sand Fort', 'Tide’s Coming', 'Turret Trouble', 'Sandy Kingdom', 'Knock Knock', 'Dune Castle', 'Sand Palace', 'Royal Beach', 'King of the Sand'],
  safe: ['Locked Up', 'Safe Cracker', 'Gold Bars', 'Combination', 'Big Vault', 'Click Click', 'Bank of the Sea', 'Steel Doors', 'Golden Stack', 'Treasury', 'Secret Code', 'Heavy Metal', 'Gold Reserve', 'Vault Door', 'Fort Knots'],
  trunk: ['Packed Up', 'Strap Snap', 'Suitcase Stack', 'Travel Trunks', 'Baggage Claim', 'Heavy Load', 'Buckle Up', 'Steamer Trunk', 'Overpacked', 'Luggage Cart', 'Trunk Show', 'Sea Trip', 'Unpacked', 'Carry On', 'Big Holiday'],
  gift: ['Surprise!', 'Unwrap It', 'Bows and Ribbons', 'Party Presents', 'Mystery Box', 'Gift Wrap', 'Peek Inside', 'Ribbon Rush', 'Present Pile', 'Wrapped Up', 'What’s Inside?', 'Gift Exchange', 'Birthday Bay', 'Box of Fun', 'Big Surprise'],
  cannon: ['Load Up', 'Fire Away', 'Cannonball', 'Boom!', 'Full Broadside', 'Ready, Aim', 'Ship’s Cannons', 'Big Bang', 'Powder Keg', 'Kaboom Cove', 'Cannon Crew', 'Double Shot', 'Thunder Point', 'Salute', 'Grand Salute'],
  crab: ['Sideways', 'Crab Shuffle', 'Rock Pool', 'Pinchy', 'Home Sweet Home', 'Scuttle', 'Tide Pools', 'Crab Crossing', 'Claws Out', 'Hermit Hurry', 'Crab Parade', 'Sandy Scurry', 'Shell Shock', 'Crab Cakes', 'Crab Race'],
  jelly: ['Wobble', 'Jiggly', 'Floaty', 'Jelly Drift', 'Glow Jelly', 'Bobbing Along', 'Jelly Jam', 'Wibble Wobble', 'Squishy Sea', 'Moon Jelly', 'Jelly Chase', 'Pink Drift', 'Float Away', 'Jelly Party', 'Jelly Kingdom'],
  soap: ['Bubble Trouble', 'Suds Up', 'Squeaky Clean', 'Slippery', 'Rub-a-Dub', 'Soap Slide', 'Foam Party', 'Scrub the Deck', 'Lather Up', 'Slip and Slide', 'Clean Sweep', 'Bath Time', 'Wash Day', 'Suds Storm', 'Sparkle Clean'],
  clam: ['Pearl Diver', 'Clam Up', 'Pearly Gates', 'Oyster Bay', 'String of Pearls', 'Shell Game', 'Deep Pearls', 'Clam Bake', 'Pearl Drop', 'Shiny Pearls', 'Mother of Pearl', 'Clam Castle', 'Pearl Necklace', 'Pearl Rain', 'Pearl Palace'],
  flow: ['Go With the Flow', 'Upstream', 'Sideways Sea', 'Riptide', 'Drift Left', 'Swept Away', 'Wave Riders', 'Crosscurrent', 'Tidal Pull', 'Undertow', 'Easy Breeze', 'Rushing River', 'Turnabout', 'Upside Down', 'Big Current'],
  portal: ['Spin Cycle', 'Round and Round', 'Whirly', 'Swirl', 'Twister', 'Maelstrom', 'Loop the Loop', 'Spin Out', 'Eddy', 'Dizzy', 'Vortex', 'Whirligig', 'Spinning Tops', 'Whirlwind', 'Grand Whirl'],
  jigsaw: ['Missing Pieces', 'Corner Piece', 'Fit Together', 'Jigsaw Jam', 'Puzzle Time', 'Picture Perfect', 'Edge Pieces', 'Snap In', 'Puzzled', 'Piece by Piece', 'Big Picture', 'Mix and Match', 'Puzzle Pals', 'Brain Teaser', 'Puzzle Masterpiece'],
  palm: ['Coconut Drop', 'Palm Shake', 'Bonk!', 'Tropical', 'Island Life', 'Coco Loco', 'Palm Beach', 'Nut Case', 'Falling Fruit', 'Shady Palms', 'Coconut Crew', 'Hula Hoop', 'Tiki Time', 'Palm Party', 'Coconut Kingdom'],
  pinata: ['Swing!', 'Candy Rain', 'Fiesta', 'Party Time', 'Whack-a-Piñata', 'Confetti', 'Sweet Treats', 'Star Piñata', 'Party Popper', 'Celebrate', 'Candy Crash', 'Grand Fiesta', 'Big Bash', 'Last Party', 'Grand Finale'],
};

/** The new item of each sea, in order (levels 76, 91, 106, …). */
const SEAS = ['chest', 'castle', 'safe', 'trunk', 'gift', 'cannon', 'crab', 'jelly', 'soap', 'clam', 'flow', 'portal', 'jigsaw', 'palm', 'pinata'];

/** Items from the first six seas that can join the mix. */
const OLD = ['crate', 'bubble', 'sand', 'toy', 'seaweed', 'paint'];

// ---- placing things ----------------------------------------------------------------------------

/** A level being built: its shape and an items grid of single letters. */
function blank(shape) {
  return { shape, rows: shape.length, cols: shape[0].length, grid: shape.map((r) => [...r].map(() => '.')), extra: {}, goal: new Set() };
}

const open = (L, r, c) => r >= 0 && r < L.rows && c >= 0 && c < L.cols && L.shape[r][c] !== '#';
/** Letters that are only on the floor (a piece still sits on top). */
const FLOOR = new Set(['.', 's', 'P', 'R']);
const solidAt = (L, r, c) => open(L, r, c) && !FLOOR.has(L.grid[r][c]);

/** A square is free for a solid item if it's empty and nothing solid touches it. */
function freeFor(L, r, c, { rows = [0, L.rows - 1] } = {}) {
  if (!open(L, r, c) || L.grid[r][c] !== '.' || r < rows[0] || r > rows[1]) return false;
  return ![[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dr, dc]) => solidAt(L, r + dr, c + dc));
}

/**
 * Place `count` of `ch`, mirrored left–right where possible (pretty boards). Returns how many
 * it placed (fewer if the board ran out of room).
 */
function place(L, rng, ch, count, opts = {}) {
  let placed = 0;
  for (let tries = 0; tries < 300 && placed < count; tries++) {
    const r = Math.floor(rng() * L.rows);
    const c = Math.floor(rng() * L.cols);
    const m = L.cols - 1 - c;
    const ok = opts.floor ? (rr, cc) => open(L, rr, cc) && L.grid[rr][cc] === '.' && (!opts.rows || (rr >= opts.rows[0] && rr <= opts.rows[1])) : (rr, cc) => freeFor(L, rr, cc, opts);
    if (!ok(r, c)) continue;
    if (count - placed >= 2 && m !== c) {
      if (!ok(r, m) || Math.abs(m - c) < 2) continue;
      L.grid[r][c] = ch;
      L.grid[r][m] = ch;
      placed += 2;
    } else {
      L.grid[r][c] = ch;
      placed += 1;
    }
  }
  return placed;
}

const between = (rng, [lo, hi]) => lo + Math.floor(rng() * (hi - lo + 1));

/**
 * Add one kind of thing to a level. `easy` keeps counts low. Returns false when it doesn't fit
 * (the caller picks something else).
 */
function add(L, kind, rng, easy, pieces) {
  const n = (range) => (easy ? range[0] : between(rng, range));
  const top = Math.floor(L.rows / 2);
  switch (kind) {
    case 'chest': return place(L, rng, 'h', n([2, 3])) > 0 && (L.goal.add('coin'), true);
    case 'castle': {
      // Only boosters knock castles down, so there are only ever a few.
      const k = place(L, rng, 'k', n([1, 2]), { rows: [1, L.rows - 2] });
      if (!easy && rng() < 0.25) place(L, rng, 'K', 1, { rows: [1, L.rows - 2] });
      return k > 0 && (L.goal.add('castle'), true);
    }
    case 'safe': return place(L, rng, 'v', n([1, 2]), { rows: [1, L.rows - 2] }) > 0 && (L.goal.add('gold'), true);
    case 'trunk': return place(L, rng, 'u', 1, { rows: [1, L.rows - 2] }) > 0 && (L.goal.add('trunk'), true);
    case 'gift': return place(L, rng, 'x', n([2, 4])) > 0 && (L.goal.add('gift'), true);
    case 'cannon': return place(L, rng, 'o', n([1, 2])) > 0 && (L.goal.add('cannon'), true);
    case 'jelly': return place(L, rng, 'j', n([1, 2])) > 0 && (L.goal.add('jelly'), true);
    case 'soap': return place(L, rng, 'a', n([1, 2]), { rows: [1, L.rows - 2] }) > 0 && (L.goal.add('soap'), L.goal.add('suds'), true);
    case 'palm': return place(L, rng, 'l', n([2, 3]), { rows: [0, top] }) > 0 && (L.goal.add('coconut'), true);
    case 'pinata': return place(L, rng, 'y', n([1, 2])) > 0 && (L.goal.add('pinata'), true);
    case 'crab': {
      // Rock pools on the bottom row; crabs start in the top half.
      const bottom = L.rows - 1;
      const pools = place(L, rng, 'R', 2, { floor: true, rows: [bottom, bottom] });
      if (!pools) return false;
      return place(L, rng, 'r', n([1, 2]), { rows: [1, top] }) > 0 && (L.goal.add('crab'), true);
    }
    case 'clam': {
      // Clams sit in the top row with an open square below; their pearls fall to the bottom.
      // (Not with currents or whirlpools: a clam only feeds the square straight below it.)
      if (L.extra.flow || L.extra.portals || L.grid.flat().includes('p')) return false; // (and not with paint: two slow goals)
      let k = 0;
      for (let tries = 0; tries < 40 && k < n([1, 2]); tries++) {
        const c = Math.floor(rng() * L.cols);
        if (!freeFor(L, 0, c) || !open(L, 1, c) || L.grid[1][c] !== '.') continue;
        L.grid[0][c] = 'q';
        k++;
      }
      if (!k) return false;
      L.extra.pearls = k * (easy ? 2 : between(rng, [2, 3])); // 2–3 pearls per clam
      L.goal.add('pearl');
      return true;
    }
    case 'flow': {
      if (L.extra.portals || L.grid.flat().includes('q')) return false;
      L.extra.flow = ['up', 'left', 'right'][Math.floor(rng() * 3)];
      return true;
    }
    case 'portal': {
      if (L.extra.flow || L.extra.portals || L.grid.flat().includes('q')) return false;
      // Two columns linked both ways: the bottom of each feeds the top of the other.
      const cols = [];
      for (let tries = 0; tries < 40 && cols.length === 0; tries++) {
        const c = 1 + Math.floor(rng() * Math.floor(L.cols / 2 - 1));
        const m = L.cols - 1 - c;
        const bottomOf = (col) => [...Array(L.rows).keys()].reverse().find((r) => open(L, r, col));
        const topOf = (col) => [...Array(L.rows).keys()].find((r) => open(L, r, col));
        if ([c, m].every((col) => bottomOf(col) !== undefined && L.grid[bottomOf(col)][col] === '.' && L.grid[topOf(col)][col] === '.')) {
          cols.push([[bottomOf(c), c], [topOf(m), m]], [[bottomOf(m), m], [topOf(c), c]]);
        }
      }
      if (!cols.length) return false;
      L.extra.portals = easy || rng() < 0.5 ? [cols[0]] : cols;
      return true;
    }
    case 'jigsaw': {
      // Puzzle squares come in small blocks, each needing one character.
      L.extra.jigsaw ??= L.shape.map((r) => [...r].map(() => '.'));
      const blocks = n([1, 2]);
      let made = 0;
      for (let tries = 0; tries < 60 && made < blocks; tries++) {
        const r = Math.floor(rng() * (L.rows - 1));
        const c = Math.floor(rng() * (L.cols - 1));
        const cells = [[r, c], [r, c + 1], [r + 1, c], [r + 1, c + 1]];
        if (!cells.every(([rr, cc]) => open(L, rr, cc) && L.extra.jigsaw[rr][cc] === '.')) continue;
        const letter = PIECE_LETTERS[Math.floor(rng() * pieces)];
        for (const [rr, cc] of cells) L.extra.jigsaw[rr][cc] = letter;
        made++;
      }
      if (!made) return false;
      L.goal.add('jigsaw');
      return true;
    }
    // ---- the first six seas' items ----
    case 'crate': return place(L, rng, rng() < 0.6 ? '1' : '2', n([2, 4]), { rows: [1, L.rows - 2] }) > 0 && (L.goal.add('crate'), true);
    case 'bubble': return place(L, rng, 'b', n([2, 4]), { floor: true }) > 0 && (L.goal.add('bubble'), true);
    case 'sand': {
      if ([...L.grid.flat()].includes('p')) return false;
      const bottom = L.rows - 2;
      return place(L, rng, 's', n([2, 4]), { floor: true, rows: [Math.floor(L.rows / 2), bottom] }) > 0 && (L.goal.add('sand'), true);
    }
    case 'toy': {
      if (L.extra.toys) return false;
      place(L, rng, 't', 1, { floor: true, rows: [0, 2] });
      L.extra.toys = n([2, 3]);
      L.goal.add('toy');
      return true;
    }
    case 'seaweed': return place(L, rng, 'g', n([1, 2]), { rows: [2, L.rows - 2] }) > 0 && (L.goal.add('seaweed'), true);
    case 'paint': {
      if (L.grid.flat().includes('s') || L.grid.flat().includes('q') || L.rows * L.cols > 36) return false; // paint goals want small boards
      return place(L, rng, 'p', 3) > 0 && (L.goal.add('paint'), true);
    }
  }
  return false;
}

// ---- the levels --------------------------------------------------------------------------------

const TIERS = ['medium', 'hard', 'expert'];

function design(sea, i, rng) {
  const kind = SEAS[sea];
  const easy = i < 2;
  const solo = i < 3;
  const tier = easy ? 'gentle' : TIERS[Math.floor(rng() * TIERS.length)];
  const needsPlain = ['crab', 'portal', 'clam'].includes(kind);
  const shapeName = easy || needsPlain ? (needsPlain ? PLAIN_SHAPES : EASY_SHAPES)[Math.floor(rng() * 3)] : ANY_SHAPES[Math.floor(rng() * ANY_SHAPES.length)];
  // Fewer kinds of piece means more big matches, so more boosters: item goals need them.
  const pieces = easy ? 4 : 4 + Math.floor(rng() * 2);
  const L = blank(SHAPES[shapeName]);

  if (!add(L, kind, rng, easy, pieces)) throw new Error(`sea ${sea + 7} level ${i + 1}: couldn't place ${kind}`);
  // Currents and whirlpools have no goal of their own: lost toys ride them home.
  if ((kind === 'flow' || kind === 'portal') && solo) add(L, 'toy', rng, easy, pieces);

  if (!solo) {
    const pool = [...OLD, ...SEAS.slice(0, sea)];
    const want = rng() < 0.7 ? 1 : 2;
    let mixed = 0;
    for (let tries = 0; tries < 12 && mixed < want; tries++) {
      const extra = pool[Math.floor(rng() * pool.length)];
      if (extra === kind) continue;
      // At most three goals on a level (soap brings two: soap and suds; currents and whirlpools none).
      const cost = extra === 'soap' ? 2 : extra === 'flow' || extra === 'portal' ? 0 : 1;
      if (L.goal.size + cost > 3) continue;
      if (add(L, extra, rng, true, pieces)) mixed++; // the mixed-in item at its smallest count
    }
    if (L.goal.size === 0) add(L, 'toy', rng, false, pieces);
  }

  const out = {
    name: NAMES[kind][i],
    tier,
    shape: shapeName === 'full' ? null : L.shape,
    pieces,
    goal: { type: 'items', items: [...L.goal] },
    items: L.grid.map((r) => r.join('')),
  };
  if (L.extra.toys) out.toys = L.extra.toys;
  if (L.extra.pearls) out.pearls = L.extra.pearls;
  if (L.extra.flow) out.flow = L.extra.flow;
  if (L.extra.portals) out.portals = L.extra.portals;
  if (L.extra.jigsaw) out.jigsaw = L.extra.jigsaw.map((r) => r.join(''));
  return out;
}

/** Levels 76–300, in order. */
export function generateSeas() {
  const out = [];
  SEAS.forEach((_, sea) => {
    const rng = seeded(7919 * (sea + 7));
    for (let i = 0; i < 15; i++) out.push(design(sea, i, rng));
  });
  return out;
}
