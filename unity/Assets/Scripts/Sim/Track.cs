using System;

namespace SplitRush.Sim
{
    public enum Surface { Road, Grass, Trail, Water, Void }
    public enum Wall { None, Rail, Log, Hedge }

    public readonly struct Span { public readonly double From, To; public Span(double from, double to) { From = from; To = to; } }
    public readonly struct Ramp { public readonly double S, Len, H; public Ramp(double s, double len, double h) { S = s; Len = len; H = h; } }
    /// <summary>Rolling bumps in the road.</summary>
    public readonly struct Ripple { public readonly double From, To, Height, Wave; public Ripple(double from, double to, double height, double wave) { From = from; To = to; Height = height; Wave = wave; } }
    /// <summary>A big ramp, then a gap to glide over.</summary>
    public readonly struct Canyon { public readonly double S, Len, H, Land; public Canyon(double s, double len, double h, double land) { S = s; Len = len; H = h; Land = land; } }
    public readonly struct Mark { public readonly double S, L; public Mark(double s, double l) { S = s; L = l; } }
    /// <summary>A line of fizz drops, running from offset l to offset m.</summary>
    public readonly struct CoinRow { public readonly double S, L, M; public readonly int N; public CoinRow(double s, double l, double m, int n) { S = s; L = l; M = m; N = n; } }

    public sealed class TrackDef
    {
        public string Id, Name;
        public int Laps;
        public Point3[] Points;
        public double HalfWidth;
        /// <summary>Distances along the lap, and lateral offsets where they matter.</summary>
        public Ramp[] Ramps;
        public Ripple[] Ripples;
        public Canyon Canyon;
        public Span[] Bridges;
        public Span Tunnel;
        /// <summary>Stretches with a soft hedge on both sides. Everywhere else is open.</summary>
        public Span[] Hedges;
        /// <summary>Springy mushrooms set into the road.</summary>
        public Mark[] Boings;
        public Mark[] Pads;
        public double[] BoxRows;
        public CoinRow[] Coins;
        public LandDef Land;
    }

    /// <summary>Where something is relative to the track.</summary>
    public struct Spot
    {
        public double S, L, Y;
        /// <summary>Height the road or cliff top has here, even over a gap.</summary>
        public double Deck;
        public Surface Surface;
        /// <summary>Metres from the road edge. Zero or less is on the road.</summary>
        public double Off;
        /// <summary>How far into a wall, and the direction out of it and along it.</summary>
        public double Out, Nx, Nz, Tx, Tz;
        public int Hint;
    }

    public struct Place { public double X, Y, Z, Yaw; }

    public sealed class Track
    {
        public const double PadLen = 8, PadHalf = 2.8, BoingRadius = 2.7;
        /// <summary>Gaining this many metres more than you drove counts as skipping part of the lap.</summary>
        public const double MaxCut = 160;

        public readonly TrackDef Def;
        public readonly Path Main;
        public readonly Land Land;
        public readonly double Length;
        /// <summary>Lateral offset of the ideal racing line at each main sample.</summary>
        public readonly double[] Line;
        public readonly Point3[] Boings;

        public Track(TrackDef def)
        {
            Def = def;
            Main = new Path(def.Points, true, 2, def.HalfWidth, 7);
            Length = Main.Length;
            foreach (double s in def.BoxRows)
            {
                int m = M.Round(s / Main.Step);
                for (int i = -16; i <= 16; i++)
                {
                    ref var q = ref Main.Samples[Main.Idx(m + i)];
                    q.Hw = Math.Max(q.Hw, def.HalfWidth + 1.8 * (1 - M.Smooth(6, 16, Math.Abs(i))));
                }
            }
            Verge(def.Bridges, 1.4);
            Verge(new[] { def.Tunnel }, 4);
            var c = def.Canyon;
            double lip = c.S + c.Len;
            var mid = Main.At((lip + c.Land) / 2);
            Land = new Land(Main, i => OnBridge(i * Main.Step), def.Land, new Chasm
            {
                X = mid.X, Z = mid.Z, Tx = mid.Tx, Tz = mid.Tz, Rx = -mid.Tz, Rz = mid.Tx,
                Half = (c.Land - lip) / 2, West = 230, East = 700, Floor = Main.At(c.Land).Y - 46,
            });
            Line = RacingLine();
            Boings = new Point3[def.Boings.Length + def.Land.Boings.Length];
            int n = 0;
            foreach (var b in def.Boings) { var p = Place(b.S, b.L); Boings[n++] = new Point3(p.X, p.Y, p.Z); }
            foreach (var b in def.Land.Boings) Boings[n++] = new Point3(b.X, Land.Height(b.X, b.Z), b.Z);
        }

