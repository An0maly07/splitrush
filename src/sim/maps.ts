import { SPRING_HOLLOW, type TrackDef } from './track';

// Five shorter maps next to Spring Hollow. A lap is about two and a half kilometres, so
// three laps take around two minutes at 150 horsepower.

/** Puddingpeak: a wobbly dessert mountain. Climb round the pudding, turn at the top, and slide down the far side. */
export const PUDDINGPEAK: TrackDef = {
  id: 'puddingpeak',
  name: 'Puddingpeak',
  laps: 3,
  halfWidth: 14,
  points: [
    [0, 5, 0], [0, 5, 150], [14, 8, 270], [85, 14, 355], [185, 21, 372], [268, 29, 305], [262, 37, 215], [180, 43, 165], [130, 48, 85], [195, 52, 15],
    [300, 51, 0], [385, 45, 55], [430, 38, 155], [510, 30, 205], [585, 24, 140], [575, 18, 35], [500, 13, -55], [380, 9, -115], [240, 7, -150],
    [100, 6, -170], [15, 5, -105],
  ],
  ramps: [{ s: 110, len: 13, h: 2.8 }, { s: 1680, len: 13, h: 3 }],
  ripples: [{ from: 1840, to: 1950, height: 1.1, wave: 19 }],
  bridges: [],
  hedges: [],
  boings: [{ s: 2040, l: -6 }, { s: 2064, l: 1 }, { s: 2088, l: 7 }],
  pads: [
    { s: 50, l: 6 }, { s: 320, l: -6 }, { s: 470, l: 6 }, { s: 740, l: -6 }, { s: 1010, l: 6 }, { s: 1190, l: -6 }, { s: 1340, l: 6 },
    { s: 1570, l: -6 }, { s: 1790, l: 6 }, { s: 2000, l: -6 }, { s: 2310, l: 6 },
  ],
  boxRows: [250, 570, 1060, 1620, 2150],
  crowds: [615, 1105, 1665, 2195],
  land: {
    coast: 200,
    peaks: [
      { x: 80, z: 240, r: 75, h: 30 }, { x: 390, z: 330, r: 150, h: 120 }, { x: 580, z: 340, r: 160, h: 110 }, { x: -180, z: 180, r: 150, h: 90 },
      { x: 730, z: -10, r: 150, h: 80 }, { x: 300, z: -340, r: 160, h: 90 },
    ],
    lakes: [{ x: -92, z: -40, rx: 44, rz: 60, level: 2 }, { x: 590, z: -135, rx: 46, rz: 40, level: 8 }],
    lanes: [[[190, 172], [172, 120], [178, 70], [197, 16]]],
    trails: [
      [[432, 150], [478, 120], [530, 90], [577, 45]],
      [[0, 60], [50, 40], [90, -60], [100, -168]],
    ],
    villages: [
      { x: 60, z: 110, n: 8, r: 40 }, { x: 490, z: 30, n: 9, r: 45 }, { x: -90, z: 320, n: 8, r: 45 }, { x: 180, z: -250, n: 8, r: 45 },
    ],
    mills: [[-65, 90], [350, -235], [670, 190], [300, 110]],
    beacon: [345, 205],
    kickers: [{ x: 174, z: 100, yaw: 3, len: 11, hw: 5, h: 3 }, { x: 505, z: 104, yaw: 2.2, len: 11, hw: 5, h: 3 }],
    boings: [[60, 170], [-60, 20], [480, -140], [330, -60]],
  },
  fun: {
    things: [
      { kind: 'cross', s: 1230, wide: 9, every: 6 },
      { kind: 'cross', s: 1500, wide: 9, every: 5 },
      { kind: 'cross', s: 1970, wide: 10, every: 5.5 },
      { kind: 'cross', s: 2230, wide: 9, every: 6.5 },
      { kind: 'roll', from: 960, to: 330, l: -8, speed: 15, count: 3 },
      { kind: 'roll', from: 930, to: 300, l: 7, speed: 19, count: 3 },
      { kind: 'hoop', s: 164, l: 0, up: 7 },
      { kind: 'hoop', s: 1734, l: 0, up: 7 },
    ],
    gusts: [],
    gates: [230, 790, 1590, 2280],
  },
};

