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

        /// <summary>Seconds, standing still while the game is paused.</summary>
        public static float Clock { get; private set; }
        public static Vector3 Player = new Vector3(0, -999, 0);
        /// <summary>Scales every drawing distance: 1 on high quality, less on low.</summary>
        public static float Detail = 1;

        private Texture2DArray paint;

        private void OnEnable()
        {
            paint = LoadPaint();
            Shader.SetGlobalTexture(PaintId, paint);
            Player = new Vector3(0, -999, 0);
        }

        private void OnDisable()
        {
            if (Application.isPlaying) Destroy(paint);
            else DestroyImmediate(paint);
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
