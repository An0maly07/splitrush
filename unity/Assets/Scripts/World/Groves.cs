using System;
using UnityEngine;
using UnityEngine.Rendering;

namespace SplitRush
{
    /// <summary>
    /// Draws everything that stands on the island in many copies: trees, houses, posts, crowds and clouds. Copies are
    /// grouped by area, so only the areas in sight are drawn.
    /// </summary>
    [ExecuteAlways]
    public sealed class Groves : MonoBehaviour
    {
        [Serializable]
        public struct Grove
        {
            public Mesh mesh;
            public Material material;
            /// <summary>Which copies belong to this area.</summary>
            public int start, count;
            /// <summary>Not drawn further away than this. Zero for no limit.</summary>
            public float reach;
            public bool shadow;
            public Bounds bounds;
        }

        /// <summary>The most copies Unity takes in one go.</summary>
        public const int Most = 1023;

        public Grove[] groves = Array.Empty<Grove>();
        [HideInInspector] public Vector3[] places = Array.Empty<Vector3>();
        [HideInInspector] public Quaternion[] turns = Array.Empty<Quaternion>();
        [HideInInspector] public float[] sizes = Array.Empty<float>();
        private Matrix4x4[] copies;
        private readonly Plane[] view = new Plane[6];
        /// <summary>Things this close still throw a shadow into the picture from outside it.</summary>
        private const float ShadowReach = 90;

        private void OnEnable()
        {
            copies = new Matrix4x4[places.Length];
            for (int i = 0; i < copies.Length; i++) copies[i] = Matrix4x4.TRS(places[i], turns[i], Vector3.one * sizes[i]);
        }

        private void LateUpdate()
        {
            var cam = Camera.main;
            if (!cam || copies == null) return;
            var eye = cam.transform.position;
            GeometryUtility.CalculateFrustumPlanes(cam, view);
            bool all = !Application.isPlaying;
            foreach (var g in groves)
            {
                float away = Vector3.Distance(eye, g.bounds.center) - g.bounds.extents.magnitude;
                if (!all && g.reach > 0 && away > g.reach * Look.Detail) continue;
                // Handing Unity a group costs time even if it then skips it, so skip what is out of sight first.
                if (!all && (away > ShadowReach || !g.shadow) && !GeometryUtility.TestPlanesAABB(view, g.bounds)) continue;
                Draw(g.mesh, g.material, copies, g.start, g.count, g.bounds, g.shadow);
            }
        }

        public static void Draw(Mesh mesh, Material material, Matrix4x4[] copies, int start, int count, Bounds bounds, bool shadow)
        {
            var how = new RenderParams(material) { worldBounds = bounds, shadowCastingMode = shadow ? ShadowCastingMode.On : ShadowCastingMode.Off, receiveShadows = true };
            for (int end = start + count; start < end; start += Most) Graphics.RenderMeshInstanced(how, mesh, 0, copies, Mathf.Min(Most, end - start), start);
        }
    }
}