/** Snorewood: a sleepy forest at night. A figure of eight that crosses over itself on a bridge. */
export const SNOREWOOD: TrackDef = {
  id: 'snorewood',
  name: 'Snorewood',
  laps: 3,
  halfWidth: 14,
  points: [
    [-20, 6, 0], [-10, 6, 130], [60, 8, 215], [165, 11, 200], [255, 16, 115], [335, 22, 10], [415, 26, -105], [515, 25, -185], [630, 22, -160],
    [700, 18, -60], [670, 15, 50], [715, 12, 150], [650, 9, 245], [530, 7, 240], [440, 6, 130], [340, 6, 5], [240, 6, -110], [140, 6, -200],
    [40, 6, -195], [-15, 6, -110],
  ],
  ramps: [{ s: 410, len: 13, h: 2.8 }, { s: 1650, len: 13, h: 3 }],
  ripples: [{ from: 740, to: 830, height: 1.1, wave: 18 }],
  bridges: [{ from: 560, to: 680 }],
  tunnel: { from: 2030, to: 2110 },
  hedges: [],
  boings: [{ s: 2300, l: -6 }, { s: 2322, l: 2 }, { s: 2344, l: 7 }],
  pads: [
    { s: 60, l: 6 }, { s: 260, l: -6 }, { s: 520, l: 6 }, { s: 620, l: -6 }, { s: 730, l: 6 }, { s: 960, l: -6 }, { s: 1190, l: 6 },
    { s: 1400, l: -6 }, { s: 1560, l: 6 }, { s: 1780, l: -6 }, { s: 1910, l: 6 }, { s: 2070, l: -6 }, { s: 2240, l: 6 }, { s: 2440, l: -6 },
  ],
  boxRows: [170, 480, 890, 1320, 1830, 2180],
  crowds: [525, 935, 1365, 1875, 2225],
  land: {
    coast: 200,
    peaks: [
      { x: -190, z: 60, r: 150, h: 80 }, { x: 330, z: 350, r: 160, h: 95 }, { x: 870, z: 60, r: 160, h: 100 }, { x: 320, z: -350, r: 160, h: 90 },
      { x: 560, z: -390, r: 160, h: 100 },
    ],
    lakes: [{ x: 530, z: 20, rx: 90, rz: 66, level: 3 }, { x: 85, z: 0, rx: 62, rz: 62, level: 2 }],
    lanes: [[[713, 140], [660, 135], [615, 170], [585, 243]]],
    trails: [
      [[-15, 20], [30, 95], [110, 140], [170, 198]],
      [[640, -155], [600, -100], [620, -20], [668, 40]],
    ],
    villages: [
      { x: 80, z: 110, n: 8, r: 38 }, { x: 550, z: 150, n: 9, r: 45 }, { x: 800, z: -160, n: 8, r: 45 }, { x: -90, z: -200, n: 8, r: 45 },
    ],
    mills: [[-75, 50], [640, -75], [265, 235], [790, 190]],
    beacon: [205, 0],
    kickers: [{ x: 640, z: 150, yaw: -1, len: 11, hw: 5, h: 3 }],
    boings: [[130, 95], [490, -100], [-60, 150], [600, 100]],
  },
  fun: {
    things: [
      { kind: 'cross', s: 330, wide: 9, every: 11 },
      { kind: 'cross', s: 960, wide: 10, every: 12 },
      { kind: 'cross', s: 1270, wide: 9, every: 10 },
      { kind: 'cross', s: 1450, wide: 10, every: 11 },
      { kind: 'cross', s: 2240, wide: 9, every: 10 },
      { kind: 'roll', from: 2000, to: 1530, l: -7, speed: 17, count: 2 },
      { kind: 'roll', from: 1980, to: 1500, l: 6, speed: 21, count: 2 },
      { kind: 'hoop', s: 464, l: 0, up: 7 },
      { kind: 'hoop', s: 1704, l: 0, up: 7 },
    ],
    gusts: [],
    gates: [230, 900, 1180, 1560, 2380],
  },
};

