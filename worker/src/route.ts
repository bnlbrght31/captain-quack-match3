// Which object and action a request path names. Kept apart from index.ts so it can be unit-tested.
//
//   /v1/family/:code          Plushie Blast's family save
//   /v1/family/:code/quack    Quack!'s family save (same family object, its own document)
//   /v1/group/:code[/action]  a Titanic crew (join | leave | tally | chat | settings)
export interface Route {
  kind: 'family' | 'group';
  code: string;
  action: string;
}

const FAMILY_ACTIONS = ['', 'quack'];
const GROUP_ACTIONS = ['', 'join', 'leave', 'tally', 'chat', 'settings'];

export function route(pathname: string): Route | null {
  const m = /^\/v1\/(family|group)\/([^/]+)(?:\/([a-z]+))?$/.exec(pathname);
  if (!m) return null;
  const kind = m[1] as Route['kind'];
  const action = m[3] ?? '';
  if (!(kind === 'family' ? FAMILY_ACTIONS : GROUP_ACTIONS).includes(action)) return null;
  return { kind, code: decodeURIComponent(m[2]).toLowerCase(), action };
}
