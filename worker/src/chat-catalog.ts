// Everything a group chat message can be. There is no free typing: the server only accepts
// these, so there's nothing to moderate and a 5-year-old can join in without reading.

/** Stickers: each buddy's happy and crying faces, plus a few extras. */
export const STICKERS = [
  'captain-happy', 'captain-cry', 'cow-happy', 'cow-cry', 'mono-happy', 'mono-cry',
  'bigDino-happy', 'bigDino-cry', 'ninaDino-happy', 'ninaDino-cry', 'bull-happy', 'bull-cry',
  'ship', 'iceberg', 'fireworks', 'heart',
] as const;

/** Ready-made messages, read aloud when tapped. `{n}` is a level number the game fills in. */
export const PHRASES = {
  goCrew: 'Go crew!',
  steerHarder: 'Steer harder!',
  stuck: "I'm stuck on level {n}",
  niceJob: 'Nice job!',
  weDidIt: 'We did it!',
  almost: 'Almost there!',
  oneMore: 'One more level!',
  helpMe: 'Help me!',
  loveYou: 'Love you!',
  hi: 'Hi crew!',
  playing: "I'm playing now!",
  goodnight: 'Good night, crew!',
} as const;

export type PhraseId = keyof typeof PHRASES;

/** News the game posts by itself. */
export const NEWS = ['level', 'stars3', 'progress', 'goal'] as const;
export type NewsKind = (typeof NEWS)[number];

export type ChatBody =
  | { kind: 'sticker'; sticker: (typeof STICKERS)[number] }
  | { kind: 'phrase'; phrase: PhraseId; n?: number }
  | { kind: 'news'; news: NewsKind; n?: number };

export interface ChatMessage {
  id: number;
  at: string;
  /** Member id of the sender. */
  from: string;
  body: ChatBody;
}

const okNumber = (n: unknown) => n === undefined || (Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 9999);

/** A chat body if `x` is one of the allowed messages, else null. */
export function parseChatBody(x: unknown): ChatBody | null {
  if (typeof x !== 'object' || x === null) return null;
  const b = x as Record<string, unknown>;
  if (b.kind === 'sticker' && (STICKERS as readonly unknown[]).includes(b.sticker)) {
    return { kind: 'sticker', sticker: b.sticker as (typeof STICKERS)[number] };
  }
  if (b.kind === 'phrase' && typeof b.phrase === 'string' && Object.hasOwn(PHRASES, b.phrase) && okNumber(b.n)) {
    return { kind: 'phrase', phrase: b.phrase as PhraseId, ...(b.n !== undefined && { n: b.n as number }) };
  }
  if (b.kind === 'news' && (NEWS as readonly unknown[]).includes(b.news) && okNumber(b.n)) {
    return { kind: 'news', news: b.news as NewsKind, ...(b.n !== undefined && { n: b.n as number }) };
  }
  return null;
}

/** The words of a message, for showing and reading aloud. */
export function chatText(body: ChatBody, senderName: string): string {
  switch (body.kind) {
    case 'sticker':
      return '';
    case 'phrase':
      return PHRASES[body.phrase].replace('{n}', String(body.n ?? '?'));
    case 'news':
      if (body.news === 'level') return `${senderName} finished level ${body.n ?? '?'}`;
      if (body.news === 'stars3') return `${senderName} got 3 stars on level ${body.n ?? '?'}`;
      if (body.news === 'progress') return `The crew is ${body.n ?? 0}% of the way there`;
      return 'The crew made it past the iceberg!';
  }
}
