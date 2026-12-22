using System;

namespace SplitRush.Sim
{
    /// <summary>
    /// Maths shared by the race rules. Everything is in doubles, so a race plays out the same here as in the
    /// browser version. The check in tools/sim-check swaps in its own sin, exp and so on to compare the two exactly.
    /// </summary>
    public static partial class M
    {
        public const double Pi = Math.PI, Tau = Math.PI * 2;

#if !SIM_CHECK
        public static double Sin(double a) => Math.Sin(a);
        public static double Cos(double a) => Math.Cos(a);
        public static double Atan2(double y, double x) => Math.Atan2(y, x);
        public static double Exp(double a) => Math.Exp(a);
        public static double Pow(double a, double b) => Math.Pow(a, b);
#endif

        public static double Clamp(double v, double lo, double hi) => v < lo ? lo : v > hi ? hi : v;
        public static int Clamp(int v, int lo, int hi) => v < lo ? lo : v > hi ? hi : v;
        public static double Lerp(double a, double b, double t) => a + (b - a) * t;
        public static double Smooth(double a, double b, double v)
        {
            double t = Clamp((v - a) / (b - a), 0, 1);
            return t * t * (3 - 2 * t);
        }

        /// <summary>Frame-rate independent approach factor.</summary>
        public static double Damp(double rate, double dt) => 1 - Exp(-rate * dt);

        /// <summary>Smallest signed difference a - b, in (-PI, PI].</summary>
        public static double AngDiff(double a, double b)
        {
            double d = (a - b) % Tau;
            if (d > Pi) d -= Tau;
            if (d <= -Pi) d += Tau;
            return d;
        }

        public static double Mod(double a, double n) => (a % n + n) % n;
        public static int Mod(int a, int n) => (a % n + n) % n;
        public static double Hypot(double a, double b) => Math.Sqrt(a * a + b * b);
        public static double Sq(double a) => a * a;
        public static double Cube(double a) => a * a * a;
        /// <summary>Halves round up, also below zero.</summary>
        public static int Round(double a) => (int)Math.Floor(a + 0.5);
        public static int Floor(double a) => (int)Math.Floor(a);
        public static int Ceil(double a) => (int)Math.Ceiling(a);
    }

    /// <summary>Small seeded generator, so a race can be replayed exactly from its seed.</summary>
    public sealed class Rng
    {
        private uint a;

        public Rng(int seed) => a = unchecked((uint)seed);

        public double Next()
        {
            unchecked
            {
                a += 0x6d2b79f5;
                uint t = (a ^ (a >> 15)) * (1 | a);
                t = (t + (t ^ (t >> 7)) * (61 | t)) ^ t;
                return (t ^ (t >> 14)) / 4294967296.0;
            }
        }

        public double Range(double lo, double hi) => lo + (hi - lo) * Next();
    }
}
