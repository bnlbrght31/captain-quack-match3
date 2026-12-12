// The check every typed crew-chat message goes through, on the device (for an instant hint) and
// again on the server (so an old or tampered app can't skip it). Kids in a crew may be from
// other families, so: no links, emails or phone numbers, and no rude or unkind words.
//
// The word lists are ROT13-encoded so the repo doesn't read like a list of swear words.
// Decode one with rot13() below to read or edit it.

export const MAX_TYPED = 80;

export type TypedProblem = 'empty' | 'long' | 'contact' | 'unkind';
export type TypedCheck = { ok: true; text: string } | { ok: false; problem: TypedProblem };

/** What to tell a kid whose message was stopped. */
export const TYPED_HINT: Record<TypedProblem, string> = {
  empty: 'Type a message first.',
  long: `That's a long one! Keep it under ${MAX_TYPED} letters.`,
  contact: "Links, emails and phone numbers can't be sent.",
  unkind: "Oops! Let's use kind words.",
};

export function rot13(s: string): string {
  return s.replace(/[a-z]/g, (c) => String.fromCharCode(((c.charCodeAt(0) - 97 + 13) % 26) + 97));
}

/** Blocked anywhere inside a word ("…ing", "…er" and so on). */
const INSIDE = 'shpx fuvg ovgpu phag chffl juber fyhg onfgneq nffubyr avtt snttbg ergneq gjng cbea zbgures';
/** Blocked only as whole words (so "class", "hello" and "scrap" are fine). */
const WHOLE = 'nff qvpx pbpx snt cvff cvffrq qnza uryy penc frk fghcvq vqvbg qhzo ybfre wrex jnax';
/** Blocked as whole phrases (underscore = space). */
const PHRASES = 'fuhg_hc ungr_lbh xvyy_lbh';

// Each letter may be repeated ("fuuuun"), so stretched spellings are caught too.
const stretch = (word: string) => [...word].map((c) => (c === ' ' ? ' +' : `${c}+`)).join('');
const decode = (list: string) => list.split(' ').map((w) => rot13(w).replace(/_/g, ' '));
const INSIDE_RE = new RegExp(decode(INSIDE).map(stretch).join('|'));
const WHOLE_RE = new RegExp(`\\b(?:${[...decode(WHOLE), ...decode(PHRASES)].map(stretch).join('|')})s?\\b`);

const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', $: 's', '!': 'i', '|': 'i' };

/** Lower case, accents off, 5h1t → shit, and dots or stars inside words removed (f.u.c.k → fuck). */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[013457@$!|]/g, (c) => LEET[c] ?? c)
    .replace(/[^a-z\s]/g, '')
    .replace(/\s+/g, ' ');
}

const CONTACT = [
  /https?:|www\.|\w\.(com|net|org|io|co|me|ly|app|gg|tv|us|uk)\b/i,
  /@/, // emails and handles
];

/** Whether a typed message may be sent, and the tidied text if so. */
export function checkTyped(raw: unknown): TypedCheck {
  if (typeof raw !== 'string') return { ok: false, problem: 'empty' };
  // Tidy: no control characters, single spaces.
  const text = raw.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, problem: 'empty' };
  if ([...text].length > MAX_TYPED) return { ok: false, problem: 'long' };
  // Five or more digits anywhere could be a phone number or an address.
  if (CONTACT.some((re) => re.test(text)) || (text.match(/\d/g)?.length ?? 0) >= 5) return { ok: false, problem: 'contact' };
  const plain = normalize(text);
  if (INSIDE_RE.test(plain) || WHOLE_RE.test(plain)) return { ok: false, problem: 'unkind' };
  return { ok: true, text };
}
