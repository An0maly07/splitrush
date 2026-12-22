using System;
using System.Collections.Generic;

namespace SplitRush.Sim
{
    public enum SolidKind { Spiral, Teal, Pink, Gold, Cap, Rock, House, Hay, Mill, Beacon }

    /// <summary>Something you cannot drive through.</summary>
    public sealed class Solid
    {
        public SolidKind Kind;
        public double X, Y, Z;
        /// <summary>Radius that karts bump into, drawn size, and turn.</summary>
        public double R, Size, Turn;
        /// <summary>Which of the colours to use.</summary>
        public int Tint;
    }

    public readonly struct Spot2 { public readonly double X, Z; public Spot2(double x, double z) { X = x; Z = z; } }
    public readonly struct Peak { public readonly double X, Z, R, H; public Peak(double x, double z, double r, double h) { X = x; Z = z; R = r; H = h; } }
    public readonly struct Lake { public readonly double X, Z, Rx, Rz, Level; public Lake(double x, double z, double rx, double rz, double level) { X = x; Z = z; Rx = rx; Rz = rz; Level = level; } }
    public readonly struct Village { public readonly double X, Z; public readonly int N; public readonly double R; public Village(double x, double z, int n, double r) { X = x; Z = z; N = n; R = r; } }
    /// <summary>A wedge in a field to jump off.</summary>
    public readonly struct Kicker { public readonly double X, Z, Yaw, Len, Hw, H; public Kicker(double x, double z, double yaw, double len, double hw, double h) { X = x; Z = z; Yaw = yaw; Len = len; Hw = hw; H = h; } }
    /// <summary>A line of fizz drops across a field.</summary>
    public readonly struct CoinLine { public readonly double X, Z, Yaw; public readonly int N; public CoinLine(double x, double z, double yaw, int n) { X = x; Z = z; Yaw = yaw; N = n; } }

    public sealed class LandDef
    {
        /// <summary>How far the land reaches past the road before it drops into the clouds.</summary>
        public double Coast;
        public Peak[] Peaks;
        public Lake[] Lakes;
        /// <summary>Sandy tracks across the fields: faster than grass, slower than road.</summary>
        public Spot2[][] Trails;
        public Village[] Villages;
        public Spot2[] Mills;
        public Spot2 Beacon;
        public Kicker[] Kickers;
        /// <summary>Springy mushrooms out in the fields.</summary>
        public Spot2[] Boings;
        public CoinLine[] Coins;
    }

    public sealed class Chasm { public double X, Z, Tx, Tz, Rx, Rz, Half, West, East, Floor; }

    /// <summary>
    /// The whole island as a grid of heights. Karts drive on the same triangles that are drawn, so what you see is
    /// what you feel.
    /// </summary>
    public sealed class Land
    {
        public const double CloudSea = -34;
        /// <summary>Metres between grid points.</summary>
        public const int Cell = 5;
        /// <summary>Flat shoulder beside the road, and how far the hills take to rise after it.</summary>
        private const double Shoulder = 14, Rise = 82;
        public const double Verge = 10;

        public readonly double X0, Z0;
        public readonly int Nx, Nz;
        public readonly float[] H;
        /// <summary>Height before cliffs were cut away.</summary>
        public readonly float[] Rim;
        /// <summary>Metres to the edge of the nearest road, and which road sample that is (-1 when far).</summary>
        public readonly float[] Gap;
        public readonly int[] Nearest;
        /// <summary>Metres to the edge of the nearest sandy track. Below zero is on it.</summary>
        public readonly float[] Trail;
        public readonly List<Solid> Solids = new List<Solid>();
        public readonly LandDef Def;
        public readonly Chasm Chasm;
        /// <summary>Road samples that hang in the air.</summary>
        private readonly List<Sample> decks = new List<Sample>();
        private readonly Dictionary<int, List<Solid>> solidCells = new Dictionary<int, List<Solid>>();

