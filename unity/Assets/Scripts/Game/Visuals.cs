using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace SplitRush
{
    public enum Quality { Low, Medium, High, Ultra }
    public enum Sharpness { Auto, Soft, Full }
    public enum Distance { Near, Normal, Far }

    /// <summary>
    /// The graphics choices, remembered between visits. Shadows, smooth edges and the glow come from the settings that
    /// Builder.cs makes for each quality level. The rest is switched here.
    /// </summary>
    public sealed class Visuals
    {
        private const float Least = 0.6f;
        private static readonly float[] Reach = { 0.6f, 1, 1.5f };

        public Quality Level { get; private set; }
        public Sharpness Sharp { get; private set; }
        public Distance View { get; private set; }
        public bool Glow { get; private set; }
        /// <summary>Soft shade where things meet, on High and Ultra.</summary>
        public bool Shade { get; private set; }
        /// <summary>Blurs what is far away on the menu, on High and Ultra.</summary>
        public bool Blur { get; private set; }
        public bool Counter { get; private set; }
        /// <summary>Share of full sharpness in use, from 0 to 1.</summary>
        public float Scale { get; private set; } = 1;
        public bool Rich => Level >= Quality.High;

        private readonly UniversalAdditionalCameraData lens;
        private readonly Bloom bloom;
        private readonly DepthOfField depth;
        private readonly ScreenSpaceAmbientOcclusionVolumeOverride corners;
        private bool picked, posing;

        public Visuals(Camera cam, Volume effects)
        {
            lens = cam.GetUniversalAdditionalCameraData();
            var all = effects.profile;
            all.TryGet(out bloom);
            all.TryGet(out depth);
            all.TryGet(out corners);
            picked = PlayerPrefs.HasKey("quality");
            Level = (Quality)Mathf.Clamp(PlayerPrefs.GetInt("quality", (int)(Application.isMobilePlatform ? Quality.Low : Quality.High)), 0, 3);
            Sharp = (Sharpness)Mathf.Clamp(PlayerPrefs.GetInt("sharpness"), 0, 2);
            View = (Distance)Mathf.Clamp(PlayerPrefs.GetInt("distance", (int)(Application.isMobilePlatform ? Distance.Near : Distance.Normal)), 0, 2);
            Glow = PlayerPrefs.GetInt("glow", 1) > 0;
            Shade = PlayerPrefs.GetInt("shade", 1) > 0;
            Blur = PlayerPrefs.GetInt("blur", 1) > 0;
            Counter = PlayerPrefs.GetInt("counter") > 0;
            Apply();
        }

        // ---- Choosing ----

        public void Pick(Quality q)
        {
            Level = q;
            picked = true;
            Remember("quality", (int)q);
        }

        public void Pick(Sharpness s)
        {
            Sharp = s;
            Remember("sharpness", (int)s);
        }

        public void Pick(Distance d)
        {
            View = d;
            Remember("distance", (int)d);
        }

        public void SwitchGlow() => Remember("glow", (Glow = !Glow) ? 1 : 0);
        public void SwitchShade() => Remember("shade", (Shade = !Shade) ? 1 : 0);
        public void SwitchBlur() => Remember("blur", (Blur = !Blur) ? 1 : 0);
        public void SwitchCounter() => Remember("counter", (Counter = !Counter) ? 1 : 0);

        private void Remember(string key, int value)
        {
            PlayerPrefs.SetInt(key, value);
            // A new choice starts from full sharpness again.
            Scale = Sharp == Sharpness.Soft ? 0.75f : 1;
            Apply();
        }

        // ---- Using it ----

        private void Apply()
        {
            if (QualitySettings.GetQualityLevel() != (int)Level) QualitySettings.SetQualityLevel((int)Level, true);
            var urp = UniversalRenderPipeline.asset;
            urp.renderScale = Scale;
            Look.Detail = Reach[(int)View];
            // Shadows can fall into the picture from a little outside it.
            Look.ShadowReach = urp.shadowDistance + 20;
            lens.renderPostProcessing = Level > Quality.Low;
            KartView.Rich = Level > Quality.Low;
            bloom.active = Glow;
            corners.active = Rich && Shade;
            depth.active = Rich && Blur && posing;
        }

        /// <summary>Whether the camera is posing the kart on the menu, where the background may blur.</summary>
        public void Pose(bool on)
        {
            if (on == posing) return;
            posing = on;
            depth.active = Rich && Blur && on;
        }

        /// <summary>
        /// For machines that cannot keep up: a little less sharp first, then a lower level if the player never picked one,
        /// then blurrier and nearer still.
        /// </summary>
        public void Lower()
        {
            bool auto = Sharp == Sharpness.Auto;
            if (auto && Scale > 0.8f) Scale *= 0.88f;
            else if (!picked && Level > Quality.Low) { Level--; Scale = auto ? 1 : Scale; }
            else if (auto && Scale > Least) Scale = Mathf.Max(Least, Scale * 0.88f);
            else if (!picked && View > Distance.Near) View--;
            else return;
            Apply();
        }
    }
}
