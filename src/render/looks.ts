type RGB = [number, number, number];

/** The colours and light of one map. Surfaces and props read these while the world is built. */
export interface Look {
  /** Sky at the horizon, halfway up and overhead, the light off the land, and what clouds are tinted by. */
  low: RGB; mid: RGB; high: RGB; under: RGB; cloud: RGB;
  /** Direction, colour and strength of the sun or moon. */
  sunWay: RGB; sun: string; sunPower: number;
  /** Strength of the light that comes from the sky. */
  fill: number;
  haze: string;
  /** Two shades of ground and a third for dry patches, two for rock, two for sandy tracks. */
  turf: [string, string, string]; rock: [string, string]; sand: [string, string];
  /** Tufts of grass, and trees: firs, blue firs, blossom, and three broadleaves. */
  tuft: string; fir: string; teal: string; blossom: string; leaves: [string, string, string];
  /** Lakes and the sea, each deep then shallow. */
  lake: [string, string]; sea: [string, string];
  /** Ground colour on the small map. */
  map: RGB;
}

const SUNNY: Look = {
  low: [0.62, 0.76, 0.88], mid: [0.22, 0.46, 0.8], high: [0.065, 0.2, 0.52], under: [0.2, 0.27, 0.16], cloud: [1, 1, 1],
  sunWay: [48, 56, -34], sun: '#FFF0D8', sunPower: 3.6, fill: 0.9, haze: '#B9D3E6',
  turf: ['#527A30', '#7F9E45', '#A3A058'], rock: ['#7D7368', '#A5917A'], sand: ['#A98658', '#D9C08E'],
  tuft: '#5F8A33', fir: '#668F45', teal: '#578A78', blossom: '#F2A9BE', leaves: ['#7FA83A', '#8DB03C', '#D9A92C'],
  lake: ['#0E4A5C', '#2E8C8F'], sea: ['#0A3A5A', '#1B7C92'], map: [104, 146, 66],
};

const LOOKS: Record<string, Partial<Look>> = {
  // A warm afternoon on a pudding: strawberry icing, biscuit rock and pink milk.
  puddingpeak: {
    low: [0.95, 0.78, 0.72], mid: [0.52, 0.6, 0.85], high: [0.2, 0.32, 0.66], under: [0.4, 0.24, 0.22], cloud: [1, 0.94, 0.9],
    sunWay: [56, 42, -30], sun: '#FFE2BC', haze: '#EBCFC6',
    turf: ['#D9808A', '#EDB0A8', '#F3DDBC'], rock: ['#8A5638', '#C08A5C'], sand: ['#C99A62', '#F0D9A8'],
    tuft: '#E58C98', fir: '#D8606E', teal: '#F0C8A0', blossom: '#FFD5DC', leaves: ['#E8747C', '#F0A070', '#F4D9A0'],
    lake: ['#B8566E', '#F0A5B0'], sea: ['#8E4A66', '#DB90A0'], map: [226, 146, 146],
  },
  // Moonlight, lilac meadows and teal trees.
  snorewood: {
    low: [0.25, 0.27, 0.48], mid: [0.1, 0.12, 0.32], high: [0.025, 0.03, 0.13], under: [0.08, 0.09, 0.16], cloud: [0.3, 0.32, 0.52],
    sunWay: [-40, 60, 30], sun: '#B9C6FF', sunPower: 2.5, fill: 1.9, haze: '#4B4E82',
    turf: ['#4F5A92', '#7B74B4', '#6FA6A6'], rock: ['#4C4A6E', '#76709A'], sand: ['#8F86B8', '#C4BCE0'],
    tuft: '#6A74B4', fir: '#3F9A94', teal: '#5C6FC0', blossom: '#C8A8F0', leaves: ['#56B0A4', '#8C7CD0', '#B39DDB'],
    lake: ['#14264E', '#2F7C90'], sea: ['#0C1434', '#27386C'], map: [104, 104, 166],
  },
  // Low orange sun over paved squares.
  upside_downtown: {
    low: [1, 0.62, 0.36], mid: [0.62, 0.38, 0.52], high: [0.15, 0.15, 0.4], under: [0.28, 0.17, 0.16], cloud: [1, 0.78, 0.66],
    sunWay: [60, 30, 26], sun: '#FFC184', sunPower: 3.8, haze: '#E9A880',
    turf: ['#A8683F', '#C98A52', '#8A6A78'], rock: ['#4A4468', '#7C6A84'], sand: ['#B08A68', '#E0BC8C'],
    tuft: '#B98A3C', fir: '#8A7434', teal: '#5C6078', blossom: '#FF9F6A', leaves: ['#D98A2C', '#E8A23A', '#C8562E'],
    lake: ['#2B2D6E', '#B06A72'], sea: ['#242554', '#A05C6A'], map: [198, 132, 84],
  },
  // Bright noon, pale sand and clear shallow water.
  fizzwater_bay: {
    low: [0.66, 0.88, 0.92], mid: [0.16, 0.58, 0.86], high: [0.03, 0.26, 0.62], under: [0.34, 0.34, 0.24],
    sunWay: [36, 66, -30], sun: '#FFF8E6', sunPower: 3.8, haze: '#BFE4EA',
    turf: ['#6FA04A', '#A9BE62', '#E2CF92'], rock: ['#A8957A', '#D8C6A0'], sand: ['#D8BC84', '#F2E0B4'],
    tuft: '#86B04A', fir: '#4FA05A', teal: '#3FA08E', blossom: '#FFB86A', leaves: ['#74B84A', '#9CC84A', '#F0C840'],
    lake: ['#0A7C96', '#4AD0C8'], sea: ['#086A92', '#36BCC4'], map: [146, 180, 94],
  },
  // Blustery highlands in copper and heather.
  kettledrum_heights: {
    low: [0.72, 0.74, 0.76], mid: [0.4, 0.5, 0.62], high: [0.15, 0.24, 0.4], under: [0.24, 0.18, 0.14], cloud: [0.84, 0.85, 0.9],
    sunWay: [-52, 40, -30], sun: '#FFE0B4', sunPower: 3.2, haze: '#BFC2C6',
    turf: ['#8A5A2C', '#B5803A', '#8E6A8C'], rock: ['#6A4A3C', '#A8684A'], sand: ['#A87C50', '#D8B48A'],
    tuft: '#B07A34', fir: '#6A7A44', teal: '#7C6A8E', blossom: '#C88AB0', leaves: ['#C8782C', '#D89A3A', '#A84A2C'],
    lake: ['#1C3A4C', '#4A7C88'], sea: ['#1A3448', '#466C7C'], map: [176, 122, 68],
  },
};

export const look: Look = { ...SUNNY };

/** Call before building anything that is drawn. */
export function useLook(map: string) {
  Object.assign(look, SUNNY, LOOKS[map]);
}

/** Colour of a map's ground, for its button in the menu. */
export const groundOf = (map: string) => LOOKS[map]?.turf?.[1] ?? SUNNY.turf[1];
