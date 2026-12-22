using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;
using UnityEngine.SceneManagement;
using Object = UnityEngine.Object;

namespace SplitRush.Editing
{
    /// <summary>
    /// Puts the project together from the art and sounds in this repository: models, materials, racers, the scene and
    /// the settings. It runs by itself the first time the project is opened. Run it again after a new export.
    /// </summary>
    public static class Builder
    {
        public const string Out = "Assets/Generated";
        public const string ScenePath = Out + "/SpringHollow.unity";
        private const string Art = "Assets/Art/", WebOut = "Builds/Web";
        /// <summary>The small plants around the camera: copies, metres across, smallest, largest, patchiness.</summary>
        private static readonly float[][] Plants =
        {
            new[] { 5200, 110, 0.7f, 1.5f, -1.3f }, new[] { 170, 120, 1, 1.8f, 0.1f }, new[] { 170, 120, 1, 1.8f, 0.1f }, new[] { 170, 120, 1, 1.8f, 0.1f },
            new[] { 36, 190, 0.5f, 1.4f, 0.3f }, new[] { 36, 190, 0.5f, 1.4f, 0.3f },
        };

        [InitializeOnLoadMethod]
        private static void FirstTime()
        {
            if (!Application.isBatchMode && !File.Exists(ScenePath)) EditorApplication.delayCall += Build;
        }

        [MenuItem("Split Rush/Build the scene again")]
        public static void Build()
        {
            if (EditorApplication.isPlayingOrWillChangePlaymode) return;
            var clock = System.Diagnostics.Stopwatch.StartNew();
            try
            {
                EditorUtility.DisplayProgressBar("Split Rush", "Copying the sounds", 0.05f);
                AssetDatabase.DeleteAsset(Out);
                AssetDatabase.CreateFolder("Assets", "Generated");
                CopySounds();
                AssetDatabase.Refresh();
                Settings();
                EditorUtility.DisplayProgressBar("Split Rush", "Building the island", 0.3f);
                var world = new World(Art + "World.bytes");
                var meshes = Meshes(world);
                var materials = world.All.materials.Select(Material).ToArray();
                EditorUtility.DisplayProgressBar("Split Rush", "Building the scene", 0.7f);
                Scene(world, meshes, materials);
                AssetDatabase.SaveAssets();
            }
            finally { EditorUtility.ClearProgressBar(); }
            Debug.Log($"Split Rush: built the scene in {clock.Elapsed.TotalSeconds:0.0} s. Press Play to drive.");
        }

        // ---- Files ----

        private static void CopySounds()
        {
            string repo = Path.GetFullPath(Path.Combine(Application.dataPath, "../.."));
            string[] loops = { "engine-idle", "engine-low", "engine-high", "skid" };
            Copy(Path.Combine(repo, "src/audio/sfx"), Out + "/Sounds", f => !loops.Contains(f));
            Copy(Path.Combine(repo, "public/music"), "Assets/StreamingAssets/music", _ => true);
        }

        private static void Copy(string from, string to, Func<string, bool> wanted)
        {
            Directory.CreateDirectory(to);
            foreach (string f in Directory.GetFiles(from, "*.mp3"))
                if (wanted(Path.GetFileNameWithoutExtension(f))) File.Copy(f, Path.Combine(to, Path.GetFileName(f)), true);
        }

        private static T Load<T>(string path) where T : Object
        {
            var o = AssetDatabase.LoadAssetAtPath<T>(path);
            return o ? o : throw new FileNotFoundException("Missing " + path);
        }

        private static T Save<T>(T o, string file) where T : Object
        {
            AssetDatabase.CreateAsset(o, $"{Out}/{file}");
            return o;
        }

        // ---- Settings ----

