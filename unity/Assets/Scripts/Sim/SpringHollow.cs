// Written by tools/sim-check/trace.mjs from src/sim/track.ts.
namespace SplitRush.Sim
{
    /// <summary>Spring Hollow: a sunny island of bouncy mushrooms, wide open from coast to coast.</summary>
    public static class SpringHollow
    {
        public static readonly TrackDef Def = new TrackDef
        {
            Id = "spring_hollow", Name = "Spring Hollow", Laps = 2, HalfWidth = 15,
            Points = new[]
        {
            new Point3(0, 4, 0),
            new Point3(0, 4, 136),
            new Point3(0, 4, 280),
            new Point3(2, 5, 410),
            new Point3(22, 6, 486),
            new Point3(92, 8, 512),
            new Point3(255, 9, 510),
            new Point3(400, 9, 510),
            new Point3(544, 9, 476),
            new Point3(654, 11, 416),
            new Point3(748, 16, 442),
            new Point3(774, 22, 552),
            new Point3(837, 30, 659),
            new Point3(944, 38, 693),
            new Point3(1037, 48, 629),
            new Point3(1050, 57, 518),
            new Point3(990, 65, 425),
            new Point3(999, 73, 332),
            new Point3(1075, 79, 255),
            new Point3(1084, 80, 162),
            new Point3(1075, 58, 26),
            new Point3(1054, 54, -68),
            new Point3(986, 48, -170),
            new Point3(892, 42, -225),
            new Point3(790, 37, -255),
            new Point3(688, 33, -221),
            new Point3(595, 30, -119),
            new Point3(476, 27, -51),
            new Point3(357, 23, -94),
            new Point3(319, 20, -204),
            new Point3(387, 16, -310),
            new Point3(510, 12, -344),
            new Point3(616, 10, -280),
            new Point3(650, 9, -174),
            new Point3(652, 8, -68),
            new Point3(654, 8, 40),
            new Point3(630, 7, 112),
            new Point3(562, 7, 136),
            new Point3(494, 6, 106),
            new Point3(446, 6, 56),
            new Point3(388, 5, 48),
            new Point3(340, 5, 92),
            new Point3(284, 5, 120),
            new Point3(224, 4, 88),
            new Point3(184, 4, 8),
            new Point3(164, 4, -70),
            new Point3(132, 4, -157),
            new Point3(60, 4, -225),
            new Point3(4, 4, -162),
            new Point3(0, 4, -68),
        },
            Ramps = new[]
        {
            new Ramp(196, 13, 2.8),
            new Ramp(1362, 13, 3),
            new Ramp(3132, 13, 3),
            new Ramp(4896, 13, 3),
        },
            Ripples = new[]
        {
            new Ripple(3966, 4079, 1.1, 19),
        },
            Canyon = new Canyon(2234, 20, 4.4, 2374),
            Bridges = new[]
        {
            new Span(731, 1014),
            new Span(2922, 3054),
        },
            Tunnel = new Span(2700, 2810),
            Hedges = new[]
        {
            new Span(2136, 2252),
        },
            Boings = new[]
        {
            new Mark(2490, -7),
            new Mark(2516, 1),
            new Mark(2542, 8),
        },
            Pads = new[]
        {
            new Mark(96, -6),
            new Mark(392, -7),
            new Mark(717, 0),
            new Mark(866, -6),
            new Mark(866, 6),
            new Mark(1076, 7),
            new Mark(1316, -6),
            new Mark(1546, 7),
            new Mark(1826, -7),
            new Mark(2116, 6),
            new Mark(2212, -7),
            new Mark(2212, 7),
            new Mark(2626, 0),
            new Mark(2756, 0),
            new Mark(2908, 0),
            new Mark(3096, 6),
            new Mark(3366, -7),
            new Mark(3706, 7),
            new Mark(3916, 0),
            new Mark(4187, 6),
            new Mark(4548, -6),
            new Mark(4806, 0),
            new Mark(5209, 6),
        },
            BoxRows = new double[] { 339, 956, 1466, 1966, 2596, 3256, 3826, 4391, 4979 },
            Land = new LandDef
            {
                Coast = 330,
                Peaks = new[]
        {
            new Peak(905, 545, 105, 62),
            new Peak(1270, 520, 190, 120),
            new Peak(1330, 300, 150, 85),
            new Peak(1180, 800, 170, 95),
            new Peak(620, 800, 170, 90),
            new Peak(400, 300, 130, 34),
            new Peak(760, 180, 150, 48),
            new Peak(-190, 420, 160, 70),
            new Peak(900, -20, 120, 40),
            new Peak(1230, -190, 160, 80),
            new Peak(220, -520, 170, 85),
            new Peak(800, -500, 170, 95),
        },
                Lakes = new[]
        {
            new Lake(402, 584, 190, 134, 4.4),
            new Lake(500, -190, 78, 62, 8),
            new Lake(-142, 52, 80, 112, 1),
        },
                Trails = new[]
                {
                    new[] { new Spot2(137, -146), new Spot2(104, -122), new Spot2(60, -104), new Spot2(20, -92), new Spot2(0, -78) },
                    new[] { new Spot2(4, 262), new Spot2(70, 268), new Spot2(170, 300), new Spot2(290, 270), new Spot2(380, 232), new Spot2(500, 250), new Spot2(590, 330), new Spot2(646, 420) },
                    new[] { new Spot2(380, 232), new Spot2(380, 170), new Spot2(392, 62) },
                    new[] { new Spot2(590, 330), new Spot2(700, 300), new Spot2(820, 330), new Spot2(900, 400), new Spot2(990, 436) },
                    new[] { new Spot2(0, 40), new Spot2(-60, 120), new Spot2(-70, 220), new Spot2(-60, 330), new Spot2(0, 400) },
                    new[] { new Spot2(128, 478), new Spot2(150, 600), new Spot2(230, 730), new Spot2(400, 770), new Spot2(570, 700), new Spot2(640, 560), new Spot2(600, 442) },
                    new[] { new Spot2(1040, 640), new Spot2(1130, 660), new Spot2(1180, 560), new Spot2(1150, 420), new Spot2(1082, 262) },
                    new[] { new Spot2(474, -343), new Spot2(460, -450), new Spot2(560, -520), new Spot2(690, -440), new Spot2(700, -330), new Spot2(688, -221) },
                    new[] { new Spot2(60, -224), new Spot2(-40, -300), new Spot2(40, -420), new Spot2(190, -380), new Spot2(330, -246) },
                    new[] { new Spot2(652, -90), new Spot2(740, -60), new Spot2(800, 0), new Spot2(890, 22), new Spot2(980, -10), new Spot2(1052, -72) },
                },
                Villages = new[]
        {
            new Village(716, 372, 13, 70),
            new Village(90, 330, 10, 62),
            new Village(250, -60, 9, 55),
            new Village(860, -330, 10, 60),
            new Village(530, 40, 9, 62),
        },
                Mills = new[] { new Spot2(-70, 20), new Spot2(560, 190), new Spot2(180, 190), new Spot2(330, -390), new Spot2(980, -300), new Spot2(700, 640) },
                Beacon = new Spot2(400, 312),
                Kickers = new[]
        {
            new Kicker(180, 288, 1.7, 11, 5, 3),
            new Kicker(540, 270, 0.9, 11, 5, 3),
            new Kicker(760, 312, 1.3, 11, 5, 3),
            new Kicker(-72, 150, -0.06, 11, 5, 3),
            new Kicker(300, 752, 1.35, 11, 5, 3),
            new Kicker(1160, 450, 3.3, 11, 5, 3),
            new Kicker(500, -487, 2.1, 11, 5, 3),
            new Kicker(100, -408, 1.3, 11, 5, 3),
            new Kicker(846, 14, 1.35, 11, 5, 3),
        },
                Boings = new[] { new Spot2(240, 330), new Spot2(300, 200), new Spot2(620, 260), new Spot2(860, 280), new Spot2(90, 200), new Spot2(-110, 280), new Spot2(560, -120), new Spot2(730, 40), new Spot2(880, 190), new Spot2(760, -90), new Spot2(330, -40), new Spot2(120, 90), new Spot2(1130, 540), new Spot2(130, -330) },
            },
        };
    }
}
