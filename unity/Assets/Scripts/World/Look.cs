using UnityEngine;

namespace SplitRush
{
    /// <summary>Loads the hand-painted textures and tells every shader the time, where the player is and where the camera is.</summary>
    [ExecuteAlways]
    [DefaultExecutionOrder(-100)]
    public sealed class Look : MonoBehaviour
    {
        /// <summary>Pixels along each side of one painted surface, and how many surfaces there are.</summary>
        private const int Tile = 512, Layers = 14;

        private static readonly int PaintId = Shader.PropertyToID("_Paint"), TimeId = Shader.PropertyToID("_RushTime"), PlayerId = Shader.PropertyToID("_RushPlayer");
        private static readonly int EyeId = Shader.PropertyToID("_RushEye"), DetailId = Shader.PropertyToID("_RushDetail");
        private static readonly int NoiseId = Shader.PropertyToID("_RushNoise"), CloudsId = Shader.PropertyToID("_RushClouds"), GlowAtId = Shader.PropertyToID("_RushGlowAt"), GlowTintId = Shader.PropertyToID("_RushGlowTint");

        /// <summary>Seconds, standing still while the game is paused.</summary>
        public static float Clock { get; private set; }
        public static Vector3 Player = new Vector3(0, -999, 0);
        /// <summary>Scales every drawing distance: 1 on high quality, less on low.</summary>
        public static float Detail = 1;
        /// <summary>Things this close still throw a shadow into the picture from outside it, in metres.</summary>
        public static float ShadowReach = 90;
        /// <summary>The most karts that light up the ground at once.</summary>
        public const int Glows = 4;
        /// <summary>Light from boosts and sparks: place and 1 / reach squared, and colour.</summary>
        public static readonly Vector4[] GlowAt = new Vector4[Glows], GlowTint = new Vector4[Glows];

        private Texture2DArray paint;
        private Texture2D noise;

        private void OnEnable()
        {
            paint = LoadPaint();
            noise = Noise.Make();
            Shader.SetGlobalTexture(PaintId, paint);
            Shader.SetGlobalTexture(NoiseId, noise);
            Shader.SetGlobalFloat(CloudsId, 1);
            Player = new Vector3(0, -999, 0);
        }

        private void OnDisable()
        {
            foreach (var t in new Texture[] { paint, noise })
                if (Application.isPlaying) Destroy(t);
                else DestroyImmediate(t);
        }

        private void Update()
        {
            Clock = Application.isPlaying ? Clock + Time.deltaTime : Time.realtimeSinceStartup;
            Shader.SetGlobalFloat(TimeId, Clock);
        }

        /// <summary>Call once the camera has moved for this frame.</summary>
        public static void Share(Vector3 eye)
        {
            Shader.SetGlobalVector(PlayerId, Player);
            Shader.SetGlobalVector(EyeId, eye);
            Shader.SetGlobalFloat(DetailId, Detail);
            Shader.SetGlobalVectorArray(GlowAtId, GlowAt);
            Shader.SetGlobalVectorArray(GlowTintId, GlowTint);
        }

        /// <summary>
        /// Colour and height arrive as two tall pictures with one square per surface. The height goes next to its colour,
        /// so one lookup gets both.
        /// </summary>
        private static Texture2DArray LoadPaint()
        {
            Color32[] colour = Picture("Paint"), height = Picture("PaintBumps");
            var array = new Texture2DArray(Tile, Tile, Layers, TextureFormat.RGBA32, true, true)
            {
                name = "Paint", wrapMode = TextureWrapMode.Repeat, filterMode = FilterMode.Trilinear, anisoLevel = 4, hideFlags = HideFlags.DontSave,
            };
            var layer = new Color32[Tile * Tile];
            for (int n = 0; n < Layers; n++)
            {
                for (int y = 0; y < Tile; y++)
                {
                    // Unity reads pictures from the bottom up. The surfaces are listed from the top down.
                    int from = (Layers * Tile - 1 - (n * Tile + y)) * Tile;
                    for (int x = 0; x < Tile; x++)
                    {
                        var c = colour[from + x];
                        c.a = height[from + x].r;
                        layer[y * Tile + x] = c;
                    }
                }
                array.SetPixels32(layer, n);
            }
            array.Apply(true, true);
            return array;
        }

        private static Color32[] Picture(string name)
        {
            var file = Resources.Load<TextAsset>(name);
            var t = new Texture2D(2, 2, TextureFormat.RGB24, false, true);
            t.LoadImage(file.bytes);
            var pixels = t.GetPixels32();
            if (Application.isPlaying) Destroy(t);
            else DestroyImmediate(t);
            Resources.UnloadAsset(file);
            return pixels;
        }
    }
}