/** Upside-Downtown: a crooked town at sunset, with square corners and a jump between two rooftops. */
export const UPSIDE_DOWNTOWN: TrackDef = {
  id: 'upside_downtown',
  name: 'Upside-Downtown',
  laps: 3,
  halfWidth: 14,
  points: [
    [0, 10, 0], [0, 10, 190], [55, 10, 265], [175, 12, 270], [238, 14, 205], [245, 16, 105], [305, 18, 45], [395, 22, 50], [455, 26, 115],
    [462, 30, 215], [525, 34, 285], [620, 33, 275], [675, 28, 200], [680, 20, 60], [672, 14, -80], [595, 10, -155], [450, 10, -160], [365, 10, -100],
    [290, 10, -105], [215, 10, -175], [95, 10, -185], [8, 10, -125],
  ],
  ramps: [{ s: 90, len: 13, h: 2.8 }],
  ripples: [],
  canyon: { s: 1310, len: 20, h: 4.4, land: 1450 },
  bridges: [],
  hedges: [],
  boings: [{ s: 1700, l: -6 }, { s: 1724, l: 1 }, { s: 1748, l: 7 }],
  pads: [
    { s: 40, l: 6 }, { s: 240, l: -6 }, { s: 380, l: 6 }, { s: 560, l: -6 }, { s: 740, l: 6 }, { s: 880, l: -6 }, { s: 1010, l: 6 },
    { s: 1130, l: -6 }, { s: 1290, l: -6 }, { s: 1290, l: 6 }, { s: 1530, l: -6 }, { s: 1840, l: 6 }, { s: 2060, l: -6 }, { s: 2250, l: 6 },
    { s: 2400, l: -6 },
  ],
  boxRows: [180, 640, 1080, 1610, 2130],
  crowds: [685, 1125, 1655, 2175],
  land: {
    coast: 190,
    peaks: [
      { x: -230, z: -100, r: 140, h: 55 }, { x: 900, z: 250, r: 150, h: 75 }, { x: 300, z: 500, r: 150, h: 65 },
    ],
    lakes: [{ x: 120, z: 20, rx: 50, rz: 60, level: 6 }],
    lanes: [[[240, 195], [252, 152], [300, 126], [385, 122], [436, 146], [458, 190]]],
    streets: [{ from: 20, to: 1240 }, { from: 1530, to: 2420 }],
    trails: [
      [[0, 60], [60, 80], [110, 130], [150, 268]],
      [[366, -105], [330, -190], [215, -176]],
    ],
    villages: [
      { x: 70, z: 170, n: 14, r: 45 }, { x: 350, z: 190, n: 16, r: 60 }, { x: 570, z: 190, n: 18, r: 55 }, { x: 545, z: -60, n: 16, r: 60 },
      { x: 140, z: -90, n: 14, r: 50 }, { x: 240, z: 345, n: 14, r: 50 }, { x: 790, z: 120, n: 14, r: 55 }, { x: 480, z: -260, n: 14, r: 55 },
      { x: -85, z: 60, n: 12, r: 45 },
    ],
    mills: [[-75, -60], [410, 345], [765, -160]],
    beacon: [570, 110],
    kickers: [{ x: 335, z: 124, yaw: 1.6, len: 11, hw: 5, h: 3 }],
    boings: [[180, 130], [300, -40], [430, -70], [620, -210]],
  },
  fun: {
    things: [
      { kind: 'roll', from: 200, to: 1240, l: 7.5, speed: 24, count: 4 },
      { kind: 'roll', from: 2380, to: 1540, l: -7.5, speed: 20, count: 4 },
      { kind: 'stomp', s: 500, l: -4, every: 3.6 },
      { kind: 'stomp', s: 880, l: -6, every: 3.2 },
      { kind: 'stomp', s: 1900, l: 4, every: 3.6 },
      { kind: 'stomp', s: 2250, l: 5, every: 3 },
      { kind: 'hoop', s: 144, l: 0, up: 7 },
    ],
    gusts: [],
    gates: [320, 720, 1130, 1560, 2160],
  },
};

