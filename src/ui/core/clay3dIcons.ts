/**
 * @file src/ui/core/clay3dIcons.ts
 * @description Catalogue vectoriel autonome 100 % hors-ligne de la série « Clay 3D Satiné » (Colonne B : 1B à 72B + variantes d'état).
 * Zéro ressource externe : toutes les icônes référencent le bloc partagé #clay-3d-shared-defs injecté dans le DOM.
 */

export type ClayPaletteKey =
  | 'blue'
  | 'cyan'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'violet'
  | 'slate'
  | 'indigo'
  | 'orange'
  | 'teal';

export interface ClayPaletteColors {
  light: string;
  mid: string;
  dark: string;
  deep: string;
  glow: string;
}

export const CLAY_PALETTES: Record<ClayPaletteKey, ClayPaletteColors> = {
  blue: { light: '#93c5fd', mid: '#2563eb', dark: '#1e3a8a', deep: '#172554', glow: '#38bdf8' },
  cyan: { light: '#a5f3fc', mid: '#0891b2', dark: '#155e75', deep: '#083344', glow: '#22d3ee' },
  emerald: { light: '#6ee7b7', mid: '#059669', dark: '#065f46', deep: '#022c22', glow: '#34d399' },
  amber: { light: '#fde68a', mid: '#d97706', dark: '#92400e', deep: '#451a03', glow: '#fbbf24' },
  rose: { light: '#fda4af', mid: '#e11d48', dark: '#9f1239', deep: '#4c0519', glow: '#fb7185' },
  violet: { light: '#ddd6fe', mid: '#7c3aed', dark: '#4c1d95', deep: '#2e1065', glow: '#a78bfa' },
  slate: { light: '#cbd5e1', mid: '#475569', dark: '#1e293b', deep: '#0f172a', glow: '#94a3b8' },
  indigo: { light: '#c7d2fe', mid: '#4f46e5', dark: '#312e81', deep: '#1e1b4b', glow: '#818cf8' },
  orange: { light: '#fed7aa', mid: '#ea580c', dark: '#9a3412', deep: '#431407', glow: '#fb923c' },
  teal: { light: '#99f6e4', mid: '#0d9488', dark: '#115e59', deep: '#042f2e', glow: '#2dd4bf' },
};

function buildClaySharedDefsInner(): string {
  const whiteGrad =
    '<radialGradient id="clayWhite" cx="32%" cy="25%" r="76%"><stop offset="0%" stop-color="#ffffff"/><stop offset="62%" stop-color="#e2e8f0"/><stop offset="100%" stop-color="#94a3b8"/></radialGradient>';
  const palGrads = (Object.keys(CLAY_PALETTES) as ClayPaletteKey[])
    .map((key) => {
      const p = CLAY_PALETTES[key];
      return (
        `<radialGradient id="clayBg_${key}" cx="30%" cy="24%" r="78%"><stop offset="0%" stop-color="${p.light}"/><stop offset="48%" stop-color="${p.mid}"/><stop offset="100%" stop-color="${p.dark}"/></radialGradient>` +
        `<radialGradient id="clayAcc_${key}" cx="30%" cy="24%" r="76%"><stop offset="0%" stop-color="${p.light}"/><stop offset="52%" stop-color="${p.mid}"/><stop offset="100%" stop-color="${p.dark}"/></radialGradient>`
      );
    })
    .join('');
  return `<defs>${whiteGrad}${palGrads}</defs>`;
}

export const CLAY_SHARED_DEFS_SVG = `<svg id="clay-3d-shared-defs" aria-hidden="true" focusable="false" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden;pointer-events:none">${buildClaySharedDefsInner()}</svg>`;