        private static void Settings()
        {
            PlayerSettings.colorSpace = ColorSpace.Linear;
            PlayerSettings.runInBackground = false;
            PlayerSettings.SplashScreen.show = false;
            PlayerSettings.WebGL.template = "PROJECT:SplitRush";
            PlayerSettings.WebGL.compressionFormat = WebGLCompressionFormat.Gzip;
            // Works on any web host, even one that does not know about compressed files.
            PlayerSettings.WebGL.decompressionFallback = true;
            PlayerSettings.WebGL.exceptionSupport = WebGLExceptionSupport.None;

            GraphicsSettings.lightsUseLinearIntensity = true;
            var plain = Renderer("Renderer", false);
            var shaded = Renderer("Renderer with soft shade", true);
            var levels = new[]
            {
                Level(Quality.Low, plain, 2, false, 1024, 55, 1),
                Level(Quality.Medium, plain, 4, true, 2048, 80, 1),
                Level(Quality.High, shaded, 4, true, 4096, 170, 2),
                Level(Quality.Ultra, shaded, 4, true, 4096, 300, 4),
            };
            GraphicsSettings.defaultRenderPipeline = levels[(int)Quality.High];

            // One quality level in Unity for each of ours, so that Unity keeps the right parts of every shader.
            var file = new SerializedObject(AssetDatabase.LoadAllAssetsAtPath("ProjectSettings/QualitySettings.asset")[0]);
            var list = file.FindProperty("m_QualitySettings");
            list.arraySize = levels.Length;
            for (int i = 0; i < levels.Length; i++)
            {
                var one = list.GetArrayElementAtIndex(i);
                one.FindPropertyRelative("name").stringValue = ((Quality)i).ToString();
                one.FindPropertyRelative("customRenderPipeline").objectReferenceValue = levels[i];
                one.FindPropertyRelative("vSyncCount").intValue = 1;
                one.FindPropertyRelative("anisotropicTextures").intValue = (int)AnisotropicFiltering.Enable;
                one.FindPropertyRelative("excludedTargetPlatforms").arraySize = 0;
            }
            var defaults = file.FindProperty("m_PerPlatformDefaultQuality");
            for (int i = 0; i < defaults.arraySize; i++) defaults.GetArrayElementAtIndex(i).FindPropertyRelative("second").intValue = (int)Quality.High;
            file.FindProperty("m_CurrentQuality").intValue = (int)Quality.High;
            file.ApplyModifiedPropertiesWithoutUndo();
        }

        private static UniversalRendererData Renderer(string name, bool shade)
        {
            var r = ScriptableObject.CreateInstance<UniversalRendererData>();
            r.postProcessData = Load<PostProcessData>("Packages/com.unity.render-pipelines.universal/Runtime/Data/PostProcessData.asset");
            Save(r, name + ".asset");
            ResourceReloader.ReloadAllNullIn(r, "Packages/com.unity.render-pipelines.universal");
            if (!shade) return r;
            var f = ScriptableObject.CreateInstance<ScreenSpaceAmbientOcclusion>();
            f.name = "Soft shade";
            AssetDatabase.AddObjectToAsset(f, r);
            AssetDatabase.TryGetGUIDAndLocalFileIdentifier(f, out string _, out long id);
            var o = new SerializedObject(r);
            var features = o.FindProperty("m_RendererFeatures");
            features.arraySize = 1;
            features.GetArrayElementAtIndex(0).objectReferenceValue = f;
            var map = o.FindProperty("m_RendererFeatureMap");
            map.arraySize = 1;
            map.GetArrayElementAtIndex(0).longValue = id;
            o.ApplyModifiedPropertiesWithoutUndo();
            return r;
        }

        private static UniversalRenderPipelineAsset Level(Quality level, UniversalRendererData renderer, int smooth, bool rich, int shadowMap, float shadowReach, int cascades)
        {
            var urp = UniversalRenderPipelineAsset.Create(renderer);
            Save(urp, $"Pipeline {level}.asset");
            urp.msaaSampleCount = smooth;
            urp.supportsHDR = rich;
            urp.supportsCameraDepthTexture = urp.supportsCameraOpaqueTexture = false;
            urp.mainLightShadowmapResolution = shadowMap;
            urp.shadowDistance = shadowReach;
            urp.shadowCascadeCount = cascades;
            urp.cascade2Split = 0.22f;
            urp.cascade4Split = new Vector3(0.08f, 0.22f, 0.5f);
            urp.shadowDepthBias = 1;
            urp.shadowNormalBias = 1;
            var more = new SerializedObject(urp);
            more.FindProperty("m_SoftShadowsSupported").boolValue = true;
            // Soft edges of leaves need a picture with room for transparency.
            more.FindProperty("m_HDRColorBufferPrecision").intValue = (int)HDRColorBufferPrecision._64Bits;
            more.FindProperty("m_AdditionalLightsRenderingMode").intValue = (int)LightRenderingMode.Disabled;
            more.ApplyModifiedPropertiesWithoutUndo();
            return urp;
        }