        public Land(Path road, Func<int, bool> bridged, LandDef def, Chasm chasm)
        {
            Def = def;
            Chasm = chasm;
            var S = road.Samples;
            double reach = def.Coast + 130;
            double x0 = double.PositiveInfinity, x1 = double.NegativeInfinity, z0 = x0, z1 = x1;
            for (int i = 0; i < S.Length; i++)
            {
                if (bridged(i) && i % 3 == 0) decks.Add(S[i]);
                x0 = Math.Min(x0, S[i].X); x1 = Math.Max(x1, S[i].X);
                z0 = Math.Min(z0, S[i].Z); z1 = Math.Max(z1, S[i].Z);
            }
            X0 = Math.Floor((x0 - reach) / Cell) * Cell;
            Z0 = Math.Floor((z0 - reach) / Cell) * Cell;
            Nx = M.Ceil((x1 + reach - X0) / Cell);
            Nz = M.Ceil((z1 + reach - Z0) / Cell);
            int w = Nx + 1, size = w * (Nz + 1);
            H = new float[size];
            Rim = new float[size];
            Gap = new float[size];
            Nearest = new int[size];
            Trail = new float[size];
            Array.Fill(Gap, 1e9f);
            Array.Fill(Nearest, -1);
            Array.Fill(Trail, 99);

            // Close to the road the land takes the height of the road.
            float[] sum = new float[size], sumW = new float[size];
            for (int i = 0; i < S.Length; i += 2)
            {
                if (bridged(i)) continue;
                var s = S[i];
                int at = i;
                Around(s.X, s.Z, 130, (c, d2) =>
                {
                    double d = Math.Sqrt(d2) - s.Hw;
                    if (d < Gap[c]) { Gap[c] = (float)d; Nearest[c] = at; }
                    double k = 1 / M.Cube(d2 + 6);
                    sum[c] = (float)(sum[c] + s.Y * k);
                    sumW[c] = (float)(sumW[c] + k);
                });
            }
            List<Sample> ground = new List<Sample>(), all = new List<Sample>();
            for (int i = 0; i < S.Length; i += 6)
            {
                all.Add(S[i]);
                if (!bridged(i)) ground.Add(S[i]);
            }
            var wide = new Broad(this, ground, all);
            foreach (var t in def.Trails)
            {
                var p = new Path(Array.ConvertAll(t, q => new Point3(q.X, 0, q.Z)), false, 3, 4.2, 0);
                foreach (var s in p.Samples) Around(s.X, s.Z, 16, (c, d2) => Trail[c] = (float)Math.Min(Trail[c], Math.Sqrt(d2) - 4.6));
            }

            for (int j = 0; j <= Nz; j++)
            {
                for (int i = 0; i <= Nx; i++)
                {
                    int c = j * w + i;
                    double x = X0 + i * Cell, z = Z0 + j * Cell;
                    var (basis, away) = wide.Read(x, z);
                    double roll = M.Sin(x * 0.0121 + 1.3) * M.Cos(z * 0.0137) + 0.6 * M.Sin((x + z) * 0.0087) + 0.3 * M.Sin(x * 0.031 - z * 0.023);
                    double y = basis + 5 + 9 * roll;
                    foreach (var p in def.Peaks) y += p.H * (1 - M.Smooth(0, 1, M.Hypot(x - p.X, z - p.Z) / p.R));
                    double own = sumW[c] > 0 ? (double)sum[c] / sumW[c] - 0.5 : y;
                    y = M.Lerp(own, y, M.Smooth(Shoulder, Shoulder + Rise, Gap[c]));
                    foreach (var l in def.Lakes)
                    {
                        double q = M.Hypot((x - l.X) / l.Rx, (z - l.Z) / l.Rz) + 0.05 * M.Sin(x * 0.05) * M.Cos(z * 0.06);
                        y = M.Lerp(Math.Max(y, l.Level + 1.6), y, M.Smooth(1.05, 1.5, q));
                        y = M.Lerp(l.Level - 5, y, M.Smooth(0.78, 1.08, q));
                    }
                    Rim[c] = (float)y;
                    double shore = def.Coast * (1 + 0.2 * M.Sin(x * 0.009 + 0.7) * M.Cos(z * 0.011) + 0.07 * M.Sin(x * 0.03 + z * 0.026));
                    double drop = M.Smooth(shore - 26, shore + 42, away);
                    y -= drop * drop * 190;
                    y -= Math.Max(0, y - ChasmFloor(x)) * Carve(x, z);
                    H[c] = (float)Math.Max(y, CloudSea - 16);
                }
            }
            Plant();
        }

