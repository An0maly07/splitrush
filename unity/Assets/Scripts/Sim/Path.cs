using System;
using System.Collections.Generic;

namespace SplitRush.Sim
{
    public readonly struct Point3
    {
        public readonly double X, Y, Z;
        public Point3(double x, double y, double z) { X = x; Y = y; Z = z; }
        public static Point3 Lerp(in Point3 a, in Point3 b, double t) => new Point3(M.Lerp(a.X, b.X, t), M.Lerp(a.Y, b.Y, t), M.Lerp(a.Z, b.Z, t));
    }

    public struct Sample
    {
        public double X, Y, Z;
        /// <summary>Unit tangent and unit right vector on the ground plane.</summary>
        public double Tx, Tz, Rx, Rz;
        /// <summary>Signed curvature in 1/m. Positive bends right.</summary>
        public double K;
        /// <summary>Half width of the road, and grass width on the left and right.</summary>
        public double Hw, Gl, Gr;
    }

    /// <summary>A smooth path through control points, resampled at an even spacing.</summary>
    public sealed class Path
    {
        public readonly Sample[] Samples;
        public readonly double Length, Step;
        public readonly bool Closed;

        public Path(IReadOnlyList<Point3> points, bool closed, double spacing, double halfWidth, double grass)
        {
            Closed = closed;
            var first = Resample(CatmullRom(points, closed), closed, spacing, out _, out _);
            var pts = Resample(closed ? Relax(first, 70) : first, closed, spacing, out Length, out Step);
            int n = pts.Count;
            Samples = new Sample[n];
            for (int i = 0; i < n; i++)
                Samples[i] = new Sample { X = pts[i].X, Y = pts[i].Y, Z = pts[i].Z, Tz = 1, Rx = -1, Hw = halfWidth, Gl = grass, Gr = grass };
            var S = Samples;
            for (int i = 0; i < n; i++)
            {
                ref var a = ref S[Idx(i - 1)];
                ref var b = ref S[Idx(i + 1)];
                double len = M.Hypot(b.X - a.X, b.Z - a.Z);
                if (len == 0) len = 1;
                S[i].Tx = (b.X - a.X) / len;
                S[i].Tz = (b.Z - a.Z) / len;
                S[i].Rx = -S[i].Tz;
                S[i].Rz = S[i].Tx;
            }
            const int w = 3;
            for (int i = 0; i < n; i++)
            {
                ref var a = ref S[Idx(i - w)];
                ref var b = ref S[Idx(i + w)];
                S[i].K = (a.Tz * -b.Tx + a.Tx * b.Tz) / (2 * w * Step);
            }
            // Keep the inside of tight bends from folding over itself.
            for (int i = 0; i < n; i++)
            {
                ref var s = ref S[i];
                if (Math.Abs(s.K) < 1e-4) continue;
                double room = Math.Max(1.5, 1 / Math.Abs(s.K) - s.Hw - 3);
                if (s.K > 0) s.Gr = Math.Min(s.Gr, room);
                else s.Gl = Math.Min(s.Gl, room);
            }
        }

        public int Idx(int i) => Closed ? M.Mod(i, Samples.Length) : M.Clamp(i, 0, Samples.Length - 1);

        /// <summary>Interpolated sample at distance s along the path.</summary>
        public Sample At(double s)
        {
            double f = s / Step;
            int i = M.Floor(f);
            ref var a = ref Samples[Idx(i)];
            ref var b = ref Samples[Idx(i + 1)];
            double t = Closed ? f - i : M.Clamp(f - i, 0, 1);
            double tx = M.Lerp(a.Tx, b.Tx, t), tz = M.Lerp(a.Tz, b.Tz, t);
            double l = M.Hypot(tx, tz);
            if (l == 0) l = 1;
            return new Sample
            {
                X = M.Lerp(a.X, b.X, t), Y = M.Lerp(a.Y, b.Y, t), Z = M.Lerp(a.Z, b.Z, t),
                Tx = tx / l, Tz = tz / l, Rx = -tz / l, Rz = tx / l,
                K = M.Lerp(a.K, b.K, t), Hw = M.Lerp(a.Hw, b.Hw, t), Gl = M.Lerp(a.Gl, b.Gl, t), Gr = M.Lerp(a.Gr, b.Gr, t),
            };
        }

