#if UNITY_EDITOR
using System;
using System.Collections;
using System.Collections.Generic;
using System.IO;
using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace SplitRush
{
    /// <summary>
    /// Takes the same pictures every time, to compare looks before and after a change. Started by Shots.cs, in the
    /// editor only.
    /// </summary>
    [DefaultExecutionOrder(10000)]
    public sealed class Filmer : MonoBehaviour
    {
        /// <summary>Pictures from the driver's seat: seconds into the race.</summary>
        private static readonly (string name, float at)[] Drive = { ("grid", -1), ("start", 4), ("bend", 14), ("bridge", 20), ("fields", 34), ("canyon", 45), ("tunnel", 56), ("village", 68), ("lap", 88) };
        /// <summary>Pictures from fixed places: where the lens is, and what it looks at, in the race's own axes.</summary>
        private static readonly (string name, Vector3 from, Vector3 to)[] Views =
        {
            ("lake", new Vector3(560, 26, 470), new Vector3(400, 0, 590)), ("sunward", new Vector3(20, 9, -40), new Vector3(102, 66, -98)),
            ("pond", new Vector3(-60, 14, -40), new Vector3(-142, 0, 52)), ("island", new Vector3(-120, 190, -520), new Vector3(560, 20, 260)),
        };

        /// <summary>Where the lens stands around a driver, in the kart's own axes.</summary>
        private static readonly (string name, Vector3 from)[] Closeups = { ("front", new Vector3(1.2f, 1.9f, 3.9f)), ("side", new Vector3(-4, 1.7f, 0.6f)), ("back", new Vector3(1.4f, 2.4f, -4)) };

        public string folder;
        public Action done;
        private RaceView view;
        private string pending;
        private (Vector3 from, Vector3 to)? fixedView;

        private IEnumerator Start()
        {
            Directory.CreateDirectory(folder);
            // The game sets this by itself. Pictures taken on request come out far too bright without it.
            GraphicsSettings.lightsUseLinearIntensity = true;
            Time.captureDeltaTime = 1 / 30f;
            UnityEngine.Random.InitState(5);
            var game = FindAnyObjectByType<Game>();
            view = game.view;
            view.cam.aspect = 16 / 9f;
            for (int i = 0; i < 40; i++) yield return null;
            // The first picture after starting comes out dark, so take that one twice.
            yield return Shoot("menu");
            yield return null;
            yield return Shoot("menu");
            game.Begin(false);
            game.Race.Autopilot(0);
            // The menu's karts are only gone after this frame.
            yield return null;
            // Every driver from close by, from the front, the side and behind.
            KartView.Filming = true;
            var seen = new HashSet<string>();
            foreach (var rig in view.GetComponentsInChildren<RacerRig>())
            {
                if (!seen.Add(rig.character)) continue;
                foreach (var (side, from) in Closeups)
                    yield return From(rig.character + "-" + side, rig.transform.TransformPoint(from), rig.transform.TransformPoint(new Vector3(0, 1.15f, 0.1f)));
            }
            fixedView = null;
            KartView.Filming = false;
            foreach (var (name, at) in Drive)
            {
                while (game.Race.Time < at) yield return null;
                yield return Shoot(name);
            }
            foreach (var (name, from, to) in Views)
            {
                yield return From(name, Flip.Point(from), Flip.Point(to));
            }
            Time.captureDeltaTime = 0;
            done();
        }

        private IEnumerator From(string name, Vector3 from, Vector3 to)
        {
            fixedView = (from, to);
            // The lens moves at the start of the next frame, and fur gets thicker on the one after.
            yield return null;
            yield return null;
            yield return Shoot(name);
        }

        private IEnumerator Shoot(string name)
        {
            pending = name;
            while (pending != null) yield return null;
        }

        /// <summary>Moves the lens after the game has, and before the island picks what is in sight.</summary>
        private void Update()
        {
            if (!(fixedView is var (from, to))) return;
            view.cam.transform.position = from;
            view.cam.transform.LookAt(to);
            Look.Share(view.cam.transform.position);
        }

        /// <summary>Runs last, once everything has been handed over to be drawn this frame.</summary>
        private void LateUpdate()
        {
            if (pending == null) return;
            var picture = new RenderTexture(1600, 900, 24, RenderTextureFormat.ARGB32, RenderTextureReadWrite.sRGB);
            var clock = System.Diagnostics.Stopwatch.StartNew();
            RenderPipeline.SubmitRenderRequest(view.cam, new UniversalRenderPipeline.SingleCameraRequest { destination = picture });
            var before = RenderTexture.active;
            RenderTexture.active = picture;
            var copy = new Texture2D(picture.width, picture.height, TextureFormat.RGB24, false);
            copy.ReadPixels(new Rect(0, 0, picture.width, picture.height), 0, 0);
            RenderTexture.active = before;
            File.WriteAllBytes(Path.Combine(folder, pending + ".jpg"), copy.EncodeToJPG(88));
            Debug.Log($"Split Rush: took {pending} in {clock.ElapsedMilliseconds} ms");
            Destroy(copy);
            picture.Release();
            Destroy(picture);
            pending = null;
        }
    }
}
#endif