        /// <summary>Depth of the canyon here, from 0 at the rim to 1 on the river bed.</summary>
        private double Carve(double x, double z)
        {
            var c = Chasm;
            double f = (x - c.X) * c.Tx + (z - c.Z) * c.Tz, l = (x - c.X) * c.Rx + (z - c.Z) * c.Rz;
            double wob = M.Sin(l * 0.05) * 5 * M.Smooth(20, 60, Math.Abs(l)) + M.Sin(l * 0.13) * 2 * M.Smooth(20, 40, Math.Abs(l));
            double taper = 1 - M.Smooth(c.West * 0.55, c.West, -l);
            return (1 - M.Smooth(c.Half * taper - 13, c.Half * taper - 1, Math.Abs(f + wob))) * (l > -c.West && l < c.East ? 1 : 0);
        }

        private double ChasmFloor(double x) => Chasm.Floor - M.Smooth(Chasm.X, Chasm.X + 300, x) * 6;

        /// <summary>Wide, soft view of the road heights and distances, worked out on a coarse grid.</summary>
        private sealed class Broad
        {
            private const double Size = 40;
            private readonly int nx, nz;
            private readonly double x0, z0;
            private readonly float[] ys, ds;
            private readonly double[] a = new double[4], b = new double[4];

            public Broad(Land land, List<Sample> ground, List<Sample> all)
            {
                nx = M.Ceil(land.Nx * Cell / Size) + 4;
                nz = M.Ceil(land.Nz * Cell / Size) + 4;
                x0 = land.X0;
                z0 = land.Z0;
                ys = new float[nx * nz];
                ds = new float[nx * nz];
                for (int j = 0; j < nz; j++) for (int i = 0; i < nx; i++)
                {
                    double x = x0 + (i - 1) * Size, z = z0 + (j - 1) * Size, sum = 0, w = 0, best = double.PositiveInfinity;
                    foreach (var s in ground)
                    {
                        double d2 = M.Sq(s.X - x) + M.Sq(s.Z - z), k = 1 / M.Pow(d2 + 900, 1.6);
                        sum += s.Y * k;
                        w += k;
                    }
                    foreach (var s in all) best = Math.Min(best, M.Sq(s.X - x) + M.Sq(s.Z - z));
                    ys[j * nx + i] = (float)(sum / w);
                    ds[j * nx + i] = (float)Math.Sqrt(best);
                }
            }

            private static void Spline(double t, double[] o)
            {
                o[0] = M.Cube(1 - t) / 6;
                o[1] = (3 * M.Cube(t) - 6 * t * t + 4) / 6;
                o[2] = (-3 * M.Cube(t) + 3 * t * t + 3 * t + 1) / 6;
                o[3] = M.Cube(t) / 6;
            }

            public (double y, double d) Read(double x, double z)
            {
                double fx = (x - x0) / Size + 1, fz = (z - z0) / Size + 1, y = 0, d = 0;
                int i = M.Floor(fx), j = M.Floor(fz);
                Spline(fx - i, a);
                Spline(fz - j, b);
                for (int q = 0; q < 4; q++) for (int p = 0; p < 4; p++)
                {
                    int c = M.Clamp(j - 1 + q, 0, nz - 1) * nx + M.Clamp(i - 1 + p, 0, nx - 1);
                    double k = a[p] * b[q];
                    y += ys[c] * k;
                    d += ds[c] * k;
                }
                return (y, d);
            }
        }

        private void Around(double x, double z, double r, Action<int, double> f)
        {
            int i0 = Math.Max(0, M.Ceil((x - r - X0) / Cell)), i1 = Math.Min(Nx, M.Floor((x + r - X0) / Cell));
            int j0 = Math.Max(0, M.Ceil((z - r - Z0) / Cell)), j1 = Math.Min(Nz, M.Floor((z + r - Z0) / Cell));
            for (int j = j0; j <= j1; j++) for (int i = i0; i <= i1; i++)
            {
                double d2 = M.Sq(X0 + i * Cell - x) + M.Sq(Z0 + j * Cell - z);
                if (d2 < r * r) f(j * (Nx + 1) + i, d2);
            }
        }