        /// <summary>What is laid over the finished picture: glow, the light of a camera, darker corners, soft shade and the menu's blur.</summary>
        private static VolumeProfile Effects()
        {
            var all = Save(ScriptableObject.CreateInstance<VolumeProfile>(), "Effects.asset");
            T Add<T>() where T : VolumeComponent
            {
                var c = all.Add<T>(true);
                c.name = typeof(T).Name;
                AssetDatabase.AddObjectToAsset(c, all);
                return c;
            }
            var bloom = Add<Bloom>();
            bloom.threshold.value = 1.2f;
            bloom.intensity.value = 0.3f;
            bloom.scatter.value = 0.62f;
            bloom.clamp.value = 8;
            Add<Tonemapping>().mode.value = TonemappingMode.Neutral;
            var film = Add<ColorLookup>();
            film.texture.value = Save(Film(), "Film.asset");
            film.contribution.value = 1;
            var corners = Add<Vignette>();
            corners.color.value = Color.black;
            corners.intensity.value = 0.16f;
            corners.smoothness.value = 0.5f;
            var blur = Add<DepthOfField>();
            blur.mode.value = DepthOfFieldMode.Gaussian;
            blur.gaussianStart.value = 13;
            blur.gaussianEnd.value = 70;
            blur.gaussianMaxRadius.value = 1;
            var shade = Add<ScreenSpaceAmbientOcclusionVolumeOverride>();
            shade.mode = ScreenSpaceAmbientOcclusionMode.SSAO;
            shade.quality = ScreenSpaceAmbientOcclusionQuality.Custom;
            shade.method = ScreenSpaceAmbientOcclusionNoiseMethod.InterleavedGradient;
            shade.depthSource = ScreenSpaceAmbientOcclusionDepthSource.Depth;
            shade.normalQuality = ScreenSpaceAmbientOcclusionNormalQuality.Medium;
            shade.sampleCount = ScreenSpaceAmbientOcclusionSampleCount.High;
            shade.blurQuality = ScreenSpaceAmbientOcclusionBlurQuality.High;
            shade.afterOpaque = shade.downsample = true;
            shade.intensity = 0.6f;
            shade.radius = 0.5f;
            shade.falloffDistance = 140;
            EditorUtility.SetDirty(all);
            return all;
        }

        /// <summary>
        /// Turns Unity's own way of fitting bright light into the picture, which greys everything a little, into the one the
        /// browser version uses, which keeps colours as they are until close to white. It is a table of 32 shades of each colour.
        /// </summary>
        private static Texture2D Film()
        {
            const int n = 32;
            static float Curve(float x) => (x * (0.2f * x + 0.24f * 0.29f) + 0.272f * 0.02f) / (x * (0.2f * x + 0.29f) + 0.272f * 0.3f) - 0.02f / 0.3f;
            float scale = 1 / Curve(5.3f);
            var light = new float[n];
            for (int i = 0; i < n; i++)
            {
                // Which light Unity shows as this shade.
                float shown = Mathf.GammaToLinearSpace(i / (n - 1f)), low = 0, high = 5.3f;
                for (int step = 0; step < 30; step++)
                {
                    float middle = (low + high) / 2;
                    if (Curve(middle * scale) * scale < shown) low = middle;
                    else high = middle;
                }
                light[i] = low;
            }
            var t = new Texture2D(n * n, n, TextureFormat.RGB24, false, true) { name = "Film", wrapMode = TextureWrapMode.Clamp, filterMode = FilterMode.Bilinear };
            for (int b = 0; b < n; b++)
                for (int g = 0; g < n; g++)
                    for (int r = 0; r < n; r++)
                    {
                        var c = new Vector3(light[r], light[g], light[b]);
                        float least = Mathf.Min(c.x, c.y, c.z);
                        c -= Vector3.one * (least < 0.08f ? least - 6.25f * least * least : 0.04f);
                        float peak = Mathf.Max(c.x, c.y, c.z);
                        if (peak > 0.76f)
                        {
                            float fit = 1 - 0.24f * 0.24f / (peak - 0.52f), grey = 1 - 1 / (0.15f * (peak - fit) + 1);
                            c = Vector3.Lerp(c * (fit / peak), Vector3.one * fit, grey);
                        }
                        t.SetPixel(b * n + r, g, new Color(Mathf.LinearToGammaSpace(c.x), Mathf.LinearToGammaSpace(c.y), Mathf.LinearToGammaSpace(c.z)));
                    }
            t.Apply(false);
            return t;
        }