        private void Verge(Span[] spans, double width)
        {
            foreach (var b in spans) for (int i = 0; i < Main.Samples.Length; i++)
            {
                ref var m = ref Main.Samples[i];
                double s = i * Main.Step, on = M.Smooth(b.From - 12, b.From, s) * (1 - M.Smooth(b.To, b.To + 12, s));
                m.Gl = M.Lerp(m.Gl, width, on);
                m.Gr = M.Lerp(m.Gr, width, on);
            }
        }

        /// <summary>Ramps and ripples on top of the plain road.</summary>
        public double RampHeight(double s, double l)
        {
            double y = 0;
            foreach (var r in Def.Ramps) y += Wedge(s, l, r.S, r.Len, r.H, 1.25);
            y += Wedge(s, l, Def.Canyon.S, Def.Canyon.Len, Def.Canyon.H, 1.6);
            foreach (var r in Def.Ripples)
            {
                if (s < r.From || s > r.To) continue;
                double fade = M.Smooth(r.From, r.From + 10, s) * (1 - M.Smooth(r.To - 10, r.To, s));
                y += r.Height * fade * 0.5 * (1 - M.Cos((s - r.From) / r.Wave * Math.PI * 2));
            }
            return y;
        }

        private double Wedge(double s, double l, double from, double len, double h, double curve)
        {
            double d = M.Mod(s - from, Length);
            if (d >= len) return 0;
            double hw = Main.At(s).Hw;
            return h * M.Pow(d / len, curve) * (1 - M.Smooth(hw, hw + 3, Math.Abs(l)));
        }

        /// <summary>True over the gap in the road.</summary>
        public bool IsGap(double s) => s > Def.Canyon.S + Def.Canyon.Len && s < Def.Canyon.Land;

        public bool OnBridge(double s) => Within(Def.Bridges, s);

        private static bool Within(Span[] spans, double s)
        {
            foreach (var b in spans) if (s > b.From && s < b.To) return true;
            return false;
        }

        /// <summary>What stands along the edge of the road here, if anything.</summary>
        public Wall Walled(double s)
        {
            if (OnBridge(s)) return Wall.Rail;
            if (s > Def.Tunnel.From && s < Def.Tunnel.To) return Wall.Log;
            return Within(Def.Hedges, s) ? Wall.Hedge : Wall.None;
        }

        public bool BoingAt(double x, double z)
        {
            foreach (var b in Boings) if (M.Sq(b.X - x) + M.Sq(b.Z - z) < BoingRadius * BoingRadius) return true;
            return false;
        }

