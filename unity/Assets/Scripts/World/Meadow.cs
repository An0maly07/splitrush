using System;
using SplitRush.Sim;
using UnityEngine;

namespace SplitRush
{
    /// <summary>Grass, flowers and toadstools that carpet the ground around you, wherever you drive.</summary>
    public sealed class Meadow : MonoBehaviour
    {
        /// <summary>One kind of small plant: a fixed number of copies that keep themselves around the camera.</summary>
        [Serializable]
        public sealed class Patch
        {
            public Mesh mesh;
            public Material material;
            public int count;
            /// <summary>Metres across the square of ground it covers, smallest and largest size, and how patchy it grows.</summary>
            public float span, small, large, clump;
            [NonSerialized] public float[] home;
            [NonSerialized] public Vector2[] at;
            [NonSerialized] public Matrix4x4[] copies;
        }

        public Patch[] patches = Array.Empty<Patch>();
        private Track track;

        public void Grow(Track on)
        {
            track = on;
            var rng = new Rng(77);
            foreach (var p in patches)
            {
                p.home = new float[p.count * 4];
                p.at = new Vector2[p.count];
                p.copies = new Matrix4x4[p.count];
                for (int i = 0; i < p.home.Length; i++) p.home[i] = (float)rng.Next();
                Array.Fill(p.at, new Vector2(1e9f, 1e9f));
            }
        }

        /// <summary>Moves the copies left behind to the front, each onto its own fixed spot in the world, and draws them.</summary>
        public void Follow(Vector3 eye)
        {
            var land = track.Land;
            float detail = Look.Detail;
            foreach (var p in patches)
            {
                double span = p.span * detail, ex = -eye.x, ez = eye.z;
                // On low quality the carpet is smaller, but just as thick.
                int count = Mathf.FloorToInt(p.count * Mathf.Min(1, detail * detail));
                for (int i = 0; i < count; i++)
                {
                    float a = p.home[i * 4], b = p.home[i * 4 + 1], c = p.home[i * 4 + 2], d = p.home[i * 4 + 3];
                    double x = ex - span / 2 + M.Mod(a * span - ex + span / 2, span), z = ez - span / 2 + M.Mod(b * span - ez + span / 2, span);
                    if (Math.Abs(x - p.at[i].x) < 0.5 && Math.Abs(z - p.at[i].y) < 0.5) continue;
                    p.at[i] = new Vector2((float)x, (float)z);
                    double gap = land.Read(land.Gap, x, z), h = land.Read(land.H, x, z);
                    double patchy = Math.Sin(x * 0.07 + c) + Math.Cos(z * 0.083);
                    bool grows = gap > 2 && h < 88 && patchy > p.clump && land.Read(land.Trail, x, z) > 0.5 && land.Read(land.Rim, x, z) - h < 1
                        && land.Water(x, z, h - 0.5) == null && !land.Bridged(x, z, 3);
                    if (!grows)
                    {
                        p.copies[i] = Matrix4x4.TRS(Flip.Point(x, h, z), Quaternion.identity, Vector3.zero);
                        continue;
                    }
                    int near = gap < Land.Verge + 1 ? land.RoadNear(x, z) : -1;
                    double y = near >= 0 ? track.Locate(x, z, near).Y : h;
                    p.copies[i] = Matrix4x4.TRS(Flip.Point(x, y - 0.06, z), Flip.Yaw(c * 6.28), Vector3.one * Mathf.Lerp(p.small, p.large, d));
                }
                Groves.Draw(p.mesh, p.material, p.copies, 0, count, new Bounds(eye, new Vector3(p.span, 300, p.span)), false);
            }
        }
    }
}
