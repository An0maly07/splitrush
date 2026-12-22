// Written by tools/unity-export from src/render/surfaces.ts and sky.ts. Do not change it by hand.
#define KIND_PAINT 0
#define KIND_GRASS 1
#define KIND_LEAF 2
#define KIND_BARK 3
#define KIND_FUR 4
#define KIND_KNIT 5
#define KIND_SHINGLE 6
#define KIND_BRICK 7
#define KIND_CAP 8
#define KIND_ROCK 9
#define KIND_PLANK 10
#define KIND_ASPHALT 11
#define KIND_SAND 12
#define KIND_RUBBER 13
#define KIND_DIRT 14
#define KIND_METAL 15
#define KIND_CHROME 16
#define KIND_SKIN 17
#define KIND_GLASS 18
#define KIND_LEATHER 19
#define KIND_LATEX 20
#define KIND_PLASTER 21
#define KIND_PLASTIC 22
#define KIND_CARD 23
#define KIND_CLOTH 24
#define KIND_FEATHER 25
static const float KINDS_TILE[26] = { 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 0, 0, 8, 0, 8, 0, 12, 0, 2, 5, 4 };
static const float KINDS_SCALE[26] = { 0.5, 0.4, 0.42, 0.5, 1.7, 1.3, 0.4, 0.4, 0.4, 0.12, 0.4, 0.5, 0.3, 1.5, 0.35, 1.5, 0.5, 1, 0.5, 3, 0.5, 0.25, 1, 1, 5, 2 };
static const half KINDS_FORCE[26] = { 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.9, 1, 1, 1, 1, 0.3, 0.5, 0, 0.8, 0.5, 0.5, 0.6, 0, 0.6, 0.25 };
static const half KINDS_RELIEF[26] = { 0.25, 1, 1.2, 1.4, 0, 1.2, 1.2, 1, 0.4, 1.6, 1, 0.8, 0.8, 0.5, 1, 0.6, 0.1, 0.15, 0, 0.8, 0.1, 0.5, 0.4, 0, 0.35, 0.1 };
static const half KINDS_ROUGH[26] = { 0.42, 0.92, 0.7, 0.95, 0.85, 0.95, 0.75, 0.9, 0.38, 0.92, 0.75, 0.88, 0.95, 0.78, 0.96, 0.38, 0.12, 0.48, 0.06, 0.55, 0.22, 0.9, 0.5, 0.8, 0.92, 0.62 };
static const half KINDS_METAL[26] = { 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0 };
static const half KINDS_COAT[26] = { 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0 };
static const half3 SKY_LIGHT[9] = { half3(0.3177, 0.4109, 0.4702), half3(0.0859, 0.1066, 0.2576), half3(0.0096, 0.0069, 0.0022), half3(0.0046, 0.0045, 0.0046), half3(0.0070, 0.0065, 0.0060), half3(0.0104, 0.0076, 0.0024), half3(0.0122, 0.0133, 0.0125), half3(-0.0103, -0.0081, -0.0053), half3(0.0261, 0.0323, 0.0346) };
