using UnityEngine;

namespace SplitRush
{
    /// <summary>One soft, seamless noise picture that clouds, their shadows, water and wind all read from.</summary>
    public static class Noise
    {
        private const int Size = 256;

        /// <summary>Red holds billows, green and blue how steeply they slope, and alpha thin wisps.</summary>
        public static Texture2D Make()
        {
            float[] soft = Layers(5, 5, 11, false), thin = Layers(4, 5, 29, true);
            var pixels = new Color32[Size * Size];
            for (int y = 0; y < Size; y++)
            for (int x = 0; x < Size; x++)
            {
                float At(int a, int b) => soft[(b & Size - 1) * Size + (a & Size - 1)];
                float dx = At(x + 1, y) - At(x - 1, y), dy = At(x, y + 1) - At(x, y - 1);
                pixels[y * Size + x] = new Color(At(x, y), 0.5f + dx * 5, 0.5f + dy * 5, thin[y * Size + x]);
            }
            var t = new Texture2D(Size, Size, TextureFormat.RGBA32, true, true) { name = "Noise", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, hideFlags = HideFlags.DontSave };
            t.SetPixels32(pixels);
            t.Apply(true, true);
            return t;
        }

        /// <summary>Adds up finer and finer noise, then spreads it evenly around a half.</summary>
        private static float[] Layers(int cells, int count, int seed, bool ridges)
        {
            var sum = new float[Size * Size];
            float strength = 1;
            for (int n = 0; n < count; n++, cells *= 2, strength *= 0.5f)
            {
                var slopes = new Vector2[cells * cells];
                var dice = new System.Random(seed + n);
                for (int i = 0; i < slopes.Length; i++)
                {
                    float a = (float)dice.NextDouble() * Mathf.PI * 2;
                    slopes[i] = new Vector2(Mathf.Cos(a), Mathf.Sin(a));
                }
                float Corner(int i, int j, float fx, float fy)
                {
                    var s = slopes[j % cells * cells + i % cells];
                    return s.x * fx + s.y * fy;
                }
                for (int y = 0; y < Size; y++)
                for (int x = 0; x < Size; x++)
                {
                    float u = (float)x * cells / Size, v = (float)y * cells / Size;
                    int i = (int)u, j = (int)v;
                    u -= i;
                    v -= j;
                    float a = u * u * u * (u * (u * 6 - 15) + 10), b = v * v * v * (v * (v * 6 - 15) + 10);
                    float value = Mathf.Lerp(Mathf.Lerp(Corner(i, j, u, v), Corner(i + 1, j, u - 1, v), a), Mathf.Lerp(Corner(i, j + 1, u, v - 1), Corner(i + 1, j + 1, u - 1, v - 1), a), b);
                    sum[y * Size + x] += (ridges ? 0.5f - Mathf.Abs(value) * 2 : value) * strength;
                }
            }
            float mean = 0, spread = 0;
            foreach (float f in sum) mean += f / sum.Length;
            foreach (float f in sum) spread += (f - mean) * (f - mean) / sum.Length;
            spread = Mathf.Sqrt(spread);
            for (int i = 0; i < sum.Length; i++) sum[i] = Mathf.Clamp01(0.5f + (sum[i] - mean) / spread * 0.16f);
            return sum;
        }
    }
}