        /// <summary>
        /// Distance along (s) and signed offset to the right (l) of a point. With a hint, only samples near that
        /// index are searched.
        /// </summary>
        public (double s, double l, int i) Project(double x, double z, int hint = -1, int window = 14)
        {
            int n = Samples.Length, bi = 0;
            double best = double.PositiveInfinity;
            int from = hint < 0 ? 0 : hint - window, to = hint < 0 ? n - 1 : hint + window;
            for (int q = from; q <= to; q++)
            {
                if (!Closed && (q < 0 || q >= n)) continue;
                int i = Idx(q);
                ref var c = ref Samples[i];
                double d = M.Sq(c.X - x) + M.Sq(c.Z - z);
                if (d < best) { best = d; bi = i; }
            }
            ref var a = ref Samples[bi];
            double ds = M.Clamp((x - a.X) * a.Tx + (z - a.Z) * a.Tz, -Step, Step);
            double s = bi * Step + ds;
            if (Closed) s = M.Mod(s, Length);
            var p = At(s);
            return (s, (x - p.X) * p.Rx + (z - p.Z) * p.Rz, bi);
        }

        private static List<Point3> CatmullRom(IReadOnlyList<Point3> P, bool closed)
        {
            int n = P.Count;
            var o = new List<Point3>(n * 40 + 1);
            Point3 Get(int i)
            {
                if (closed) return P[M.Mod(i, n)];
                if (i < 0) return new Point3(2 * P[0].X - P[1].X, P[0].Y, 2 * P[0].Z - P[1].Z);
                if (i >= n) return new Point3(2 * P[n - 1].X - P[n - 2].X, P[n - 1].Y, 2 * P[n - 1].Z - P[n - 2].Z);
                return P[i];
            }
            static Point3 Mix(in Point3 a, in Point3 b, double t, double ta, double tb) => Point3.Lerp(a, b, (t - ta) / (tb - ta));
            static double D(in Point3 a, in Point3 b) => Math.Max(1e-3, Math.Sqrt(M.Hypot(a.X - b.X, a.Z - b.Z)));
            const int steps = 40;
            for (int i = 0; i < (closed ? n : n - 1); i++)
            {
                Point3 p0 = Get(i - 1), p1 = Get(i), p2 = Get(i + 1), p3 = Get(i + 2);
                double t0 = 0, t1 = t0 + D(p0, p1), t2 = t1 + D(p1, p2), t3 = t2 + D(p2, p3);
                for (int j = 0; j < steps; j++)
                {
                    double t = M.Lerp(t1, t2, (double)j / steps);
                    Point3 a1 = Mix(p0, p1, t, t0, t1), a2 = Mix(p1, p2, t, t1, t2), a3 = Mix(p2, p3, t, t2, t3);
                    Point3 b1 = Mix(a1, a2, t, t0, t2), b2 = Mix(a2, a3, t, t1, t3);
                    o.Add(Mix(b1, b2, t, t1, t2));
                }
            }
            if (!closed) o.Add(P[n - 1]);
            return o;
        }

        /// <summary>Even spacing along a polyline.</summary>
        private static List<Point3> Resample(List<Point3> raw, bool closed, double spacing, out double length, out double step)
        {
            var P = raw;
            if (closed) P = new List<Point3>(raw) { raw[0] };
            var cum = new double[P.Count];
            for (int i = 1; i < P.Count; i++) cum[i] = cum[i - 1] + M.Hypot(P[i].X - P[i - 1].X, P[i].Z - P[i - 1].Z);
            length = cum[cum.Length - 1];
            int count = M.Round(length / spacing);
            step = length / count;
            var points = new List<Point3>(count + 1);
            for (int i = 0, j = 0; i < (closed ? count : count + 1); i++)
            {
                double d = Math.Min(i * step, length);
                while (j < cum.Length - 2 && cum[j + 1] < d) j++;
                double w = cum[j + 1] - cum[j];
                points.Add(Point3.Lerp(P[j], P[j + 1], (d - cum[j]) / (w == 0 ? 1 : w)));
            }
            return points;
        }

        /// <summary>Rounds off sharp spots so every bend has an even, readable curve.</summary>
        private static List<Point3> Relax(List<Point3> P, int passes)
        {
            int n = P.Count;
            Point3[] cur = P.ToArray(), next = new Point3[n];
            for (int q = 0; q < passes; q++)
            {
                for (int i = 0; i < n; i++)
                {
                    Point3 p = cur[i], a = cur[(i + n - 1) % n], b = cur[(i + 1) % n];
                    next[i] = new Point3(p.X / 2 + (a.X + b.X) / 4, p.Y / 2 + (a.Y + b.Y) / 4, p.Z / 2 + (a.Z + b.Z) / 4);
                }
                (cur, next) = (next, cur);
            }
            return new List<Point3>(cur);
        }
    }
}
