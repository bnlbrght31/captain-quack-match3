// Inline SVG icons (original, drawn in code). All 24×24, stroked in currentColor.
const svg = (body: string, fill = 'none') =>
  `<svg viewBox="0 0 24 24" fill="${fill}" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  soundOn: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18.3 6.3a8 8 0 0 1 0 11.4"/>'),
  soundOff: svg('<path d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" fill="currentColor"/><path d="M16 9.5l5 5M21 9.5l-5 5"/>'),
  home: svg('<path d="M4 11l8-7 8 7"/><path d="M6 10v9h4v-5h4v5h4v-9"/>'),
  back: svg('<path d="M15 5l-7 7 7 7"/>'),
  pencil: svg('<path d="M4 20l4-1 10-10-3-3L5 16z"/><path d="M13.5 7.5l3 3"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  minus: svg('<path d="M5 12h14"/>'),
  city: svg('<path d="M3 21h18"/><path d="M5 21V10l4-3 4 3v11" fill="currentColor"/><path d="M13 21V4h6v17"/><path d="M16 8v.01M16 12v.01M16 16v.01"/>'),
  shovel: svg('<path d="M14.5 9.5L20 4M18 2.5L21.5 6"/><path d="M14.5 9.5l-3-1L4 15c-1.500 3-1 5-1 6 1 0 3 .5 6-1l6.500-7.500z" fill="currentColor"/>'),
  /** City cash: a gold coin. */
  cash:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="#ffc928" stroke="#c98d0a" stroke-width="1.8"/><circle cx="12" cy="12" r="7" fill="none" stroke="#e5a910" stroke-width="1.4"/>' +
    '<path d="M14.600 9.300q-1-1.300-2.700-1.300-2.500 0-2.500 1.900 0 1.700 2.600 2.100 2.700.4 2.700 2.200 0 1.900-2.700 1.900-1.900 0-2.900-1.500M12 6.300v11.400" fill="none" stroke="#8f6206" stroke-width="1.700" stroke-linecap="round"/></svg>',
  play: svg('<path d="M8 5.5v13l10-6.5z" fill="currentColor"/>'),
  clock: svg('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2"/><path d="M9.5 2.5h5"/>'),
  trophy: svg('<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4"/><path d="M12 13v4M8.5 20h7M10 17h4"/>'),
  waves: svg('<path d="M3 9c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/><path d="M3 15c2-2 4-2 6 0s4 2 6 0 4-2 6 0"/>'),
  star: svg('<path d="M12 3.2l2.6 5.5 6 .8-4.4 4.1 1.1 6-5.3-2.9-5.3 2.9 1.1-6L3.4 9.5l6-.8z" fill="currentColor" stroke-width="1.6"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  flag: svg('<path d="M6 21V4"/><path d="M6 4h11l-2.5 4L17 12H6" fill="currentColor"/>'),
  target: svg('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'),
  bolt: svg('<path d="M13 2.5L5 13.5h6l-1 8 8-11h-6z" fill="currentColor" stroke-width="1.6"/>'),
  cascade: svg('<path d="M5 4l7 5 7-5"/><path d="M5 10l7 5 7-5"/><path d="M5 16l7 5 7-5"/>'),
  stars3: svg('<path d="M12 2.5l1.6 3.4 3.7.5-2.7 2.5.7 3.7L12 10.8l-3.3 1.8.7-3.7-2.7-2.5 3.7-.5z" fill="currentColor" stroke-width="1.2"/><path d="M6 12.5l1.2 2.5 2.7.4-2 1.9.5 2.7L6 18.7 3.6 20l.5-2.7-2-1.9 2.7-.4z" fill="currentColor" stroke-width="1.2"/><path d="M18 12.5l1.2 2.5 2.7.4-2 1.9.5 2.7-2.4-1.3-2.4 1.3.5-2.7-2-1.9 2.7-.4z" fill="currentColor" stroke-width="1.2"/>'),
  medal: svg('<circle cx="12" cy="14" r="6"/><path d="M8.5 9L6 3h4l2 4 2-4h4l-2.5 6"/>'),
  iceberg: svg('<path d="M3 17l4-6 2 2 3-7 4 5 2-2 3 8z" fill="currentColor" stroke-width="1.6"/><path d="M2 20c2-1.2 4-1.2 6 0s4 1.2 6 0 4-1.2 6 0"/>'),
  ship: svg('<path d="M3 15h18l-2.5 4.5h-13z" fill="currentColor"/><path d="M6 15v-4h12v4"/><path d="M9 11V7h2v4M13 11V7h2v4"/>'),
  /** A skipped level on the map: a red-and-white life ring. */
  lifeRing:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="#fff" stroke-width="5"/>' +
    '<circle cx="12" cy="12" r="8" fill="none" stroke="#e8483f" stroke-width="5" stroke-dasharray="6.28 6.28" transform="rotate(-22 12 12)"/>' +
    '<circle cx="12" cy="12" r="10.5" fill="none" stroke="#7a2a25" stroke-width="0.8"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="#7a2a25" stroke-width="0.8"/></svg>',
  refresh: svg('<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 5v6h-6"/>'),
};
