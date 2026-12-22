using System.Collections.Generic;
using UnityEngine;
using UnityEngine.Rendering;

namespace SplitRush
{
    /// <summary>Sparks, smoke, spray and confetti: one pool of flat round or star-shaped puffs, drawn as a single mesh.</summary>
    public sealed class Puffs : MonoBehaviour
    {
        private const int Most = 900;

        private struct Puff
        {
            public Vector3 at, speed;
            public Color32 tint;
            public float size, grow, gravity, life, span, star;
        }

        public Material material;
        private readonly Puff[] puffs = new Puff[Most];
        private readonly Vector3[] centres = new Vector3[Most * 4], looks = new Vector3[Most * 4];
        private readonly Color32[] tints = new Color32[Most * 4];
        private Mesh mesh;
        private int next;

        private void Awake()
        {
            mesh = new Mesh { name = "Puffs" };
            mesh.MarkDynamic();
            var corners = new Vector2[Most * 4];
            var triangles = new int[Most * 6];
            for (int i = 0; i < Most; i++)
            {
                int v = i * 4, t = i * 6;
                corners[v] = new Vector2(-0.5f, -0.5f);
                corners[v + 1] = new Vector2(0.5f, -0.5f);
                corners[v + 2] = new Vector2(0.5f, 0.5f);
                corners[v + 3] = new Vector2(-0.5f, 0.5f);
                triangles[t] = triangles[t + 3] = v;
                triangles[t + 1] = v + 1;
                triangles[t + 2] = triangles[t + 4] = v + 2;
                triangles[t + 5] = v + 3;
            }
            mesh.vertices = centres;
            mesh.uv = corners;
            mesh.triangles = triangles;
            mesh.bounds = new Bounds(Vector3.zero, Vector3.one * 1e5f);
        }

        private void OnDestroy() => Destroy(mesh);

        public void Emit(Vector3 at, Vector3 speed, Color tint, float size, float life, float gravity = 0, float grow = 0, bool star = false)
        {
            puffs[next] = new Puff { at = at, speed = speed, tint = tint, size = size, life = life, span = life, gravity = gravity, grow = grow, star = star ? 1 : 0 };
            next = (next + 1) % Most;
        }

        public void Burst(Vector3 at, int n, IReadOnlyList<Color> tints, float speed, float size, float life, float gravity = 0, bool star = false, float up = 0)
        {
            for (int i = 0; i < n; i++)
            {
                float a = Random.value * 6.283f, u = Random.value, v = speed * (0.5f + Random.value * 0.5f), flat = v * (1 - u * 0.5f);
                Emit(at, new Vector3(Mathf.Cos(a) * flat, v * u + up, Mathf.Sin(a) * flat), tints[i % tints.Count], size * (0.7f + Random.value * 0.6f), life * (0.7f + Random.value * 0.6f), gravity, 0, star);
            }
        }

        public void Clear() => System.Array.Clear(puffs, 0, Most);

        /// <summary>Moves every puff and draws them. Call once a frame.</summary>
        public void Step(float dt)
        {
            for (int i = 0; i < Most; i++)
            {
                ref var p = ref puffs[i];
                var look = Vector3.zero;
                if (p.life > 0)
                {
                    p.life -= dt;
                    float t = Mathf.Max(0, p.life / p.span);
                    p.speed.y -= p.gravity * dt;
                    p.at += p.speed * dt;
                    if (t > 0) look = new Vector3(p.size * (p.grow > 0 ? 1 + p.grow * (1 - t) : 0.35f + 0.65f * t), t, p.star);
                }
                for (int v = i * 4; v < i * 4 + 4; v++) { centres[v] = p.at; tints[v] = p.tint; looks[v] = look; }
            }
            mesh.SetVertices(centres, 0, centres.Length, MeshUpdateFlags.DontRecalculateBounds);
            mesh.SetColors(tints);
            mesh.SetUVs(1, looks);
            Graphics.RenderMesh(new RenderParams(material) { worldBounds = mesh.bounds, shadowCastingMode = ShadowCastingMode.Off }, mesh, 0, Matrix4x4.identity);
        }
    }
}