        /// <summary>Reads any of the grids on the same triangles the ground is drawn with.</summary>
        public double Read(float[] grid, double x, double z)
        {
            double fx = M.Clamp((x - X0) / Cell, 0, Nx - 0.001), fz = M.Clamp((z - Z0) / Cell, 0, Nz - 0.001);
            int i = M.Floor(fx), j = M.Floor(fz);
            double u = fx - i, v = fz - j;
            int a = j * (Nx + 1) + i, c = a + Nx + 1;
            double p = grid[a], q = grid[a + 1], r = grid[c], s = grid[c + 1];
            return u + v < 1 ? p + (q - p) * u + (r - p) * v : s + (r - s) * (1 - u) + (q - s) * (1 - v);
        }

        /// <summary>Bare ground, kickers included, water ignored.</summary>
        public double Height(double x, double z) => Read(H, x, z) + Kick(x, z);

        private double Kick(double x, double z)
        {
            foreach (var k in Def.Kickers)
            {
                double dx = x - k.X, dz = z - k.Z;
                if (Math.Abs(dx) > 24 || Math.Abs(dz) > 24) continue;
                double sin = M.Sin(k.Yaw), cos = M.Cos(k.Yaw), f = dx * sin + dz * cos, l = dx * cos - dz * sin;
                if (f > 0 && f < k.Len && Math.Abs(l) < k.Hw) return k.H * M.Pow(f / k.Len, 1.25);
            }
            return 0;
        }

        /// <summary>Surface height of a lake here, or null on dry land.</summary>
        public double? Water(double x, double z, double ground)
        {
            foreach (var l in Def.Lakes)
                if (ground < l.Level && M.Sq((x - l.X) / l.Rx) + M.Sq((z - l.Z) / l.Rz) < 1.5) return l.Level;
            return null;
        }

        /// <summary>Road sample closest to a point, or -1 when the road is far off.</summary>
        public int RoadNear(double x, double z)
        {
            int i = M.Clamp(M.Round((x - X0) / Cell), 0, Nx), j = M.Clamp(M.Round((z - Z0) / Cell), 0, Nz);
            return Nearest[j * (Nx + 1) + i];
        }

        /// <summary>The solid thing a kart at this point is touching.</summary>
        public Solid Touching(double x, double z, double y, double radius)
        {
            int i = M.Floor(x / 24), j = M.Floor(z / 24);
            for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++)
            {
                if (!solidCells.TryGetValue((i + a) * 4096 + j + b, out var list)) continue;
                foreach (var s in list)
                    if (M.Sq(s.X - x) + M.Sq(s.Z - z) < M.Sq(s.R + radius) && y < s.Y + s.Size * 3 + 2) return s;
            }
            return null;
        }

        private void Add(SolidKind kind, double x, double z, double r, double size, Rng rng, int? tint = null, double? turn = null)
        {
            int colour = tint ?? M.Floor(rng.Next() * 3);
            var s = new Solid { Kind = kind, X = x, Y = Read(H, x, z), Z = z, R = r, Size = size, Tint = colour, Turn = turn ?? rng.Range(0, 6.28) };
            Solids.Add(s);
            int k = M.Floor(x / 24) * 4096 + M.Floor(z / 24);
            if (!solidCells.TryGetValue(k, out var list)) solidCells[k] = list = new List<Solid>();
            list.Add(s);
        }

        /// <summary>True under, or right beside, a bridge.</summary>
        public bool Bridged(double x, double z, double room)
        {
            foreach (var d in decks) if (M.Sq(d.X - x) + M.Sq(d.Z - z) < M.Sq(d.Hw + room)) return true;
            return false;
        }