/** Fizzwater Bay: wide, fast bends by the sea, and a long bridge over the fizzing bay. */
export const FIZZWATER_BAY: TrackDef = {
  id: 'fizzwater_bay',
  name: 'Fizzwater Bay',
  laps: 3,
  halfWidth: 14,
  points: [
    [0, 4, 0], [0, 4, 160], [50, 5, 285], [170, 6, 350], [310, 8, 330], [395, 10, 245], [415, 12, 130], [490, 12, 35], [605, 11, 15], [700, 9, 85],
    [805, 7, 100], [885, 6, 15], [870, 5, -100], [765, 5, -175], [630, 6, -185], [500, 9, -155], [360, 10, -170], [230, 6, -215], [105, 4, -210],
    [15, 4, -125],
  ],
  ramps: [{ s: 110, len: 13, h: 2.8 }, { s: 480, len: 13, h: 3 }, { s: 2090, len: 13, h: 3 }],
  ripples: [{ from: 1585, to: 1650, height: 1, wave: 16 }],
  bridges: [{ from: 1800, to: 2050 }],
  hedges: [],
  boings: [{ s: 2190, l: -6 }, { s: 2214, l: 1 }, { s: 2238, l: 7 }],
  pads: [
    { s: 50, l: 6 }, { s: 300, l: -6 }, { s: 430, l: 6 }, { s: 600, l: -6 }, { s: 740, l: 6 }, { s: 880, l: -6 }, { s: 1010, l: 6 },
    { s: 1160, l: -6 }, { s: 1320, l: 6 }, { s: 1460, l: -6 }, { s: 1700, l: 6 }, { s: 1850, l: -6 }, { s: 1990, l: 6 }, { s: 2300, l: -6 },
    { s: 2470, l: 6 },
  ],
  boxRows: [230, 650, 1080, 1400, 1750, 2380],
  crowds: [695, 1125, 1445, 1795, 2425],
  land: {
    coast: 190,
    peaks: [
      { x: 170, z: 560, r: 150, h: 60 }, { x: 630, z: 330, r: 170, h: 85 }, { x: 1060, z: -60, r: 150, h: 70 }, { x: -210, z: -210, r: 150, h: 60 },
    ],
    lakes: [{ x: 495, z: -165, rx: 108, rz: 85, level: 3 }, { x: 220, z: 70, rx: 80, rz: 105, level: 2 }, { x: -98, z: 60, rx: 48, rz: 80, level: 1 }],
    lanes: [[[404, 215], [480, 140], [580, 100], [692, 80]]],
    trails: [
      [[2, 20], [60, -40], [90, -120], [106, -208]],
      [[875, -70], [800, -60], [740, -100], [700, -182]],
    ],
    villages: [
      { x: 110, z: 240, n: 8, r: 38 }, { x: 560, z: 190, n: 10, r: 55 }, { x: 700, z: -40, n: 10, r: 55 }, { x: 200, z: 460, n: 8, r: 45 },
      { x: 330, z: -40, n: 8, r: 40 },
    ],
    mills: [[-65, 190], [610, -80], [985, 110], [400, 40]],
    beacon: [785, 10],
    kickers: [{ x: 530, z: 118, yaw: 1.18, len: 11, hw: 5, h: 3 }],
    boings: [[340, 200], [640, 150], [820, 40], [60, -120]],
  },
  fun: {
    things: [
      { kind: 'geyser', s: 370, l: -5, every: 4.5 },
      { kind: 'geyser', s: 390, l: 6, every: 4.5 },
      { kind: 'geyser', s: 790, l: 0, every: 4 },
      { kind: 'geyser', s: 1240, l: 6, every: 4 },
      { kind: 'geyser', s: 1262, l: -6, every: 4 },
      { kind: 'geyser', s: 2330, l: 3, every: 4.5 },
      { kind: 'cross', s: 690, wide: 9, every: 5 },
      { kind: 'cross', s: 1120, wide: 10, every: 5.5 },
      { kind: 'cross', s: 1520, wide: 9, every: 5 },
      { kind: 'cross', s: 1930, wide: 8, every: 6 },
      { kind: 'hoop', s: 164, l: 0, up: 7 },
      { kind: 'hoop', s: 534, l: 0, up: 7 },
      { kind: 'hoop', s: 2144, l: 0, up: 7 },
    ],
    gusts: [],
    gates: [210, 900, 1580, 2430],
  },
};