        // ---- Models and materials ----

        private static Mesh[] Meshes(World world)
        {
            var all = Enumerable.Range(0, world.All.meshes.Length).Select(world.Mesh).ToArray();
            Save(all[0], "Models.asset");
            foreach (var m in all.Skip(1)) AssetDatabase.AddObjectToAsset(m, all[0]);
            return all;
        }

        private static Material New(string shader, string name)
        {
            var s = Shader.Find("Split Rush/" + shader);
            return new Material(s ? s : throw new InvalidOperationException("No shader called " + shader)) { name = name };
        }

        private static Material Material(World.Paint p, int number)
        {
            string shader = p.kind switch { "water" => "Water", "fur" => "Fur", "flat" => "Flat", _ => "Solid" };
            var m = New(shader, $"{number:00} {p.kind} {p.map}".Trim());
            if (shader == "Water")
            {
                m.SetFloat("_Flow", p.flow);
                m.SetColor("_Deep", Flip.Hex(p.deep));
                m.SetColor("_Shallow", Flip.Hex(p.shallow));
            }
            else m.SetColor("_Color", Flip.Hex(p.colour));
            // How shiny the varnish is, or how long the fur.
            if (shader is "Solid" or "Fur") m.SetFloat("_Coat", p.coat);
            if (p.map != "") m.SetTexture("_BaseMap", Load<Texture2D>($"{Art}Textures/{p.map}.png"));
            if (shader == "Solid")
            {
                void Switch(string keyword, string property, bool on)
                {
                    if (on) m.EnableKeyword(keyword);
                    if (property != null) m.SetFloat(property, on ? 1 : 0);
                }
                Switch("_GROUND", null, p.kind == "ground");
                Switch("_LAND", null, p.kind == "land");
                Switch("_WOBBLY", "_Wobbly", p.kind == "wobbly");
                Switch("_MAP", "_UseMap", p.map != "");
                Switch("_CUTOUT", "_Mask", p.cut);
                Switch("_BUMPS", "_UseBumps", p.bumps != "");
                if (p.bumps != "") m.SetTexture("_BumpMap", Load<Texture2D>($"{Art}Textures/{p.bumps}.png"));
                // The shader takes the glow as it is, without converting it.
                m.SetColor("_Emission", Flip.Hex(p.emissive).linear * p.glow);
                m.SetFloat("_GlowMap", p.glowMap ? 1 : 0);
                m.SetFloat("_Grain", p.grain);
                m.SetFloat("_Force", p.force);
                m.SetFloat("_Sway", p.sway);
                m.SetFloat("_Bounce", p.bounce);
                m.SetFloat("_Near", p.near);
                m.SetFloat("_Far", p.far);
                m.SetFloat("_Soft", p.soft ? 1 : 0);
                m.SetFloat("_Receive", p.receive ? 1 : 0);
                m.SetFloat("_Haze", p.fog ? 1 : 0);
                m.SetFloat("_Cull", (float)(p.twoSided ? CullMode.Off : CullMode.Back));
            }
            m.enableInstancing = shader is "Solid" or "Fur";
            return SaveMaterial(m);
        }

        private static Material SaveMaterial(Material m)
        {
            Directory.CreateDirectory(Out + "/Materials");
            return Save(m, $"Materials/{m.name}.mat");
        }

        // ---- The scene ----

        private static GameObject Piece(string name, Transform parent, Mesh mesh, Material material, bool shadow)
        {
            var o = new GameObject(name);
            o.transform.SetParent(parent, false);
            if (!mesh) return o;
            o.AddComponent<MeshFilter>().sharedMesh = mesh;
            var r = o.AddComponent<MeshRenderer>();
            r.sharedMaterial = material;
            r.shadowCastingMode = shadow ? ShadowCastingMode.On : ShadowCastingMode.Off;
            r.lightProbeUsage = LightProbeUsage.Off;
            r.reflectionProbeUsage = ReflectionProbeUsage.Off;
            return o;
        }

        private static void Place(Transform t, float[] a, int i)
        {
            t.localPosition = Point(a, i);
            t.localRotation = Turn(a, i + 3);
            t.localScale = Vector3.one * a[i + 7];
        }