const M = {
  checkBadge: (acc: ClayPaletteKey, x = 44, y = 44, r = 10): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#clayAcc_${acc})" stroke="#fff" stroke-width="1.6"/><path d="M${x - r * 0.42} ${y} L${x - r * 0.1} ${y + r * 0.34} L${x + r * 0.46} ${y - r * 0.34}" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>`,
  plusBadge: (acc: ClayPaletteKey, x = 45, y = 44, r = 10): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#clayAcc_${acc})" stroke="#fff" stroke-width="1.6"/><path d="M${x} ${y - r * 0.48} V${y + r * 0.48} M${x - r * 0.48} ${y} H${x + r * 0.48}" stroke="#fff" stroke-width="2.6" stroke-linecap="round"/>`,
  minusBadge: (acc: ClayPaletteKey, x = 45, y = 44, r = 10): string =>
    `<circle cx="${x}" cy="${y}" r="${r}" fill="url(#clayAcc_${acc})" stroke="#fff" stroke-width="1.6"/><path d="M${x - r * 0.48} ${y} H${x + r * 0.48}" stroke="#fff" stroke-width="2.8" stroke-linecap="round"/>`,
  docSheet: (x = 16, y = 12, w = 30, h = 38): string =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="url(#clayWhite)"/><path d="M${x + w - 9} ${y} L${x + w} ${y + 9} H${x + w - 7} A2 2 0 0 1 ${x + w - 9} ${y + 7} Z" fill="#cbd5e1"/>`,
  calBase: (headerFill = '#ef4444'): string =>
    `<rect x="13" y="15" width="38" height="35" rx="7" fill="url(#clayWhite)"/><path d="M13 22 A7 7 0 0 1 20 15 H44 A7 7 0 0 1 51 22 V25 H13 Z" fill="${headerFill}"/><rect x="21" y="11" width="4.5" height="9" rx="2.2" fill="#e2e8f0" stroke="#64748b" stroke-width="1"/><rect x="38.5" y="11" width="4.5" height="9" rx="2.2" fill="#e2e8f0" stroke="#64748b" stroke-width="1"/>`,
  folderBody: (acc: ClayPaletteKey): string =>
    `<path d="M12 20 A4 4 0 0 1 16 16 H26 L30 20 H48 A4 4 0 0 1 52 24 V45 A5 5 0 0 1 47 50 H17 A5 5 0 0 1 12 45 Z" fill="url(#clayAcc_${acc})"/><rect x="16" y="22" width="32" height="14" rx="3" fill="url(#clayWhite)"/><path d="M11 28 H53 L50 46 A4 4 0 0 1 46 50 H18 A4 4 0 0 1 14 46 Z" fill="url(#clayAcc_${acc})" stroke="#fff" stroke-opacity="0.4" stroke-width="1.2"/>`,
  gearBody: (fillRef: string): string =>
    `${Array.from({ length: 8 }, (_, i) => `<rect x="28.5" y="11" width="7" height="9" rx="2.5" transform="rotate(${i * 45} 32 32)" fill="${fillRef}"/>`).join('')}<circle cx="32" cy="32" r="15" fill="${fillRef}"/><circle cx="32" cy="32" r="6.8" fill="#0f172a" stroke="#fff" stroke-width="2"/>`,
};

export type ClayIconCode =
  | '1B' | '2B' | '3B' | '4B' | '5B' | '6B' | '7B' | '8B' | '9B' | '10B' | '11B' | '11B_unlocked'
  | '12B' | '13B' | '13B_collapse' | '14B' | '15B' | '16B' | '17B' | '18B' | '19B' | '20B' | '21B' | '22B' | '23B' | '24B'
  | '25B' | '26B' | '27B' | '28B' | '29B' | '30B' | '31B' | '32B' | '33B' | '34B' | '35B' | '36B'
  | '37B' | '38B' | '39B' | '39B_collapse' | '40B' | '41B' | '42B' | '43B' | '44B' | '45B' | '46B' | '47B' | '48B'
  | '49B' | '50B' | '51B' | '52B' | '53B' | '54B' | '55B' | '56B' | '57B' | '58B' | '59B' | '60B'
  | '61B' | '62B' | '63B' | '64B' | '65B' | '66B' | '67B' | '68B' | '69B' | '70B' | '71B' | '72B';

export interface ClayIconDef {
  bg: ClayPaletteKey;
  acc: ClayPaletteKey;
  motif: string;
}

export const CLAY_ICON_SPECS: Record<ClayIconCode, ClayIconDef> = {
  '1B': {
    bg: 'blue', acc: 'emerald',
    motif: `${M.calBase('#1d4ed8')}<path d="M23 36 L29.5 42.5 L42 29.5" fill="none" stroke="#059669" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>${M.checkBadge('emerald', 46, 45, 8.5)}`,
  },
  '2B': {
    bg: 'blue', acc: 'amber',
    motif: `<path d="M18 39 H45 A8 8 0 0 0 45 23 A11 11 0 0 0 24 21 A8.5 8.5 0 0 0 18 39 Z" fill="url(#clayWhite)"/><rect x="22" y="34" width="18" height="13" rx="3.5" fill="url(#clayAcc_amber)"/>${M.checkBadge('amber', 46, 44, 8)}`,
  },
  '3B': {
    bg: 'slate', acc: 'amber',
    motif: `<path d="M23 28 V21 A9 9 0 0 1 41 21 V28" fill="none" stroke="#e2e8f0" stroke-width="5.5" stroke-linecap="round"/><rect x="17" y="27" width="30" height="23" rx="6.5" fill="url(#clayAcc_amber)"/><circle cx="32" cy="37" r="3.4" fill="#451a03"/><rect x="30.4" y="38" width="3.2" height="6" rx="1.5" fill="#451a03"/>`,
  },
  '4B': {
    bg: 'emerald', acc: 'cyan',
    motif: `<path d="M46 28 A15 15 0 0 0 20 20" fill="none" stroke="url(#clayWhite)" stroke-width="6" stroke-linecap="round"/><polygon points="15,25 19,14 27,23" fill="url(#clayWhite)"/><path d="M18 36 A15 15 0 0 0 44 44" fill="none" stroke="url(#clayAcc_cyan)" stroke-width="6" stroke-linecap="round"/><polygon points="49,39 45,50 37,41" fill="url(#clayAcc_cyan)"/>`,
  },
  '5B': {
    bg: 'indigo', acc: 'amber',
    motif: `<g transform="rotate(-42 32 32)"><rect x="26" y="14" width="12" height="28" rx="2.5" fill="url(#clayAcc_amber)"/><rect x="26" y="9" width="12" height="7" rx="3" fill="#fb7185"/><rect x="26" y="15" width="12" height="3" fill="#e2e8f0"/><polygon points="26,42 38,42 32,53" fill="#fde68a"/><polygon points="29.5,48.5 34.5,48.5 32,53" fill="#1e293b"/></g>`,
  },
  '6B': {
    bg: 'blue', acc: 'emerald',
    motif: `<path d="M15 13 H42 L49 20 V47 A4 4 0 0 1 45 51 H19 A4 4 0 0 1 15 47 Z" fill="url(#clayWhite)"/><rect x="21" y="13" width="17" height="11" rx="2" fill="#64748b"/><rect x="20" y="32" width="24" height="16" rx="3" fill="#3b82f6"/>${M.checkBadge('emerald', 46, 45, 8)}`,
  },
  '7B': {
    bg: 'indigo', acc: 'amber',
    motif: `<rect x="14" y="14" width="36" height="8" rx="4" fill="url(#clayWhite)"/><rect x="14" y="25" width="36" height="8" rx="4" fill="#93c5fd"/><rect x="14" y="36" width="24" height="8" rx="4" fill="#c7d2fe"/><circle cx="45" cy="42" r="7.5" fill="url(#clayAcc_amber)"/><path d="M41.5 40.5 L45 44 L48.5 40.5" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '8B': {
    bg: 'blue', acc: 'emerald',
    motif: `<path d="M11 32 C17 20, 47 20, 53 32 C47 44, 17 44, 11 32 Z" fill="url(#clayWhite)"/><circle cx="32" cy="32" r="8.5" fill="#2563eb"/><circle cx="32" cy="32" r="4" fill="#0f172a"/><circle cx="29.5" cy="29.5" r="2.2" fill="#fff"/>${M.checkBadge('emerald', 46, 44, 8)}`,
  },
  '9B': {
    bg: 'violet', acc: 'amber',
    motif: `<path d="M18 27 V24 A6 6 0 0 1 24 18 H42" fill="none" stroke="url(#clayWhite)" stroke-width="5.5" stroke-linecap="round"/><polygon points="40,12 49,18 40,24" fill="url(#clayWhite)"/><path d="M46 37 V40 A6 6 0 0 1 40 46 H22" fill="none" stroke="url(#clayAcc_amber)" stroke-width="5.5" stroke-linecap="round"/><polygon points="24,40 15,46 24,52" fill="url(#clayAcc_amber)"/>`,
  },
  '10B': {
    bg: 'blue', acc: 'emerald',
    motif: `<rect x="20" y="13" width="30" height="30" rx="8" fill="#93c5fd" opacity="0.75"/><rect x="14" y="20" width="30" height="30" rx="8" fill="url(#clayAcc_emerald)"/><path d="M21 35 L27.5 41.5 L38 29" fill="none" stroke="#fff" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '11B': {
    bg: 'slate', acc: 'amber',
    motif: `<rect x="13" y="14" width="20" height="11" rx="4" fill="url(#clayWhite)"/><path d="M21 25 V39 H30" fill="none" stroke="#93c5fd" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="28" y="33" width="22" height="12" rx="4" fill="#60a5fa"/><rect x="39" y="15" width="12" height="10" rx="3" fill="url(#clayAcc_amber)"/><path d="M42 15 V12.5 A3 3 0 0 1 48 12.5 V15" fill="none" stroke="#fde68a" stroke-width="2.4"/>`,
  },
  '11B_unlocked': {
    bg: 'emerald', acc: 'amber',
    motif: `<rect x="13" y="14" width="20" height="11" rx="4" fill="url(#clayWhite)"/><path d="M21 25 V39 H30" fill="none" stroke="#a7f3d0" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><rect x="28" y="33" width="22" height="12" rx="4" fill="#6ee7b7"/>${M.checkBadge('amber', 45, 20, 7.5)}`,
  },
  '12B': {
    bg: 'teal', acc: 'amber',
    motif: `<path d="M21 19 V43 H33 M21 31 H33" fill="none" stroke="#ffffff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="21" cy="18" r="6" fill="url(#clayAcc_amber)"/><rect x="32" y="26" width="17" height="9" rx="4.5" fill="url(#clayWhite)"/><rect x="32" y="39" width="17" height="9" rx="4.5" fill="#6ee7b7"/>`,
  },
  '13B': {
    bg: 'blue', acc: 'amber',
    motif: `<path d="M24 24 L14 14 M13 22 V13 H22" fill="none" stroke="url(#clayWhite)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 24 L50 14 M42 13 H51 V22" fill="none" stroke="url(#clayAcc_amber)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M24 40 L14 50 M13 42 V51 H22" fill="none" stroke="url(#clayAcc_amber)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 40 L50 50 M42 51 H51 V42" fill="none" stroke="url(#clayWhite)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="27" y="27" width="10" height="10" rx="3" fill="url(#clayWhite)"/>`,
  },
  '13B_collapse': {
    bg: 'indigo', acc: 'amber',
    motif: `<path d="M13 13 L23 23 M15 24 H24 V15" fill="none" stroke="url(#clayWhite)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M51 13 L41 23 M49 24 H40 V15" fill="none" stroke="url(#clayAcc_amber)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M13 51 L23 41 M15 40 H24 V49" fill="none" stroke="url(#clayAcc_amber)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M51 51 L41 41 M49 40 H40 V49" fill="none" stroke="url(#clayWhite)" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/><rect x="27.5" y="27.5" width="9" height="9" rx="2.8" fill="url(#clayWhite)"/>`,
  },
  '14B': {
    bg: 'indigo', acc: 'amber',
    motif: `<rect x="13" y="18" width="19" height="28" rx="4.5" fill="url(#clayWhite)"/><line x1="17" y1="26" x2="28" y2="26" stroke="#4f46e5" stroke-width="3.2" stroke-linecap="round"/><line x1="17" y1="33" x2="25" y2="33" stroke="#818cf8" stroke-width="3.2" stroke-linecap="round"/><line x1="36" y1="14" x2="50" y2="14" stroke="url(#clayWhite)" stroke-width="3.6" stroke-linecap="round"/><line x1="36" y1="50" x2="50" y2="50" stroke="url(#clayWhite)" stroke-width="3.6" stroke-linecap="round"/><line x1="43" y1="20" x2="43" y2="44" stroke="url(#clayAcc_amber)" stroke-width="4.2" stroke-linecap="round"/><polygon points="37.5,23 43,15.5 48.5,23" fill="url(#clayAcc_amber)"/><polygon points="37.5,41 43,48.5 48.5,41" fill="url(#clayAcc_amber)"/>`,
  },
  '15B': {
    bg: 'violet', acc: 'amber',
    motif: `<text x="24" y="43" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="31" fill="url(#clayWhite)">A</text><text x="43" y="43" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="22" fill="url(#clayAcc_amber)">a</text>`,
  },
  '16B': {
    bg: 'slate', acc: 'amber',
    motif: `<line x1="14" y1="20" x2="50" y2="20" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/><circle cx="24" cy="20" r="6" fill="#38bdf8" stroke="#fff" stroke-width="1.5"/><line x1="14" y1="32" x2="50" y2="32" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/><circle cx="40" cy="32" r="6" fill="#34d399" stroke="#fff" stroke-width="1.5"/><line x1="14" y1="44" x2="50" y2="44" stroke="#94a3b8" stroke-width="4" stroke-linecap="round"/><circle cx="29" cy="44" r="6" fill="url(#clayAcc_amber)" stroke="#fff" stroke-width="1.5"/>`,
  },
  '17B': {
    bg: 'blue', acc: 'amber',
    motif: `<path d="M13 16 H51 L36 33 V47 L28 43 V33 Z" fill="url(#clayWhite)" stroke="#bfdbfe" stroke-width="1"/><ellipse cx="32" cy="16" rx="19" ry="4" fill="#93c5fd"/><circle cx="45" cy="43" r="8" fill="url(#clayAcc_amber)" stroke="#fff" stroke-width="1.6"/>`,
  },
  '18B': {
    bg: 'indigo', acc: 'amber',
    motif: `<rect x="13" y="16" width="22" height="6.5" rx="3.2" fill="url(#clayWhite)"/><rect x="13" y="28.5" width="16" height="6.5" rx="3.2" fill="#c7d2fe"/><rect x="13" y="41" width="10" height="6.5" rx="3.2" fill="#93c5fd"/><line x1="43" y1="15" x2="43" y2="43" stroke="url(#clayAcc_amber)" stroke-width="5" stroke-linecap="round"/><polygon points="35.5,39 43,50 50.5,39" fill="url(#clayAcc_amber)"/>`,
  },
  '19B': {
    bg: 'blue', acc: 'amber',
    motif: `<rect x="14" y="14" width="15.5" height="15.5" rx="4.8" fill="url(#clayWhite)"/><rect x="34.5" y="14" width="15.5" height="15.5" rx="4.8" fill="url(#clayAcc_amber)"/><rect x="14" y="34.5" width="15.5" height="15.5" rx="4.8" fill="#bfdbfe"/><rect x="34.5" y="34.5" width="15.5" height="15.5" rx="4.8" fill="url(#clayWhite)"/>`,
  },
  '20B': {
    bg: 'blue', acc: 'amber',
    motif: `${M.docSheet(15, 12, 30, 40)}<line x1="21" y1="23" x2="39" y2="23" stroke="#3b82f6" stroke-width="3" stroke-linecap="round"/><line x1="21" y1="31" x2="39" y2="31" stroke="#3b82f6" stroke-width="3" stroke-linecap="round"/><line x1="21" y1="39" x2="33" y2="39" stroke="#94a3b8" stroke-width="3" stroke-linecap="round"/><g transform="rotate(-30 45 36)"><rect x="41" y="22" width="7" height="24" rx="2.5" fill="url(#clayAcc_amber)"/></g>`,
  },
  '21B': {
    bg: 'cyan', acc: 'amber',
    motif: `${M.calBase('#0284c7')}<circle cx="32" cy="36" r="8" fill="url(#clayAcc_amber)"/><path d="M32 24 V26 M32 46 V48 M20 36 H22 M42 36 H44" stroke="#f59e0b" stroke-width="2.5" stroke-linecap="round"/>`,
  },
  '22B': {
    bg: 'indigo', acc: 'amber',
    motif: `${M.calBase('#4f46e5')}${Array.from({ length: 5 }, (_, i) => `<rect x="${17 + i * 6.2}" y="28" width="4.2" height="18" rx="2" fill="${i === 2 ? '#f59e0b' : '#93c5fd'}"/>`).join('')}`,
  },
  '23B': {
    bg: 'blue', acc: 'rose',
    motif: `${M.calBase('#e11d48')}${[0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => `<rect x="${19 + c * 9.5}" y="${28 + r * 6.5}" width="6.5" height="4.5" rx="1.3" fill="${r === 1 && c === 1 ? '#e11d48' : '#64748b'}"/>`)).join('')}`,
  },
  '24B': {
    bg: 'emerald', acc: 'amber',
    motif: `<rect x="13" y="14" width="38" height="36" rx="7" fill="url(#clayWhite)"/>${[0, 1, 2].flatMap((r) => [0, 1, 2, 3].map((c) => `<rect x="${17 + c * 8}" y="${19 + r * 9.5}" width="6" height="6.5" rx="1.6" fill="${(r + c) % 2 === 0 ? '#059669' : '#f59e0b'}"/>`)).join('')}`,
  },
  '25B': {
    bg: 'emerald', acc: 'amber',
    motif: `<circle cx="32" cy="32" r="18" fill="url(#clayWhite)"/><path d="M32 21 V43 M21 32 H43" stroke="#059669" stroke-width="6" stroke-linecap="round"/>`,
  },
  '26B': {
    bg: 'rose', acc: 'amber',
    motif: `<rect x="25" y="13" width="14" height="22" rx="7" fill="url(#clayWhite)"/><path d="M19 28 A13 13 0 0 0 45 28" fill="none" stroke="url(#clayAcc_amber)" stroke-width="4" stroke-linecap="round"/><line x1="32" y1="41" x2="32" y2="49" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/><line x1="24" y1="49" x2="40" y2="49" stroke="#ffffff" stroke-width="4" stroke-linecap="round"/>`,
  },
  '27B': {
    bg: 'amber', acc: 'orange',
    motif: `<rect x="18" y="12" width="28" height="5" rx="2.5" fill="url(#clayWhite)"/><rect x="18" y="47" width="28" height="5" rx="2.5" fill="url(#clayWhite)"/><path d="M21 17 L32 31 L43 17 Z" fill="#fde68a"/><path d="M21 47 L32 33 L43 47 Z" fill="url(#clayAcc_orange)"/>`,
  },
  '28B': {
    bg: 'cyan', acc: 'emerald',
    motif: `<ellipse cx="30" cy="20" rx="15" ry="5.5" fill="#bae6fd"/><path d="M15 20 V40 C15 44 22 46.5 30 46.5 C38 46.5 45 44 45 40 V20" fill="url(#clayWhite)"/><ellipse cx="30" cy="20" rx="15" ry="5.5" fill="#ffffff"/>${M.checkBadge('emerald', 46, 43, 8.5)}`,
  },
  '29B': {
    bg: 'slate', acc: 'cyan',
    motif: `<rect x="20" y="12" width="24" height="12" rx="2.5" fill="#e2e8f0"/><rect x="13" y="22" width="38" height="18" rx="6" fill="url(#clayWhite)"/><rect x="20" y="34" width="24" height="16" rx="2.5" fill="#ffffff" stroke="#94a3b8" stroke-width="1.2"/><circle cx="43" cy="28" r="2.6" fill="#06b6d4"/>`,
  },
  '30B': {
    bg: 'blue', acc: 'amber',
    motif: `<circle cx="32" cy="32" r="18" fill="url(#clayWhite)"/><path d="M36 22 L25 32 L36 42" fill="none" stroke="#1d4ed8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '31B': {
    bg: 'blue', acc: 'amber',
    motif: `<circle cx="32" cy="32" r="18" fill="url(#clayWhite)"/><path d="M28 22 L39 32 L28 42" fill="none" stroke="#1d4ed8" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '32B': {
    bg: 'indigo', acc: 'amber',
    motif: `<line x1="39" y1="39" x2="50" y2="50" stroke="url(#clayAcc_amber)" stroke-width="6.5" stroke-linecap="round"/><circle cx="28" cy="28" r="14" fill="url(#clayWhite)"/><line x1="22" y1="28" x2="34" y2="28" stroke="#312e81" stroke-width="4.5" stroke-linecap="round"/>`,
  },
  '33B': {
    bg: 'indigo', acc: 'emerald',
    motif: `<line x1="39" y1="39" x2="50" y2="50" stroke="#fde68a" stroke-width="6.5" stroke-linecap="round"/><circle cx="28" cy="28" r="14" fill="url(#clayWhite)"/><path d="M28 22 V34 M22 28 H34" stroke="#059669" stroke-width="4.5" stroke-linecap="round"/>`,
  },
  '34B': {
    bg: 'teal', acc: 'amber',
    motif: `<circle cx="32" cy="32" r="17" fill="url(#clayWhite)"/><g class="clay-chevron-glyph"><polygon points="23,27 41,27 32,40" fill="#0d9488"/></g>`,
  },
  '35B': {
    bg: 'blue', acc: 'cyan',
    motif: `<path d="M32 47 V21" stroke="url(#clayWhite)" stroke-width="7" stroke-linecap="round"/><polygon points="19,26 32,12 45,26" fill="url(#clayWhite)"/>`,
  },
  '36B': {
    bg: 'blue', acc: 'cyan',
    motif: `<path d="M32 17 V43" stroke="url(#clayWhite)" stroke-width="7" stroke-linecap="round"/><polygon points="19,38 32,52 45,38" fill="url(#clayWhite)"/>`,
  },
  '37B': {
    bg: 'emerald', acc: 'amber',
    motif: `<rect x="14" y="14" width="36" height="36" rx="12" fill="url(#clayWhite)"/><path d="M32 21 V43 M21 32 H43" stroke="#059669" stroke-width="5.8" stroke-linecap="round"/>${M.plusBadge('amber', 46, 18, 7.5)}`,
  },
  '38B': {
    bg: 'violet', acc: 'amber',
    motif: `<rect x="12" y="16" width="18" height="26" rx="4" fill="url(#clayWhite)"/><rect x="34" y="22" width="18" height="26" rx="4" fill="#c4b5fd"/><path d="M24 27 H41 M36 22 L42 27 L36 32" fill="none" stroke="url(#clayAcc_amber)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '39B': {
    bg: 'slate', acc: 'cyan',
    motif: `<rect x="15" y="15" width="34" height="34" rx="9" fill="url(#clayWhite)"/><line x1="22" y1="24" x2="42" y2="24" stroke="#334155" stroke-width="3.5" stroke-linecap="round"/><line x1="22" y1="32" x2="36" y2="32" stroke="#64748b" stroke-width="3.5" stroke-linecap="round"/>${M.plusBadge('cyan', 43, 41, 8.5)}`,
  },
  '39B_collapse': {
    bg: 'indigo', acc: 'amber',
    motif: `<rect x="15" y="15" width="34" height="34" rx="9" fill="url(#clayWhite)"/><line x1="22" y1="24" x2="42" y2="24" stroke="#334155" stroke-width="3.5" stroke-linecap="round"/><line x1="22" y1="32" x2="36" y2="32" stroke="#64748b" stroke-width="3.5" stroke-linecap="round"/>${M.minusBadge('amber', 43, 41, 8.5)}`,
  },
  '40B': {
    bg: 'emerald', acc: 'cyan',
    motif: `<circle cx="32" cy="32" r="18" fill="url(#clayWhite)"/><path d="M23 32.5 L29.5 39 L42 25.5" fill="none" stroke="#059669" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '41B': {
    bg: 'amber', acc: 'blue',
    motif: `<path d="M21 25 A14 14 0 1 1 19 37" fill="none" stroke="url(#clayWhite)" stroke-width="5.8" stroke-linecap="round"/><polygon points="13,27 20,16 28,26" fill="url(#clayWhite)"/>`,
  },
  '42B': {
    bg: 'blue', acc: 'amber',
    motif: `${M.calBase('#2563eb')}<path d="M22 36 H40 M35 31 L41 36 L35 41" fill="none" stroke="#d97706" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  '43B': {
    bg: 'rose', acc: 'amber',
    motif: `<rect x="16" y="17" width="32" height="5" rx="2.5" fill="url(#clayWhite)"/><rect x="26" y="13" width="12" height="4.5" rx="2" fill="url(#clayWhite)"/><path d="M20 23 H44 L41.5 49 A4 4 0 0 1 37.5 52 H26.5 A4 4 0 0 1 22.5 49 Z" fill="url(#clayWhite)"/><line x1="28" y1="29" x2="28" y2="45" stroke="#e11d48" stroke-width="3.2" stroke-linecap="round"/><line x1="36" y1="29" x2="36" y2="45" stroke="#e11d48" stroke-width="3.2" stroke-linecap="round"/>`,
  },
  '44B': {
    bg: 'slate', acc: 'rose',
    motif: `<circle cx="32" cy="32" r="17" fill="url(#clayWhite)"/><path d="M25 25 L39 39 M39 25 L25 39" stroke="#e11d48" stroke-width="5" stroke-linecap="round"/>`,
  },
  '45B': {
    bg: 'indigo', acc: 'amber',
    motif: `<polygon points="32,12 37.5,24 50.5,25.5 40.8,34.5 43.4,47.5 32,41 20.6,47.5 23.2,34.5 13.5,25.5 26.5,24" fill="url(#clayAcc_amber)" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/>`,
  },
  '46B': {
    bg: 'blue', acc: 'rose',
    motif: `<rect x="16" y="28" width="32" height="21" rx="5" fill="url(#clayWhite)"/><circle cx="32" cy="19" r="8" fill="url(#clayAcc_rose)"/><line x1="32" y1="27" x2="32" y2="36" stroke="#64748b" stroke-width="3.8" stroke-linecap="round"/>`,
  },
  '47B': {
    bg: 'rose', acc: 'amber',
    motif: `${M.docSheet(16, 11, 32, 42)}<rect x="13" y="31" width="38" height="13" rx="4" fill="#e11d48"/><text x="32" y="40.5" text-anchor="middle" font-family="system-ui,sans-serif" font-weight="900" font-size="11" fill="#ffffff">PDF</text>`,
  },
  '48B': {
    bg: 'emerald', acc: 'amber',
    motif: `<rect x="14" y="14" width="36" height="36" rx="7" fill="url(#clayWhite)"/><rect x="19" y="31" width="6" height="13" rx="2" fill="#10b981"/><rect x="29" y="22" width="6" height="22" rx="2" fill="#059669"/><rect x="39" y="26" width="6" height="18" rx="2" fill="url(#clayAcc_amber)"/>`,
  },
  '49B': {
    bg: 'blue', acc: 'amber',
    motif: `<path d="M14 34 H24 L27 40 H37 L40 34 H50 V47 A4 4 0 0 1 46 51 H18 A4 4 0 0 1 14 47 Z" fill="url(#clayWhite)"/><path d="M32 13 V33" stroke="url(#clayAcc_amber)" stroke-width="5.5" stroke-linecap="round"/><polygon points="23,27 32,37 41,27" fill="url(#clayAcc_amber)"/>`,
  },
  '50B': {
    bg: 'emerald', acc: 'amber',
    motif: `<path d="M14 34 H24 L27 40 H37 L40 34 H50 V47 A4 4 0 0 1 46 51 H18 A4 4 0 0 1 14 47 Z" fill="url(#clayWhite)"/><path d="M32 35 V16" stroke="url(#clayAcc_amber)" stroke-width="5.5" stroke-linecap="round"/><polygon points="23,22 32,12 41,22" fill="url(#clayAcc_amber)"/>`,
  },
  '51B': {
    bg: 'emerald', acc: 'cyan',
    motif: `${M.docSheet(16, 11, 32, 42)}<rect x="20" y="22" width="24" height="22" rx="3" fill="#10b981"/><line x1="20" y1="29.5" x2="44" y2="29.5" stroke="#fff" stroke-width="2"/><line x1="20" y1="36.5" x2="44" y2="36.5" stroke="#fff" stroke-width="2"/><line x1="31" y1="22" x2="31" y2="44" stroke="#fff" stroke-width="2"/>`,
  },
  '52B': {
    bg: 'indigo', acc: 'amber',
    motif: `<rect x="13" y="16" width="11" height="33" rx="3" fill="#f43f5e"/><rect x="26" y="14" width="11" height="35" rx="3" fill="#10b981"/><g transform="rotate(-10 44 32)"><rect x="38" y="15" width="11" height="34" rx="3" fill="url(#clayAcc_amber)"/></g>`,
  },
  '53B': {
    bg: 'amber', acc: 'blue',
    motif: `<polygon points="32,12 50,21 32,30 14,21" fill="#fde68a"/><polygon points="14,21 32,30 32,51 14,42" fill="url(#clayAcc_blue)"/><polygon points="50,21 32,30 32,51 50,42" fill="#b45309"/><line x1="23" y1="16.5" x2="41" y2="25.5" stroke="#fff" stroke-width="3"/>`,
  },
  '54B': {
    bg: 'teal', acc: 'amber',
    motif: `<rect x="16" y="14" width="10" height="7" rx="2" fill="#f43f5e"/><rect x="27" y="14" width="10" height="7" rx="2" fill="#10b981"/><rect x="38" y="14" width="10" height="7" rx="2" fill="#3b82f6"/>${M.folderBody('amber')}`,
  },
  '55B': {
    bg: 'blue', acc: 'amber',
    motif: `${M.folderBody('amber')}`,
  },
  '56B': {
    bg: 'slate', acc: 'emerald',
    motif: `<rect x="15" y="13" width="34" height="17" rx="5" fill="url(#clayWhite)"/><circle cx="23" cy="21.5" r="2.8" fill="#10b981"/><line x1="30" y1="21.5" x2="42" y2="21.5" stroke="#475569" stroke-width="3" stroke-linecap="round"/><rect x="15" y="33" width="34" height="17" rx="5" fill="url(#clayWhite)"/><circle cx="23" cy="41.5" r="2.8" fill="#10b981"/><line x1="30" y1="41.5" x2="42" y2="41.5" stroke="#475569" stroke-width="3" stroke-linecap="round"/>`,
  },
  '57B': {
    bg: 'slate', acc: 'amber',
    motif: `${M.gearBody('url(#clayWhite)')}`,
  },
  '58B': {
    bg: 'violet', acc: 'amber',
    motif: `<path d="M32 13 C19 13 12 22 12 33 C12 44 21 51 31 51 C36 51 38 48 38 44 C38 41 36 39 39 37 C42 35 51 36 51 27 C51 18 43 13 32 13 Z" fill="url(#clayWhite)"/><circle cx="22" cy="26" r="4" fill="#ef4444"/><circle cx="30" cy="21" r="4" fill="#f59e0b"/><circle cx="39" cy="24" r="4" fill="#10b981"/><circle cx="22" cy="36" r="4" fill="#3b82f6"/>`,
  },
  '59B': {
    bg: 'blue', acc: 'amber',
    motif: `<circle cx="40" cy="23" r="6.5" fill="url(#clayAcc_amber)"/><path d="M31 45 C31 37 49 37 49 45 Z" fill="url(#clayAcc_amber)"/><circle cx="26" cy="24" r="7.5" fill="url(#clayWhite)"/><path d="M14 48 C14 38 38 38 38 48 Z" fill="url(#clayWhite)"/>`,
  },
  '60B': {
    bg: 'indigo', acc: 'emerald',
    motif: `<rect x="13" y="14" width="38" height="28" rx="6" fill="url(#clayWhite)"/><path d="M32 19 V33" stroke="#059669" stroke-width="5" stroke-linecap="round"/><polygon points="24,29 32,38 40,29" fill="#059669"/><rect x="23" y="45" width="18" height="5" rx="2.5" fill="url(#clayAcc_emerald)"/>`,
  },
  '61B': {
    bg: 'cyan', acc: 'amber',
    motif: `<circle cx="32" cy="32" r="16" fill="url(#clayWhite)"/><polyline points="32,22 32,32 39,36" fill="none" stroke="#0891b2" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>${M.checkBadge('amber', 45, 44, 8)}`,
  },
  '62B': {
    bg: 'blue', acc: 'amber',
    motif: `<rect x="16" y="12" width="32" height="40" rx="5" fill="url(#clayWhite)"/><rect x="16" y="12" width="8" height="40" rx="3" fill="#1d4ed8"/><polygon points="35,12 43,12 43,27 39,23 35,27" fill="url(#clayAcc_amber)"/>`,
  },
  '63B': {
    bg: 'indigo', acc: 'amber',
    motif: `<polygon points="15,49 15,13 51,49" fill="url(#clayAcc_amber)" stroke="#fff" stroke-width="1.5" stroke-linejoin="round"/><polygon points="22,42 22,27 37,42" fill="#312e81"/>`,
  },
  '64B': {
    bg: 'blue', acc: 'amber',
    motif: `<path d="M14 23 A5 5 0 0 1 19 18 H24 L27 14 H37 L40 18 H45 A5 5 0 0 1 50 23 V44 A5 5 0 0 1 45 49 H19 A5 5 0 0 1 14 44 Z" fill="url(#clayWhite)"/><circle cx="32" cy="34" r="10" fill="#1d4ed8"/><circle cx="32" cy="34" r="5" fill="#38bdf8"/><circle cx="43" cy="24" r="2.5" fill="url(#clayAcc_amber)"/>`,
  },
  '65B': {
    bg: 'emerald', acc: 'amber',
    motif: `<rect x="13" y="14" width="38" height="36" rx="7" fill="url(#clayWhite)"/><circle cx="24" cy="25" r="4.5" fill="url(#clayAcc_amber)"/><polygon points="16,46 28,31 37,41 42,35 48,46" fill="#059669"/>`,
  },
  '66B': {
    bg: 'indigo', acc: 'amber',
    motif: `<rect x="20" y="10" width="24" height="44" rx="6" fill="url(#clayWhite)"/><rect x="23" y="15" width="18" height="31" rx="3" fill="#1e3a8a"/><circle cx="32" cy="30" r="5.5" fill="url(#clayAcc_amber)"/><circle cx="32" cy="50" r="2" fill="#64748b"/>`,
  },
  '67B': {
    bg: 'rose', acc: 'amber',
    motif: `<rect x="12" y="21" width="27" height="22" rx="6" fill="url(#clayWhite)"/><polygon points="39,27 51,20 51,44 39,37" fill="url(#clayAcc_amber)"/><circle cx="21" cy="28" r="3.2" fill="#e11d48"/>`,
  },
  '68B': {
    bg: 'cyan', acc: 'amber',
    motif: `<rect x="16" y="20" width="32" height="24" rx="6" fill="url(#clayWhite)"/><path d="M25 32 A7 7 0 0 1 38 28" fill="none" stroke="#0891b2" stroke-width="3.5" stroke-linecap="round"/><path d="M39 32 A7 7 0 0 1 26 36" fill="none" stroke="#d97706" stroke-width="3.5" stroke-linecap="round"/>`,
  },
  '69B': {
    bg: 'amber', acc: 'blue',
    motif: `<g transform="rotate(-35 32 32)"><circle cx="22" cy="32" r="9.5" fill="url(#clayAcc_blue)"/><circle cx="22" cy="32" r="3.8" fill="#451a03"/><rect x="30" y="29" width="21" height="6" rx="2.5" fill="url(#clayAcc_blue)"/><rect x="40" y="35" width="4" height="5" rx="1" fill="url(#clayAcc_blue)"/><rect x="46" y="35" width="4" height="6.5" rx="1" fill="url(#clayAcc_blue)"/></g>`,
  },
  '70B': {
    bg: 'emerald', acc: 'amber',
    motif: `<line x1="26" y1="14" x2="26" y2="24" stroke="#fde68a" stroke-width="4.5" stroke-linecap="round"/><line x1="38" y1="14" x2="38" y2="24" stroke="#fde68a" stroke-width="4.5" stroke-linecap="round"/><path d="M20 23 H44 V33 A12 12 0 0 1 20 33 Z" fill="url(#clayWhite)"/><line x1="32" y1="45" x2="32" y2="52" stroke="url(#clayWhite)" stroke-width="5" stroke-linecap="round"/>`,
  },
  '71B': {
    bg: 'emerald', acc: 'amber',
    motif: `<path d="M24 27 V19 A8.5 8.5 0 0 1 41 18" fill="none" stroke="#ffffff" stroke-width="5" stroke-linecap="round"/><rect x="17" y="27" width="30" height="23" rx="6.5" fill="url(#clayAcc_amber)"/>${M.checkBadge('amber', 32, 38.5, 6.5)}`,
  },
  '72B': {
    bg: 'blue', acc: 'emerald',
    motif: `<rect x="22" y="12" width="25" height="31" rx="4.5" fill="#93c5fd"/><rect x="15" y="19" width="25" height="31" rx="4.5" fill="url(#clayWhite)"/><line x1="20" y1="28" x2="35" y2="28" stroke="#3b82f6" stroke-width="3" stroke-linecap="round"/><line x1="20" y1="35" x2="32" y2="35" stroke="#64748b" stroke-width="3" stroke-linecap="round"/>${M.checkBadge('emerald', 42, 44, 8)}`,
  },
};

export function buildClayTileBody(code: ClayIconCode, wide2x = false): string {
  const spec = CLAY_ICON_SPECS[code] || CLAY_ICON_SPECS['1B'];
  if (wide2x) {
    return (
      `<rect x="5" y="6.5" width="109.5" height="53.2" rx="18" fill="#020617" fill-opacity="0.38"/>` +
      `<rect x="5" y="5" width="109.5" height="53.5" rx="18" fill="url(#clayBg_${spec.bg})"/>` +
      `<path d="M22 9.5 C46 6.8, 78 7.2, 100 11.5" fill="none" stroke="#ffffff" stroke-opacity="0.48" stroke-width="2.6" stroke-linecap="round"/>` +
      `<rect x="6" y="6" width="107.5" height="51.5" rx="17" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.4"/>` +
      `<g transform="translate(28 0)">${spec.motif}</g>`
    );
  }
  return (
    `<rect x="5" y="6.5" width="54" height="53.2" rx="18" fill="#020617" fill-opacity="0.38"/>` +
    `<rect x="5" y="5" width="54" height="53.5" rx="18" fill="url(#clayBg_${spec.bg})"/>` +
    `<path d="M16 9.5 C26 6.8, 40 7.2, 48 11.5" fill="none" stroke="#ffffff" stroke-opacity="0.48" stroke-width="2.6" stroke-linecap="round"/>` +
    `<rect x="6" y="6" width="52" height="51.5" rx="17" fill="none" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.4"/>` +
    `<g>${spec.motif}</g>`
  );
}

export interface ClayIconRenderOptions {
  className?: string;
  size?: number;
  viewBox24?: boolean;
  wide2x?: boolean;
}

export function clayIconSvg(code: ClayIconCode, opts: ClayIconRenderOptions = {}): string {
  const body = buildClayTileBody(code, Boolean(opts.wide2x));
  const clsAttr = opts.className ? ` class="${opts.className}"` : '';
  if (opts.viewBox24) {
    return `<svg viewBox="0 0 24 24"${clsAttr} data-clay-icon="${code}" aria-hidden="true" focusable="false"><g transform="translate(-1.946 -1.946) scale(0.43243)">${body}</g></svg>`;
  }
  if (opts.wide2x) {
    return `<svg${clsAttr} viewBox="4.5 4.5 111 55.5" data-clay-icon="${code}" aria-hidden="true" focusable="false">${body}</svg>`;
  }
  return `<svg${clsAttr} viewBox="4.5 4.5 55.5 55.5" data-clay-icon="${code}" aria-hidden="true" focusable="false">${body}</svg>`;
}

export const VIEW_CLAY_ICON_BY_ID: Record<string, ClayIconCode> = {
  list_succinct: '20B',
  list_etendu: '20B',
  cal_daily: '21B',
  cal_weekly: '22B',
  cal_monthly: '23B',
  cal_annual: '24B',
};

export const MENU_FAV_CLAY_ICON_BY_ID: Record<string, ClayIconCode> = {
  'menu-new-element': '37B',
  'menu-custom-sort': '18B',
  'menu-filter': '17B',
  'menu-dnd-nesting': '11B',
  'menu-print': '29B',
  'menu-export-pdf': '47B',
  'menu-bulk-print': '29B',
  'menu-export-xlsx': '48B',
  'menu-import-xlsx': '49B',
  'menu-agendas': '52B',
  'menu-export-zip': '53B',
  'menu-import-zip': '49B',
  'menu-export-global-zip': '54B',
  'menu-import-global-zip': '49B',
  'menu-local-sync': '55B',
  'menu-cloud-sync': '56B',
  'menu-themes': '58B',
  'menu-display-sizes': '16B',
  'menu-annuaire': '59B',
  'menu-parametres': '57B',
  'menu-check-revision': '61B',
  'menu-purge-trash': '43B',
  'menu-doc-mode': '62B',
  'menu-doc-cdc': '63B',
  'menu-doc-shots': '64B',
};

export function ensureClaySharedDefsMounted(doc: Document | undefined = typeof document !== 'undefined' ? document : undefined): void {
  if (!doc || !doc.body) return;
  if (doc.getElementById('clay-3d-shared-defs')) return;
  const tpl = doc.createElement('div');
  tpl.innerHTML = CLAY_SHARED_DEFS_SVG;
  const svgNode = tpl.firstElementChild;
  if (svgNode) {
    doc.body.insertBefore(svgNode, doc.body.firstChild);
  }
}

export function buildMainMenuToggleAllMarkup(allOpen: boolean): string {
  const icon = clayIconSvg(allOpen ? '13B_collapse' : '13B');
  return allOpen
    ? `${icon}<span class="mm-toggle-full"> Tout replier</span><span class="mm-toggle-compact"> Replier</span>`
    : `${icon}<span class="mm-toggle-full"> Tout déplier</span><span class="mm-toggle-compact"> Déplier</span>`;
}