        /// <summary>
        /// Where a point is on the lap and what is under it. The hint is the last known road sample. The height tells
        /// a kart on a bridge from one below it.
        /// </summary>
        public Spot Locate(double x, double z, int hint = -1, double y = double.PositiveInfinity)
        {
            var m = Main.Project(x, z, hint);
            var mp = Main.At(m.s);
            // Out in the fields, look further along the road for the closest part.
            if (hint >= 0 && Math.Abs(m.l) > mp.Hw + 12)
            {
                m = Main.Project(x, z, hint, 65);
                mp = Main.At(m.s);
            }
            double side = m.l < 0 ? -1 : 1, wide = Math.Abs(m.l);
            var wall = Walled(m.s);
            double limit = mp.Hw + (m.l > 0 ? mp.Gr : mp.Gl);
            var spot = new Spot
            {
                S = m.s, L = m.l, Y = mp.Y, Deck = mp.Y, Surface = Surface.Road, Off = wide - mp.Hw, Out = 0,
                Nx = -mp.Rx * side, Nz = -mp.Rz * side, Tx = mp.Tx, Tz = mp.Tz, Hint = m.i,
            };
            if (wall == Wall.Rail)
            {
                if (y > mp.Y - 3 && wide < limit + 2)
                {
                    spot.Y += RampHeight(m.s, m.l);
                    spot.Out = Math.Max(0, wide - limit);
                    spot.Off = Math.Min(0, spot.Off);
                    return spot;
                }
            }
            else if (wall != Wall.None)
            {
                double thick = wall == Wall.Log ? 5.5 : 4;
                if (wide > limit && wide < limit + 2) spot.Out = wide - limit;
                else if (wide > limit && wide < limit + thick)
                {
                    spot.Out = limit + thick - wide;
                    spot.Nx *= -1;
                    spot.Nz *= -1;
                }
            }
            bool gap = IsGap(m.s);
            if (wide <= mp.Hw && wall != Wall.Rail && !gap)
            {
                spot.Y += RampHeight(m.s, m.l);
                return spot;
            }
            double ground = Land.Height(x, z);
            double rim = gap && wide < mp.Hw + Land.Verge ? mp.Y : Land.Read(Land.Rim, x, z);
            if (rim - ground > 8)
            {
                spot.Y = ground;
                spot.Deck = rim;
                spot.Surface = Surface.Void;
                return spot;
            }
            spot.Surface = Land.Read(Land.Trail, x, z) < 0 ? Surface.Trail : Surface.Grass;
            if (wall != Wall.Rail && wide < mp.Hw + Land.Verge)
                ground = M.Lerp(mp.Y + RampHeight(m.s, m.l), ground, M.Smooth(mp.Hw, mp.Hw + Land.Verge, wide));
            double? water = Land.Water(x, z, ground);
            if (water != null)
            {
                ground = water.Value - 0.2;
                spot.Surface = Surface.Water;
            }
            spot.Y = spot.Deck = ground;
            return spot;
        }

        public bool PadAt(double s, double l)
        {
            foreach (var p in Def.Pads) if (M.Mod(s - p.S, Length) < PadLen && Math.Abs(l - p.L) < PadHalf) return true;
            return false;
        }

        /// <summary>World position at a distance and lateral offset on the main road.</summary>
        public Place Place(double s, double l)
        {
            double at = M.Mod(s, Length);
            var p = Main.At(at);
            return new Place { X = p.X + p.Rx * l, Y = p.Y + RampHeight(at, l), Z = p.Z + p.Rz * l, Yaw = M.Atan2(p.Tx, p.Tz) };
        }

        /// <summary>The racing line's offset at a distance along the lap.</summary>
        public double LineAt(double s) => Line[Main.Idx(M.Round(s / Main.Step))];

        /// <summary>Pulls an elastic band tight inside the road to get a smooth fast line.</summary>
        private double[] RacingLine()
        {
            var S = Main.Samples;
            int n = S.Length;
            const int reach = 5;
            var off = new double[n];
            for (int it = 0; it < 900; it++)
            {
                for (int i = 0; i < n; i++)
                {
                    int ia = Main.Idx(i - reach), ib = Main.Idx(i + reach);
                    ref var s = ref S[i];
                    ref var a = ref S[ia];
                    ref var b = ref S[ib];
                    double mx = (a.X + a.Rx * off[ia] + b.X + b.Rx * off[ib]) / 2;
                    double mz = (a.Z + a.Rz * off[ia] + b.Z + b.Rz * off[ib]) / 2;
                    double want = (mx - s.X) * s.Rx + (mz - s.Z) * s.Rz, lim = s.Hw - 3;
                    off[i] = M.Clamp(M.Lerp(off[i], want, 0.5), -lim, lim);
                }
            }
            return off;
        }
    }
}