        private static Vector3 Point(float[] a, int i) => new Vector3(-a[i], a[i + 1], a[i + 2]);
        private static Quaternion Turn(float[] a, int i) => new Quaternion(a[i], -a[i + 1], -a[i + 2], a[i + 3]);

        private static void Scene(World world, Mesh[] meshes, Material[] materials)
        {
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            RenderSettings.skybox = SaveMaterial(New("Sky", "Sky"));
            RenderSettings.fog = false;
            RenderSettings.ambientMode = AmbientMode.Flat;
            RenderSettings.defaultReflectionMode = DefaultReflectionMode.Custom;

            var cam = new GameObject("Camera", typeof(Camera), typeof(AudioListener)).GetComponent<Camera>();
            cam.tag = "MainCamera";
            cam.nearClipPlane = 0.6f;
            cam.farClipPlane = 5600;
            cam.clearFlags = CameraClearFlags.Skybox;
            cam.transform.position = Flip.Point(-6, 9, 12);
            cam.transform.LookAt(Flip.Point(0, 5, 40));

            var sun = new GameObject("Sun", typeof(Light)).GetComponent<Light>();
            sun.type = LightType.Directional;
            sun.color = Flip.Hex("#FFF0D8");
            sun.intensity = 3.6f;
            sun.shadows = LightShadows.Soft;
            sun.transform.rotation = Quaternion.LookRotation(-Flip.Point(48, 56, -34));
            RenderSettings.sun = sun;

            new GameObject("Look", typeof(Look));
            var island = Land(world, meshes, materials);
            Trees(world, meshes, materials);
            var meadow = new GameObject("Meadow").AddComponent<Meadow>();
            meadow.patches = world.All.meadow.Select((p, i) => new Meadow.Patch
            {
                mesh = meshes[p.mesh], material = materials[p.material], count = (int)Plants[i][0], span = Plants[i][1], small = Plants[i][2], large = Plants[i][3], clump = Plants[i][4],
            }).ToArray();
            var puffs = new GameObject("Puffs").AddComponent<Puffs>();
            puffs.material = SaveMaterial(New("Puffs", "Puffs"));

            var props = world.All.props.ToDictionary(p => p.name);
            Mesh PropMesh(string n) => meshes[props[n].mesh];
            Material PropMaterial(string n) => materials[props[n].material];
            var view = new GameObject("Race view").AddComponent<RaceView>();
            view.island = island;
            view.meadow = meadow;
            view.puffs = puffs;
            view.cam = cam;
            view.sun = sun;
            view.effects = new GameObject("Effects").AddComponent<Volume>();
            view.effects.sharedProfile = Effects();
            view.box = PropMesh("Box");
            view.goo = PropMesh("Goo");
            view.ring = PropMesh("Ring");
            view.swirl = Enumerable.Range(0, 5).Select(i => PropMesh("Swirl" + i)).ToArray();
            view.boxMaterial = PropMaterial("Box");
            view.paintMaterial = PropMaterial("Goo");
            view.ringMaterial = PropMaterial("Ring");
            view.disc = Save(Disc(1.35f, 24), "Disc.asset");
            view.ball = Save(Ball(0.5f, 64), "Ball.asset");
            var shade = New("Flat", "Shadow");
            shade.SetColor("_Color", new Color(0.043f, 0.051f, 0.078f, 0.3f));
            view.shadowMaterial = SaveMaterial(shade);
            view.bubbleMaterial = SaveMaterial(New("Bubble", "Bubble"));
            Directory.CreateDirectory(Out + "/Racers");
            view.racers = world.All.rigs.Select((r, i) => Racer(world, r, props["Balloon" + i], meshes, materials)).ToArray();

            var sounds = new GameObject("Sounds").AddComponent<Sounds>();
            sounds.music = new GameObject("Music").AddComponent<Music>();
            sounds.clips = AssetDatabase.FindAssets("t:AudioClip", new[] { Out + "/Sounds" }).Select(id => Load<AudioClip>(AssetDatabase.GUIDToAssetPath(id))).ToArray();

            var hud = new GameObject("Screens").AddComponent<Hud>();
            Texture2D Icon(string n) => Load<Texture2D>($"{Art}Icons/{n}.png");
            hud.title = Load<Font>(Art + "Fonts/LilitaOne.ttf");
            hud.body = Load<Font>(Art + "Fonts/Nunito.ttf");
            hud.round = Icon("round");
            hud.map = Icon("map");
            hud.rush = Icon("rush");
            hud.items = new[] { "spring", "jelly", "kazoo", "bubble", "swirl", "copycat" }.Select(n => Icon("item-" + n)).ToArray();
            hud.faces = world.All.rigs.Take(4).Select(r => Icon("face-" + r.character)).ToArray();
            var m = world.All.map;
            hud.mapping = new Vector4(m[0], m[1], m[2], m[3]);

            var game = new GameObject("Game").AddComponent<Game>();
            game.view = view;
            game.hud = hud;
            game.sounds = sounds;

            EditorSceneManager.SaveScene(scene, ScenePath);
            EditorBuildSettings.scenes = new[] { new EditorBuildSettingsScene(ScenePath, true) };
        }

