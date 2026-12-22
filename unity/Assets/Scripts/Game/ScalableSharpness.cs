using UnityEngine;
using UnityEngine.Rendering.Universal;

namespace SplitRush
{
    /// <summary>Draws the 3D picture at a lower resolution and scales it up, to keep slower machines smooth.</summary>
    public static class ScalableSharpness
    {
        private const float Least = 0.6f;

        /// <summary>Share of full sharpness in use, from 0 to 1.</summary>
        public static float Now => UniversalRenderPipeline.asset ? UniversalRenderPipeline.asset.renderScale : 1;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        private static void Reset() => Set(1);

        /// <summary>False once it cannot go any lower.</summary>
        public static bool Lower()
        {
            var urp = UniversalRenderPipeline.asset;
            if (!urp || urp.renderScale <= Least) return false;
            Set(Mathf.Max(Least, urp.renderScale * 0.84f));
            return true;
        }

        private static void Set(float scale)
        {
            if (UniversalRenderPipeline.asset) UniversalRenderPipeline.asset.renderScale = scale;
        }
    }
}
