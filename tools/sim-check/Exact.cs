using System;

namespace SplitRush.Sim
{
    /// <summary>The same plain sin, exp and so on as exact.mjs.</summary>
    public static partial class M
    {
        private const double Half = Math.PI / 2, Ln2 = 0.6931471805599453;

        public static double Sin(double x)
        {
            double k = Math.Floor(x / Half + 0.5), r = x - k * Half, r2 = r * r;
            int q = (int)((k % 4 + 4) % 4);
            double t = q % 2 != 0 ? 1 : r, sum = t;
            for (int n = q % 2 != 0 ? 1 : 2; n < 20; n += 2) { t = -t * r2 / (n * (n + 1)); sum += t; }
            return q < 2 ? sum : -sum;
        }

        public static double Cos(double x) => Sin(x + Half);

        public static double Exp(double x)
        {
            double k = Math.Floor(x / Ln2 + 0.5), r = x - k * Ln2, t = 1, sum = 1;
            for (int n = 1; n < 16; n++) { t = t * r / n; sum += t; }
            for (int i = 0; i < k; i++) sum *= 2;
            for (int i = 0; i > k; i--) sum /= 2;
            return sum;
        }

        private static double Log(double x)
        {
            int e = 0;
            while (x > 1.5) { x /= 2; e++; }
            while (x < 0.75) { x *= 2; e--; }
            double s = (x - 1) / (x + 1), s2 = s * s, t = s, sum = 0;
            for (int n = 1; n < 40; n += 2) { sum += t / n; t *= s2; }
            return 2 * sum + e * Ln2;
        }

        private static double Atan(double x)
        {
            for (int i = 0; i < 3; i++) x = x / (1 + Math.Sqrt(1 + x * x));
            double x2 = x * x, t = x, sum = 0;
            for (int n = 1; n < 40; n += 2) { sum += t / n; t = -t * x2; }
            return sum * 8;
        }

        public static double Pow(double a, double b) => b == 2 ? a * a : b == 3 ? a * a * a : a == 0 ? 0 : Exp(b * Log(a));

        public static double Atan2(double y, double x)
        {
            if (x == 0 && y == 0) return 0;
            if (Math.Abs(x) >= Math.Abs(y)) return x > 0 ? Atan(y / x) : Atan(y / x) + (y >= 0 ? Math.PI : -Math.PI);
            return (y > 0 ? Half : -Half) - Atan(x / y);
        }
    }
}