        /// <summary>The ground, road, lakes and everything there is only one of.</summary>
        private static Island Land(World world, Mesh[] meshes, Material[] materials)
        {
            var island = new GameObject("Island").AddComponent<Island>();
            var tagged = new Dictionary<string, List<Transform>> { ["boing"] = new List<Transform>(), ["sail"] = new List<Transform>(), ["arch"] = new List<Transform>(), ["sign"] = new List<Transform>() };
            foreach (var s in world.All.statics)
            {
                var o = Piece(s.tag == "" ? meshes[s.mesh].name : s.tag, island.transform, meshes[s.mesh], materials[s.material], s.cast);
                Place(o.transform, s.at, 0);
                if (tagged.TryGetValue(s.tag, out var list)) list.Add(o.transform);
            }
            island.boings = tagged["boing"].ToArray();
            island.sails = tagged["sail"].ToArray();
            island.balloons = tagged["arch"].ToArray();
            island.signs = tagged["sign"].ToArray();
            island.pads = materials[Array.FindIndex(world.All.materials, p => p.map == "Pad")];
            return island;
        }

        /// <summary>Everything there are many of.</summary>
        private static void Trees(World world, Mesh[] meshes, Material[] materials)
        {
            var groves = new GameObject("Groves");
            groves.SetActive(false);
            var g = groves.AddComponent<Groves>();
            var spots = world.Spots();
            int n = spots.Length / 8;
            g.places = new Vector3[n];
            g.turns = new Quaternion[n];
            g.sizes = new float[n];
            for (int i = 0; i < n; i++)
            {
                g.places[i] = Point(spots, i * 8);
                g.turns[i] = Turn(spots, i * 8 + 3);
                g.sizes[i] = spots[i * 8 + 7];
            }
            g.groves = world.All.groups.Select(o =>
            {
                var mesh = meshes[o.mesh];
                float reach = mesh.bounds.center.magnitude + mesh.bounds.extents.magnitude;
                var bounds = new Bounds(g.places[o.start], Vector3.zero);
                // A little extra for swaying.
                for (int i = o.start; i < o.start + o.count; i++) bounds.Encapsulate(new Bounds(g.places[i], Vector3.one * (reach * g.sizes[i] * 2.2f)));
                return new Groves.Grove { mesh = mesh, material = materials[o.material], start = o.start, count = o.count, reach = o.reach, shadow = o.cast, bounds = bounds };
            }).ToArray();
            groves.SetActive(true);
        }