/** Kettledrum Heights: blustery copper hills. Drop into the valley, climb back out, and leap the gorge. */
export const KETTLEDRUM_HEIGHTS: TrackDef = {
  id: 'kettledrum_heights',
  name: 'Kettledrum Heights',
  laps: 3,
  halfWidth: 14,
  points: [
    [0, 60, 0], [0, 58, 150], [45, 54, 265], [145, 48, 310], [235, 42, 250], [255, 36, 135], [315, 30, 45], [415, 26, 65], [455, 22, 165],
    [450, 18, 290], [515, 14, 380], [640, 12, 380], [715, 14, 295], [700, 20, 175], [650, 28, 75], [675, 36, -40], [620, 44, -145], [495, 50, -185],
    [375, 54, -130], [250, 57, -175], [125, 60, -200], [25, 60, -125],
  ],
  ramps: [{ s: 110, len: 13, h: 2.8 }, { s: 975, len: 13, h: 3 }, { s: 1470, len: 13, h: 3 }],
  ripples: [],
  canyon: { s: 2215, len: 20, h: 4.4, land: 2360 },
  bridges: [],
  tunnel: { from: 1660, to: 1740 },
  hedges: [{ from: 2110, to: 2200 }],
  boings: [{ s: 2030, l: -6 }, { s: 2054, l: 1 }, { s: 2078, l: 7 }],
  pads: [
    { s: 60, l: 6 }, { s: 270, l: -6 }, { s: 430, l: 6 }, { s: 570, l: -6 }, { s: 700, l: 6 }, { s: 840, l: -6 }, { s: 1150, l: 6 },
    { s: 1320, l: -6 }, { s: 1590, l: 6 }, { s: 1700, l: -6 }, { s: 1850, l: 6 }, { s: 1990, l: -6 }, { s: 2190, l: -6 }, { s: 2190, l: 6 },
    { s: 2430, l: -6 }, { s: 2610, l: 6 },
  ],
  boxRows: [230, 650, 1090, 1400, 1800, 2130, 2520],
  crowds: [695, 1135, 1445, 1845, 2175, 2565],
  land: {
    coast: 200,
    peaks: [
      { x: -190, z: 110, r: 160, h: 110 }, { x: 330, z: 320, r: 110, h: 70 }, { x: 860, z: 170, r: 160, h: 100 }, { x: 560, z: 560, r: 160, h: 95 },
      { x: 440, z: -370, r: 170, h: 110 }, { x: 120, z: -390, r: 160, h: 90 }, { x: 840, z: -160, r: 150, h: 90 },
    ],
    lakes: [{ x: 570, z: 200, rx: 62, rz: 75, level: 10 }],
    lanes: [[[246, 205], [258, 162], [302, 128], [375, 128], [428, 162], [452, 215]]],
    trails: [
      [[0, 20], [50, -20], [80, -90], [100, -192]],
      [[678, -20], [610, 0], [560, -80], [500, -186]],
    ],
    villages: [
      { x: 120, z: 60, n: 10, r: 50 }, { x: 560, z: 70, n: 10, r: 45 }, { x: 370, z: -20, n: 8, r: 42 }, { x: 800, z: 360, n: 8, r: 45 },
    ],
    mills: [[-75, -40], [345, 215], [790, 20], [440, -90]],
    beacon: [140, 170],
    kickers: [{ x: 332, z: 124, yaw: 1.55, len: 11, hw: 5, h: 3 }],
    boings: [[180, 120], [520, 110], [620, 300], [60, -60]],
  },
  fun: {
    things: [
      { kind: 'stomp', s: 340, l: 5, every: 3.4 },
      { kind: 'stomp', s: 356, l: -5, every: 3.4 },
      { kind: 'stomp', s: 1200, l: 0, every: 3 },
      { kind: 'stomp', s: 1590, l: -4, every: 3.2 },
      { kind: 'stomp', s: 2470, l: 5, every: 3.4 },
      { kind: 'roll', from: 420, to: 960, l: -7, speed: 20, count: 3 },
      { kind: 'roll', from: 400, to: 940, l: 7, speed: 24, count: 2 },
      { kind: 'hoop', s: 164, l: 0, up: 7 },
      { kind: 'hoop', s: 1029, l: 0, up: 7 },
      { kind: 'hoop', s: 1524, l: 0, up: 7 },
    ],
    gusts: [{ from: 1860, to: 2080, push: 10 }],
    gates: [220, 880, 1360, 2560],
  },
};

/** Every map, in the order the menu shows them. */
export const MAPS: readonly TrackDef[] = [SPRING_HOLLOW, PUDDINGPEAK, SNOREWOOD, UPSIDE_DOWNTOWN, FIZZWATER_BAY, KETTLEDRUM_HEIGHTS];
