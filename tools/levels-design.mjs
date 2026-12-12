// The 30 level designs: shape, pieces and goal. Move limits and star scores are NOT set here;
// tools/calibrate.ts plays every level with bots and fills them in, then writes
// src/levels/levels.json. Run: npm run levels
//
// Shapes: '.' playable, '#' blocked.
const S = {
  six: ['......', '......', '......', '......', '......', '......'],
  seven: ['.......', '.......', '.......', '.......', '.......', '.......', '.......'],
  full: null, // 8×8
  corners: ['#......#', '........', '........', '........', '........', '........', '........', '#......#'],
  diamond: ['##....##', '#......#', '........', '........', '........', '........', '#......#', '##....##'],
  donut: ['........', '........', '........', '...##...', '...##...', '........', '........', '........'],
  ship: ['........', '........', '........', '........', '#......#', '##....##', '###..###'],
  heart: ['#..##..#', '........', '........', '........', '#......#', '##....##', '###..###'],
  plus: ['##....##', '##....##', '........', '........', '........', '........', '##....##', '##....##'],
  stripes: ['........', '.#....#.', '........', '........', '........', '........', '.#....#.', '........'],
  hourglass: ['........', '#......#', '##....##', '###..###', '###..###', '##....##', '#......#', '........'],
  anchor: ['###..###', '###..###', '........', '###..###', '###..###', '#..##..#', '#......#', '##....##'],
};

const collect = (...pairs) => ({ type: 'collect', targets: pairs.map(([piece, count]) => ({ piece, count })) });
const score = (n) => ({ type: 'score', score: n });

// tier sets how hard calibration makes the level (see calibrate.ts).
export const DESIGNS = [
  // ---- 1–10: very gentle (4–5 kinds of piece, small boards) ----
  // The line-up rotates so every animal is on at least 6 of these boards and is a goal at least once.
  { name: 'Ahoy!', tier: 'gentle', shape: S.six, pieces: ['captain', 'cow', 'mono', 'bull'], goal: collect(['captain', 12]) },
  { name: 'Moo Crew', tier: 'gentle', shape: S.seven, pieces: ['cow', 'bigDino', 'ninaDino', 'captain'], goal: collect(['cow', 14]) },
  { name: 'First Points', tier: 'gentle', shape: S.seven, pieces: ['mono', 'bull', 'ninaDino', 'bigDino'], goal: score(1200) },
  { name: 'Monkey Business', tier: 'gentle', shape: S.full, pieces: ['mono', 'captain', 'ninaDino', 'bull'], goal: collect(['mono', 20]) },
  { name: 'Dino Dash', tier: 'gentle', shape: S.corners, pieces: ['bigDino', 'cow', 'mono', 'ninaDino'], goal: collect(['bigDino', 16]) },
  { name: 'Deck Swab', tier: 'gentle', shape: S.full, pieces: ['captain', 'cow', 'bull', 'bigDino'], goal: score(1400) },
  { name: 'Niña Says Hi', tier: 'gentle', shape: S.seven, pieces: ['ninaDino', 'captain', 'cow', 'mono', 'bull'], goal: collect(['ninaDino', 10]) },
  { name: 'Diamond Deck', tier: 'gentle', shape: S.diamond, pieces: ['bull', 'cow', 'bigDino', 'ninaDino', 'mono'], goal: collect(['bull', 10], ['cow', 10]) },
  { name: 'Sea Breeze', tier: 'gentle', shape: S.full, pieces: ['captain', 'bigDino', 'ninaDino', 'bull', 'mono'], goal: score(1000) },
  { name: 'Captain’s Heart', tier: 'gentle', shape: S.heart, pieces: ['captain', 'cow', 'bigDino', 'ninaDino', 'bull'], goal: collect(['captain', 13]) },
  // ---- 11–20: getting going (5–6 kinds, shaped boards, two-piece goals) ----
  { name: 'Bull’s Eye', tier: 'medium', shape: S.full, pieces: 6, goal: collect(['bull', 12]) },
  { name: 'Donut Island', tier: 'medium', shape: S.donut, pieces: 5, goal: score(1500) },
  { name: 'All Aboard', tier: 'medium', shape: S.ship, pieces: 5, goal: collect(['mono', 14], ['cow', 10]) },
  { name: 'Stomp Stomp', tier: 'medium', shape: S.full, pieces: 6, goal: collect(['bigDino', 18]) },
  { name: 'Portholes', tier: 'medium', shape: S.stripes, pieces: 6, goal: score(1500) },
  { name: 'Red Sky', tier: 'medium', shape: S.corners, pieces: 6, goal: collect(['captain', 14], ['ninaDino', 14]) },
  { name: 'Full Steam', tier: 'medium', shape: S.full, pieces: 6, goal: score(1600) },
  { name: 'Cow Diamonds', tier: 'medium', shape: S.diamond, pieces: 6, goal: collect(['cow', 18]) },
  { name: 'Best Friends', tier: 'medium', shape: S.heart, pieces: 6, goal: collect(['captain', 10], ['cow', 10], ['mono', 10]) },
  { name: 'Crossroads', tier: 'medium', shape: S.plus, pieces: 6, goal: score(1400) },
  // ---- 21–30: a challenge for the 9-year-old (6 kinds, tighter moves) ----
  { name: 'Stampede', tier: 'hard', shape: S.full, pieces: 6, goal: collect(['bull', 26]) },
  { name: 'Hourglass', tier: 'hard', shape: S.hourglass, pieces: 6, goal: score(1500) },
  { name: 'Dino Duo', tier: 'hard', shape: S.full, pieces: 6, goal: collect(['bigDino', 18], ['ninaDino', 18]) },
  { name: 'Monkey Ring', tier: 'hard', shape: S.donut, pieces: 6, goal: collect(['mono', 20]) },
  { name: 'Choppy Seas', tier: 'hard', shape: S.corners, pieces: 6, goal: score(1800) },
  { name: 'Ship Shape', tier: 'hard', shape: S.ship, pieces: 6, goal: collect(['captain', 20], ['bull', 20]) },
  { name: 'Drop Anchor', tier: 'hard', shape: S.anchor, pieces: 6, goal: collect(['cow', 14], ['mono', 14]) },
  { name: 'Storm Warning', tier: 'hard', shape: S.stripes, pieces: 6, goal: score(2000) },
  { name: 'Moo-nlight', tier: 'hard', shape: S.diamond, pieces: 6, goal: collect(['cow', 22]) },
  {
    name: 'Captain’s Party',
    tier: 'hard',
    shape: S.heart,
    pieces: 6,
    goal: collect(['captain', 12], ['cow', 12], ['mono', 12], ['bigDino', 12], ['ninaDino', 12], ['bull', 12]),
  },
];
