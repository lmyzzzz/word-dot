import { svg } from "lit";
const paths = {
  sprout: svg`<path d="M7 20h10M12 20v-7M12 15C6 15 4 11 4 7c6 0 8 3 8 7M12 13c0-5 3-8 8-8 0 5-3 8-8 8"/>`,
  home: svg`<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 9v11"/>`,
  book: svg`<path d="M4 19V5a2 2 0 0 1 2-2h14v18H6a2 2 0 1 1 0-4h14M8 7h8M8 11h6"/>`,
  repeat: svg`<path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4m14-1v2a3 3 0 0 1-3 3H3"/>`,
  file: svg`<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8m-8 4h8"/>`,
  settings: svg`<path d="M5 4v7m0 4v5m7-16v3m0 4v9m7-16v10m0 4v2"/><path d="M2 11h6m1-4h6m1 7h6"/>`,
  search: svg`<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/>`,
  arrow: svg`<path d="M4 12h15m-6-6 6 6-6 6"/>`,
  external: svg`<path d="M13 5h6v6M19 5l-9 9m9-1v6H5V5h6"/>`,
  bookmark: svg`<path d="M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16l-6-4z"/>`,
  check: svg`<path d="m5 12 4 4L19 6"/>`,
  x: svg`<path d="m6 6 12 12M6 18 18 6"/>`,
  volume: svg`<path d="M11 5 6 9H3v6h3l5 4zm4 4a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/>`,
  spark: svg`<path d="M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Z"/>`,
  download: svg`<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>`,
  trash: svg`<path d="M4 6h16m-10-3h4m4 3-1 14H7L6 6m4 4v6m4-6v6"/>`,
  pen: svg`<path d="m13 6 5 5M4 20l5-1L21 7l-5-5L4 14z"/>`,
  clock: svg`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  chevron: svg`<path d="m9 5 7 7-7 7"/>`,
  left: svg`<path d="m15 5-7 7 7 7"/>`,
  globe: svg`<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-5 4-5 14 0 18 5-4 5-14 0-18Z"/>`,
  upload: svg`<path d="M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4"/>`,
  eye: svg`<path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6z"/><circle cx="12" cy="12" r="2.5"/>`,
};
export type Icon = keyof typeof paths;
export const icon = (name: Icon, size = 18) =>
  svg`<svg width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
