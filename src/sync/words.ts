// Family and group codes: three short words and a two-digit number, e.g. "anchor mango puffin 27".
// Easy to read out and type on a tablet, and about two billion possibilities.
import type { Rng } from '../engine';

export const WORDS = [
  'anchor', 'apple', 'arrow', 'badger', 'banana', 'basket', 'beach', 'bear', 'bell', 'berry',
  'bird', 'blanket', 'boat', 'bubble', 'bucket', 'bunny', 'button', 'cactus', 'cake', 'camel',
  'candle', 'canoe', 'carrot', 'castle', 'cherry', 'cloud', 'clover', 'coconut', 'comet', 'cookie',
  'coral', 'crab', 'crayon', 'cricket', 'cupcake', 'daisy', 'dolphin', 'donut', 'dragon', 'drum',
  'duck', 'eagle', 'echo', 'feather', 'fern', 'fig', 'finch', 'flag', 'flute', 'fox',
  'frog', 'garden', 'gecko', 'giraffe', 'grape', 'guitar', 'hammock', 'harbor', 'hippo', 'honey',
  'island', 'jelly', 'kayak', 'kite', 'kitten', 'koala', 'ladder', 'lemon', 'lemur', 'lighthouse',
  'lime', 'lion', 'lizard', 'llama', 'lobster', 'mango', 'maple', 'meadow', 'melon', 'mitten',
  'monkey', 'moon', 'moose', 'muffin', 'noodle', 'oak', 'ocean', 'octopus', 'olive', 'orange',
  'otter', 'owl', 'paddle', 'panda', 'parrot', 'peach', 'peanut', 'pebble', 'pelican', 'penguin',
  'pepper', 'piano', 'pickle', 'pigeon', 'pillow', 'pine', 'pirate', 'pizza', 'planet', 'plum',
  'pony', 'popcorn', 'puffin', 'pumpkin', 'puppy', 'quilt', 'rabbit', 'raccoon', 'rainbow', 'raisin',
  'river', 'robin', 'rocket', 'sail', 'salmon', 'sandal', 'seal', 'shell', 'ship', 'sloth',
  'snail', 'sock', 'sparrow', 'spoon', 'squid', 'star', 'starfish', 'sunny', 'swan', 'taco',
  'teapot', 'tiger', 'toast', 'tomato', 'tortoise', 'tulip', 'turtle', 'tuba', 'unicorn', 'violin',
  'wagon', 'walrus', 'waffle', 'whale', 'willow', 'wombat', 'yak', 'yogurt', 'zebra', 'zucchini',
];

/** A new random code, as stored and sent: "anchor-mango-puffin-27". */
export function makeCode(rng: Rng): string {
  const words: string[] = [];
  while (words.length < 3) {
    const w = WORDS[Math.floor(rng() * WORDS.length)];
    if (!words.includes(w)) words.push(w);
  }
  const n = String(Math.floor(rng() * 100)).padStart(2, '0');
  return `${words.join('-')}-${n}`;
}

/** Read a code however it was typed ("Anchor, mango puffin 27"). Null if it isn't one. */
export function parseCode(input: string): string | null {
  const parts = input.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (parts.length !== 4) return null;
  const [a, b, c, n] = parts;
  if (![a, b, c].every((w) => /^[a-z]{2,10}$/.test(w)) || !/^\d{1,2}$/.test(n)) return null;
  return `${a}-${b}-${c}-${n.padStart(2, '0')}`;
}

/** The code for showing to a person: "anchor mango puffin 27". */
export function showCode(code: string): string {
  return code.split('-').join(' ');
}
