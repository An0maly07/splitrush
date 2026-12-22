import type { ItemId } from '../sim/items';
import type { CharacterId } from '../render/racers';

const I = '#2B2D6E';
const svg = (body: string, box = '0 0 64 64') => `<svg viewBox="${box}" aria-hidden="true" fill="none" stroke="${I}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export const ITEM_ICONS: Record<ItemId, string> = {
  spring: svg('<path d="M18 50h28M20 42l24-5M20 34l24-5M20 26l24-5" stroke="#2B2D6E" stroke-width="10"/><path d="M20 42l24-5M20 34l24-5M20 26l24-5" stroke="#FFD93D" stroke-width="5"/><rect x="14" y="48" width="36" height="9" rx="4" fill="#2EC4B6"/><rect x="14" y="9" width="36" height="10" rx="5" fill="#FF6B6B"/>'),
  jelly: svg('<ellipse cx="32" cy="46" rx="27" ry="11" fill="#FF6B6B"/><path d="M12 44c-2-9 5-11 7-19 2-9 9-13 15-9 6 3 5 9 10 13 7 5 10 9 7 15-9 7-31 7-39 0Z" fill="#F49AC1"/><path d="M26 24c1-3 4-4 6-3" stroke="#FFF8E7"/>'),
  kazoo: svg('<path d="M6 34 38 20l8 14-34 10Z" fill="#B39DDB"/><circle cx="27" cy="27" r="7" fill="#FFD93D"/><path d="M50 16c5 5 7 13 5 21M57 10c6 8 8 19 5 30" stroke="#FF6B6B"/>'),
  bubble: svg('<circle cx="32" cy="32" r="25" fill="#A9EBE3"/><path d="M17 28c2-6 6-9 11-10" stroke="#FFF8E7" stroke-width="6"/><circle cx="44" cy="44" r="4" fill="#B39DDB" stroke="none"/>'),
  swirl: svg('<path d="M8 13h48l-6 9H14ZM15 25h34l-5 9H20ZM22 37h20l-4 8H26Z" fill="#2EC4B6"/><path d="M28 49h9l-6 10Z" fill="#FF6B6B"/>'),
  copycat: svg('<path d="M14 26 12 8l12 8c5-2 11-2 16 0l12-8-2 18c5 14-4 28-18 28S9 40 14 26Z" fill="#FF9F45"/><path d="M8 27h48v7c0 6-6 7-11 7-6 0-9-6-13-6s-7 6-13 6c-5 0-11-1-11-7Z" fill="#2B2D6E"/><circle cx="21" cy="33" r="3.5" fill="#FFF8E7" stroke="none"/><circle cx="43" cy="33" r="3.5" fill="#FFF8E7" stroke="none"/><path d="M27 46c3 3 7 3 10 0"/>'),
};

const eye = (x: number, y: number, r: number) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#FFF8E7" stroke-width="3"/><circle cx="${x}" cy="${y + 1}" r="${r * 0.45}" fill="${I}" stroke="none"/>`;

export const FACES: Record<CharacterId, string> = {
  pip: svg(`<circle cx="15" cy="17" r="8" fill="#2EC4B6"/><circle cx="49" cy="17" r="8" fill="#2EC4B6"/><path d="M29 12l-3-9 8 6 4-6v9c14 2 22 13 21 25 0 14-11 22-27 22S5 51 5 37c-1-12 8-23 24-25Z" fill="#2EC4B6"/>${eye(23, 28, 8)}${eye(41, 28, 8)}<path d="M18 42h28c-2 9-8 12-14 12s-12-3-14-12Z" fill="${I}"/><path d="M21 43h22" stroke="#FFF8E7" stroke-width="5"/>`),
  grumbleboot: svg(`<circle cx="32" cy="40" r="18" fill="#FF6B6B"/><path d="M19 22 16 3h32l-3 19Z" fill="${I}"/><path d="M19 17h26" stroke="#FFD93D" stroke-width="5"/><path d="M10 24h44" stroke-width="7"/>${eye(24, 37, 6)}${eye(40, 37, 6)}<path d="M18 29l11 4M46 29l-11 4"/><path d="M25 45h14l-7 15Z" fill="#FF9F45"/>`),
  twigtuck: svg(`<path d="M7 26 8 12l9 7ZM34 26l-1-14-8 7Z" fill="#FF9F45"/><circle cx="20" cy="30" r="14" fill="#FF9F45"/><path d="M31 38l0-14 9 6ZM58 38l0-14-9 6Z" fill="#C77B4A"/><circle cx="45" cy="43" r="14" fill="#C77B4A"/>${eye(15, 28, 4.5)}${eye(25, 28, 4.5)}${eye(40, 41, 4.5)}${eye(50, 41, 4.5)}<path d="M17 37h6M42 50h6"/>`),
  nana: svg(`<path d="M27 44h10v18H27Z" fill="#F6CFA8"/><path d="M20 58h24" stroke="#8E77C4" stroke-width="8"/><circle cx="32" cy="8" r="6" fill="#FFF8E7"/><path d="M14 30C10 14 22 9 32 9s22 5 18 21Z" fill="#FFF8E7"/><circle cx="32" cy="32" r="16" fill="#F6CFA8"/><circle cx="24" cy="30" r="7" fill="#FFF8E7" stroke="#E24F58"/><circle cx="40" cy="30" r="7" fill="#FFF8E7" stroke="#E24F58"/><circle cx="24" cy="31" r="2.6" fill="${I}" stroke="none"/><circle cx="40" cy="31" r="2.6" fill="${I}" stroke="none"/><path d="M26 41c4 4 8 4 12 0"/>`),
};
