using UnityEngine;

namespace SplitRush
{
    /// <summary>Loads the textures and tells every shader the time, where the player is and where the camera is.</summary>
    [ExecuteAlways]
    [DefaultExecutionOrder(-100)]
    public sealed class Look : MonoBehaviour
    {
        /// <summary>Pixels along each side of one texture, how many surfaces there are, and how many pictures of leaves.</summary>
        private const int Tile = 512, Layers = 15, Cards = 4;

        private static readonly int SkinId = Shader.PropertyToID("_RushSkin"), SlopeId = Shader.PropertyToID("_RushSlope"), CardsId = Shader.PropertyToID("_RushCards"), TimeId = Shader.PropertyToID("_RushTime"), PlayerId = Shader.PropertyToID("_RushPlayer");
        private static readonly int EyeId = Shader.PropertyToID("_RushEye"), DetailId = Shader.PropertyToID("_RushDetail");
        private static readonly int NoiseId = Shader.PropertyToID("_RushNoise"), CloudsId = Shader.PropertyToID("_RushClouds"), GlowAtId = Shader.PropertyToID("_RushGlowAt"), GlowTintId = Shader.PropertyToID("_RushGlowTint");
        private static readonly int MadeId = Shader.PropertyToID("_RushMade"), ShineId = Shader.PropertyToID("_RushShine");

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

        private Texture2DArray skin, slope, cards;
        private Texture2D noise;

        private void OnEnable()
        {
            var surfaces = Pair("Surfaces", "Heights", Layers);
            skin = Stack("Surfaces", surfaces, Layers, TextureWrapMode.Repeat);
            slope = Stack("Slopes", Slopes(surfaces), Layers, TextureWrapMode.Repeat);
            cards = Stack("Leaves", Pair("Leaves", "LeafEdges", Cards), Cards, TextureWrapMode.Clamp);
            noise = Noise.Make();
            Shader.SetGlobalTexture(SkinId, skin);
            Shader.SetGlobalTexture(SlopeId, slope);
            Shader.SetGlobalTexture(CardsId, cards);
            Shader.SetGlobalTexture(NoiseId, noise);
            Shader.SetGlobalFloat(CloudsId, 1);
            Shader.SetGlobalVectorArray(MadeId, Kinds.Made);
            Shader.SetGlobalVectorArray(ShineId, Kinds.Shine);
            Player = new Vector3(0, -999, 0);
        }

        private void OnDisable()
        {
            foreach (var t in new Texture[] { skin, slope, cards, noise })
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
        /// Two tall pictures with one square per surface, from the top down. The brightness of the second goes next to the
        /// colours of the first, so one lookup gets both.
        /// </summary>
        private static Color32[] Pair(string colours, string alphas, int layers)
        {
            Color32[] colour = Picture(colours), alpha = Picture(alphas), all = new Color32[colour.Length];
            int rows = layers * Tile;
            for (int y = 0; y < rows; y++)
            {
                // Unity reads pictures from the bottom up.
                int from = (rows - 1 - y) * Tile, to = y * Tile;
                for (int x = 0; x < Tile; x++)
                {
                    var c = colour[from + x];
                    c.a = alpha[from + x].r;
                    all[to + x] = c;
                }
            }
            return all;
        }

        /// <summary>Works out slopes, gloss and shade from the heights next to the colours, as in src/render/surfaces.ts.</summary>
        private static Color32[] Slopes(Color32[] skin)
        {
            const int mask = Tile - 1;
            var all = new Color32[skin.Length];
            var h = new int[Tile * Tile];
            for (int start = 0; start < skin.Length; start += h.Length)
            {
                for (int i = 0; i < h.Length; i++) h[i] = skin[start + i].a;
                for (int y = 0; y < Tile; y++)
                {
                    int row = y * Tile, up = (y - 1 & mask) * Tile, down = (y + 1 & mask) * Tile;
                    int up5 = (y - 5 & mask) * Tile, down5 = (y + 5 & mask) * Tile, up11 = (y - 11 & mask) * Tile, down11 = (y + 11 & mask) * Tile;
                    for (int x = 0; x < Tile; x++)
                    {
                        int here = h[row + x], left = x - 1 & mask, right = x + 1 & mask, left11 = x - 11 & mask, right11 = x + 11 & mask;
                        int a = h[up + left], b = h[up + right], c = h[down + left], d = h[down + right];
                        float dx = h[row + left] - h[row + right] + (a - b + c - d) * 0.5f, dy = h[up + x] - h[down + x] + (a - c + b - d) * 0.5f;
                        // Lower than its surroundings means shaded and dusty.
                        int around = h[row + (x - 5 & mask)] + h[row + (x + 5 & mask)] + h[up5 + x] + h[down5 + x] + h[up11 + left11] + h[down11 + right11] + h[down11 + left11] + h[up11 + right11];
                        float dip = Mathf.Max(0, around * 0.125f - here);
                        all[start + row + x] = new Color32((byte)Mathf.Clamp(128 + dx, 0, 255), (byte)Mathf.Clamp(128 + dy, 0, 255), (byte)Mathf.Clamp(128 + (128 - here) * 0.4f + dip * 0.5f, 0, 255), (byte)Mathf.Max(60, 255 - dip * 2.2f));
                    }
                }
            }
            return all;
        }

        private static Texture2DArray Stack(string name, Color32[] all, int layers, TextureWrapMode wrap)
        {
            var array = new Texture2DArray(Tile, Tile, layers, TextureFormat.RGBA32, true, true)
            {
                name = name, wrapMode = wrap, filterMode = FilterMode.Trilinear, anisoLevel = 4, hideFlags = HideFlags.DontSave,
            };
            for (int n = 0; n < layers; n++) array.SetPixelData(all, 0, n, n * Tile * Tile);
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