        /// <summary>Room for something solid: dry, level, and clear of roads, tracks and other things.</summary>
        private bool Free(double x, double z, double room, double steep = 0.7)
        {
            double h = Read(H, x, z);
            if (Read(Gap, x, z) < room + 7 || Read(Trail, x, z) < room + 1.5 || Read(Rim, x, z) - h > 1.5) return false;
            if (Water(x, z, h - 1) != null || Bridged(x, z, room + 5)) return false;
            if (M.Hypot(Read(H, x + 4, z) - h, Read(H, x, z + 4) - h) / 4 > steep) return false;
            foreach (var b in Def.Boings) if (M.Hypot(b.X - x, b.Z - z) < room + 9) return false;
            foreach (var k in Def.Kickers) if (M.Hypot(k.X - x, k.Z - z) < room + 26) return false;
            foreach (var c in Def.Coins)
                if (M.Hypot(c.X + M.Sin(c.Yaw) * c.N * 2 - x, c.Z + M.Cos(c.Yaw) * c.N * 2 - z) < room + c.N * 2.4) return false;
            int i = M.Floor(x / 24), j = M.Floor(z / 24);
            for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++)
            {
                if (!solidCells.TryGetValue((i + a) * 4096 + j + b, out var list)) continue;
                foreach (var s in list) if (M.Hypot(s.X - x, s.Z - z) < s.R + room) return false;
            }
            return true;
        }

        private void Plant()
        {
            var rng = new Rng(41);
            Add(SolidKind.Beacon, Def.Beacon.X, Def.Beacon.Z, 13, 30, rng, 0, 0);
            foreach (var m in Def.Mills) Add(SolidKind.Mill, m.X, m.Z, 5.6, 2.4, rng);
            foreach (var v in Def.Villages)
            {
                for (int t = 0, n = 0; t < v.N * 30 && n < v.N; t++)
                {
                    double a = rng.Range(0, 6.28), d = Math.Sqrt(rng.Next()) * v.R, size = rng.Range(1, 1.7);
                    double x = v.X + M.Cos(a) * d, z = v.Z + M.Sin(a) * d;
                    if (!Free(x, z, size * 3 + 3, 0.35)) continue;
                    Add(SolidKind.House, x, z, size * 2.1, size, rng, null, M.Atan2(v.X - x, v.Z - z));
                    n++;
                }
            }
            // Woods and open meadows take turns across the island.
            const double step = 13;
            for (double z = Z0 + 20; z < Z0 + Nz * Cell - 20; z += step)
            {
                for (double x = X0 + 20; x < X0 + Nx * Cell - 20; x += step)
                {
                    double px = x + rng.Range(-6, 6), pz = z + rng.Range(-6, 6), pick = rng.Next();
                    double wood = 0.5 + 0.5 * M.Sin(px * 0.0165 + 2) * M.Cos(pz * 0.019 + 0.6) + 0.25 * M.Sin(px * 0.041 - pz * 0.037);
                    double kindOf = M.Sin(px * 0.007 + 4) + M.Cos(pz * 0.008 + 1);
                    if (rng.Next() > M.Smooth(0.35, 0.95, wood) * 0.72 + 0.045) continue;
                    if (pick < 0.05)
                    {
                        double s = rng.Range(1.2, 3.4);
                        if (Free(px, pz, s * 1.4)) Add(SolidKind.Rock, px, pz, s * 1.25, s, rng);
                    }
                    else if (pick < 0.2)
                    {
                        double s = rng.Range(3, 8);
                        if (Free(px, pz, s * 0.9)) Add(SolidKind.Cap, px, pz, s * 0.36, s, rng);
                    }
                    else if (pick < 0.23 && wood < 0.7)
                    {
                        if (Free(px, pz, 3, 0.25)) Add(SolidKind.Hay, px, pz, 1.7, 1.5, rng);
                    }
                    else if (Free(px, pz, 3))
                    {
                        var kind = kindOf > 0.35 ? (pick < 0.85 ? SolidKind.Spiral : SolidKind.Gold)
                            : kindOf < -0.5 ? (pick < 0.75 ? SolidKind.Pink : SolidKind.Teal)
                            : pick < 0.6 ? SolidKind.Teal : pick < 0.8 ? SolidKind.Spiral : SolidKind.Gold;
                        Add(kind, px, pz, 0.75, rng.Range(1.5, 3), rng);
                    }
                }
            }
        }
    }
}