        private static RacerRig Racer(World world, World.Rig r, World.Thing balloon, Mesh[] meshes, Material[] materials)
        {
            var parts = new Transform[r.joints.Length];
            var furs = new List<RacerRig.Fur>();
            var under = materials[Array.FindIndex(world.All.materials, m => m.kind == "solid" && m.coat > 0 && m.map == "")];
            for (int i = 0; i < parts.Length; i++)
            {
                var j = r.joints[i];
                var t = Piece(i == 0 ? r.name : j.role == "" ? "Part" : j.role, i == 0 ? null : parts[j.parent], j.mesh < 0 ? null : meshes[j.mesh], j.mesh < 0 ? null : materials[j.material], j.cast).transform;
                t.localPosition = Point(j.p, 0);
                t.localRotation = Flip.XYZ(j.r[0], j.r[1], j.r[2]);
                t.localScale = new Vector3(j.s[0], j.s[1], j.s[2]);
                if (j.mesh >= 0 && world.All.materials[j.material].kind == "fur")
                {
                    // Fur is drawn in layers by KartView. The shape itself only throws its shadow.
                    furs.Add(new RacerRig.Fur { at = t, mesh = meshes[j.mesh], material = materials[j.material] });
                    var skin = t.GetComponent<MeshRenderer>();
                    skin.sharedMaterial = under;
                    skin.shadowCastingMode = ShadowCastingMode.ShadowsOnly;
                }
                parts[i] = t;
            }
            Transform[] With(params string[] roles) => parts.Where((_, i) => roles.Contains(r.joints[i].role)).ToArray();
            var rig = parts[0].gameObject.AddComponent<RacerRig>();
            rig.id = r.id;
            rig.character = r.character;
            rig.title = r.name;
            rig.motto = r.tag;
            rig.colour = Flip.Hex(r.kart);
            rig.body = With("body")[0];
            rig.driver = With("driver")[0];
            rig.heads = With("head");
            rig.arms = With("arm");
            rig.hat = With("hat").FirstOrDefault();
            rig.neck = With("neck").FirstOrDefault();
            var spins = With("spin");
            rig.wheels = With("front", "back").Select(p => new RacerRig.Wheel { pivot = p, spin = spins.First(s => s.IsChildOf(p)), front = p.name == "front" }).ToArray();
            rig.furs = furs.ToArray();
            rig.balloon = Piece("Balloon", parts[0], meshes[balloon.mesh], materials[balloon.material], balloon.cast).transform;
            var prefab = PrefabUtility.SaveAsPrefabAsset(parts[0].gameObject, $"{Out}/Racers/{r.id}.prefab");
            Object.DestroyImmediate(parts[0].gameObject);
            return prefab.GetComponent<RacerRig>();
        }

        /// <summary>A smooth ball.</summary>
        private static Mesh Ball(float radius, int sides)
        {
            int rows = sides / 2, across = sides + 1;
            var normals = new Vector3[across * (rows + 1)];
            var triangles = new List<int>();
            for (int j = 0; j <= rows; j++)
                for (int i = 0; i <= sides; i++)
                {
                    float a = i * Mathf.PI * 2 / sides, b = j * Mathf.PI / rows;
                    int n = j * across + i;
                    normals[n] = new Vector3(Mathf.Cos(a) * Mathf.Sin(b), Mathf.Cos(b), Mathf.Sin(a) * Mathf.Sin(b));
                    if (i < sides && j < rows) triangles.AddRange(new[] { n, n + 1, n + across, n + 1, n + across + 1, n + across });
                }
            var m = new Mesh { name = "Ball", vertices = Array.ConvertAll(normals, p => p * radius), normals = normals, uv = new Vector2[normals.Length], triangles = triangles.ToArray() };
            m.RecalculateBounds();
            return m;
        }

        /// <summary>A flat disc that faces along z.</summary>
        private static Mesh Disc(float radius, int sides)
        {
            var points = new Vector3[sides + 1];
            var triangles = new int[sides * 3];
            for (int i = 0; i < sides; i++)
            {
                float a = i * Mathf.PI * 2 / sides;
                points[i + 1] = new Vector3(Mathf.Cos(a), Mathf.Sin(a)) * radius;
                triangles[i * 3 + 1] = i + 1;
                triangles[i * 3 + 2] = (i + 1) % sides + 1;
            }
            var m = new Mesh { name = "Disc", vertices = points, uv = new Vector2[sides + 1], triangles = triangles };
            m.RecalculateBounds();
            return m;
        }

        // ---- Building for the browser ----

        [MenuItem("Split Rush/Build for the browser")]
        public static void Web()
        {
            if (!File.Exists(ScenePath)) Build();
            var report = BuildPipeline.BuildPlayer(new BuildPlayerOptions { scenes = new[] { ScenePath }, locationPathName = WebOut, target = BuildTarget.WebGL, targetGroup = BuildTargetGroup.WebGL });
            var s = report.summary;
            Debug.Log($"Split Rush: {s.result}, {s.totalSize / 1e6:0.0} MB, {s.totalTime.TotalMinutes:0.0} minutes, {s.totalErrors} errors. It is in unity/{WebOut}.");
            if (Application.isBatchMode && s.result != UnityEditor.Build.Reporting.BuildResult.Succeeded) EditorApplication.Exit(1);
        }
    }
}
