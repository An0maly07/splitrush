using System;
using System.Collections.Generic;
using SplitRush.Sim;
using UnityEngine;

namespace SplitRush
{
    /// <summary>Draws a race: karts, items, effects and the camera. It only ever reads the race.</summary>
    public sealed class RaceView : MonoBehaviour
    {
        public Island island;
        public Meadow meadow;
        public Puffs puffs;
        public Camera cam;
        public Light sun;
        /// <summary>Glow, colours and the other effects laid over the picture.</summary>
        public UnityEngine.Rendering.Volume effects;
        /// <summary>The eight racers, in the order they line up on the menu.</summary>
        public RacerRig[] racers = Array.Empty<RacerRig>();
        public Mesh box, drop, goo, ring, disc, ball;
        public Mesh[] swirl = Array.Empty<Mesh>();
        public Material boxMaterial, dropMaterial, paintMaterial, ringMaterial, shadowMaterial, bubbleMaterial;

        public ChaseCamera Chase { get; private set; }
        private Track track;
        private readonly List<KartView> karts = new List<KartView>();
        private readonly Matrix4x4[] copies = new Matrix4x4[Groves.Most];
        private readonly List<int> lit = new List<int>();
        private MaterialPropertyBlock fade;
        private static readonly int ColourId = Shader.PropertyToID("_Color");
        private static readonly Color[] Confetti = { Tint.Coral, Tint.Lemon, Tint.Teal, Tint.Lilac, Tint.Green, Tint.Tangerine };

        public void Open(Track on)
        {
            track = on;
            Chase = new ChaseCamera(cam, on);
            fade = new MaterialPropertyBlock();
            meadow.Grow(on);
        }

        public void Seat(IEnumerable<RacerRig> field)
        {
            foreach (var k in karts) k.Remove();
            karts.Clear();
            foreach (var r in field) karts.Add(new KartView(r, transform, track, puffs, disc, ball, shadowMaterial, bubbleMaterial));
            puffs.Clear();
            Chase.Cut();
        }

        public void Cheer(int kart, float seconds) => karts[kart].Cheer = seconds;

        /// <summary>Draws one frame. Alpha blends between the last two steps of the race.</summary>
        public void Draw(Race race, float alpha, float dt, int me, Shot shot)
        {
            var eye = cam.transform.position;
            for (int i = 0; i < karts.Count; i++) karts[i].Pose(race.Karts[i], race, alpha, dt, eye);
            Look.Player = karts[me].Position;
            Chase.Aim(race.Karts[me], karts[me], dt, shot, race);
            eye = cam.transform.position;
            Glows(race, eye);
            Look.Share(eye);
            Things(race, alpha);
            meadow.Follow(eye);
            puffs.Step(dt);
        }

        /// <summary>Boosts and drift sparks light up the road around the nearest karts.</summary>
        private void Glows(Race race, Vector3 eye)
        {
            Array.Clear(Look.GlowTint, 0, Look.Glows);
            for (int n = 0; n < Look.Glows; n++)
            {
                int best = -1;
                float near = 120;
                for (int i = 0; i < karts.Count; i++)
                {
                    float away = Vector3.Distance(eye, karts[i].Position);
                    if (away >= near || lit.Contains(i) || race.Karts[i].Boost <= 0 && race.Karts[i].Tier <= 0) continue;
                    near = away;
                    best = i;
                }
                if (best < 0) break;
                lit.Add(best);
                var k = race.Karts[best];
                bool boost = k.Boost > 0;
                var tint = (boost ? Tint.Tangerine : Tint.Spark[k.Tier]).linear;
                var at = karts[best].Position - Flip.Point(Mathf.Sin(karts[best].Heading), 0, Mathf.Cos(karts[best].Heading)) * 1.6f;
                Look.GlowAt[n] = new Vector4(at.x, at.y + 0.9f, at.z, boost ? 1 / 64f : 1 / 30f);
                Look.GlowTint[n] = tint * ((boost ? 3.4f : 2.4f) * (0.85f + 0.15f * Mathf.Sin(Look.Clock * 41 + best)));
            }
            lit.Clear();
        }

        // ---- Items ----

        private void Things(Race race, float alpha)
        {
            float t = Look.Clock;
            int n = 0;
            foreach (var b in race.Boxes)
            {
                float grow = b.Wait > 0 ? Mathf.Clamp01(1 - (float)b.Wait * 3) : 1;
                if (grow > 0) copies[n++] = Matrix4x4.TRS(Flip.Point(b.X, b.Y + 1.35 + Mathf.Sin(t * 3 + b.Id) * 0.18, b.Z), Flip.XYZ(0.25f, t * 1.6f + b.Id, 0.15f), Vector3.one * grow);
            }
            Show(box, boxMaterial, ref n);

            foreach (var c in race.Coins)
            {
                if (c.Wait > 0 || n >= copies.Length) continue;
                float s = (float)c.S, bob = Mathf.Sin(t * 4 + s * 0.6f), thin = 1.05f - bob * 0.07f;
                copies[n++] = Matrix4x4.TRS(Flip.Point(c.X, c.Y + 1.15 + bob * 0.16, c.Z), Flip.Yaw(t * 3 + s * 0.25f), new Vector3(thin, 1.05f + bob * 0.09f, thin));
            }
            Show(drop, dropMaterial, ref n);

            foreach (var j in race.Jellies)
            {
                float pop = Mathf.Min(1, (float)j.Age * 5 + (j.Fly > 0 ? 0.6f : 0)), w = Mathf.Sin(t * 7 + j.Id) * 0.07f;
                // Lobbed goo sails over in a high arc.
                float f = Mathf.Clamp01((float)(j.Fly / Items.JellyFly));
                var at = Flip.Point(M.Lerp(j.X, j.FromX, f), M.Lerp(j.Y + 0.05, j.FromY, f) + Mathf.Sin(f * Mathf.PI) * 7, M.Lerp(j.Z, j.FromZ, f));
                copies[n++] = Matrix4x4.TRS(at, Flip.XYZ(f * 9, j.Id, 0), new Vector3(pop * (1 + w), pop * (1 - w * 1.5f) * (1 + f), pop * (1 + w)));
            }
            // Goo held behind a kart as a guard.
            for (int i = 0; i < karts.Count; i++)
            {
                if (!race.Karts[i].Guard) continue;
                float yaw = karts[i].Heading - (float)race.Karts[i].Slide, w = Mathf.Sin(t * 11 + i) * 0.09f;
                var at = karts[i].Position + Flip.Point(-Mathf.Sin(yaw) * 2.5f, 0.12f, -Mathf.Cos(yaw) * 2.5f);
                copies[n++] = Matrix4x4.TRS(at, Flip.Yaw(yaw), new Vector3(0.46f * (1 + w), 0.6f * (1 - w), 0.46f * (1 + w)));
            }
            Show(goo, paintMaterial, ref n);

            for (int layer = 0; layer < swirl.Length; layer++)
            {
                float lag = t * 6 - layer * 0.35f;
                foreach (var w in race.Swirls)
                {
                    var at = Flip.Point(M.Lerp(w.Px, w.X, alpha) + Mathf.Sin(lag) * 0.12f * layer, w.Y, M.Lerp(w.Pz, w.Z, alpha) + Mathf.Cos(lag) * 0.12f * layer);
                    copies[n++] = Matrix4x4.TRS(at, Flip.Yaw(t * (14 - layer)), Vector3.one * (Mathf.Min(1, (float)w.Age * 5) * 1.1f));
                }
                Show(swirl[layer], paintMaterial, ref n);
            }
            foreach (var w in race.Swirls)
                if (UnityEngine.Random.value < 0.5f) puffs.Emit(Flip.Point(w.X, w.Y + 0.3, w.Z), new Vector3(UnityEngine.Random.Range(-3f, 3f), 2, UnityEngine.Random.Range(-3f, 3f)), Tint.Cream, 0.7f, 0.4f);

            foreach (var b in race.Blasts)
            {
                float f = Mathf.Clamp01((float)(b.Age / Items.BlastTime)), size = 1 + f * (float)Items.BlastRadius;
                var colour = Tint.Lemon;
                colour.a = 0.9f * (1 - f * f);
                fade.SetColor(ColourId, colour);
                var how = new RenderParams(ringMaterial) { matProps = fade, worldBounds = new Bounds(Flip.Point(b.X, b.Y, b.Z), Vector3.one * 50) };
                Graphics.RenderMesh(how, ring, 0, Matrix4x4.TRS(Flip.Point(b.X, b.Y + 0.9, b.Z), Flip.XYZ(Mathf.PI / 2, 0, 0), new Vector3(size, size, 8 * (1 - f * 0.5f))));
            }
        }

        private static readonly Bounds Everywhere = new Bounds(Vector3.zero, Vector3.one * 1e4f);

        private void Show(Mesh mesh, Material material, ref int n)
        {
            if (n > 0) Groves.Draw(mesh, material, copies, 0, n, Everywhere, true);
            n = 0;
        }

        // ---- Things that happen ----

        /// <summary>Turns what happened in the race into flashes, puffs and camera kicks.</summary>
        public void Handle(in GameEvent e, Race race, int me)
        {
            if (e.Kart < 0) return;
            var k = race.Karts[e.Kart];
            var s = karts[e.Kart];
            bool mine = e.Kart == me;
            Vector3 At(double up) => Flip.Point(k.X, k.Y + up, k.Z);
            Vector3 Behind(double up) => Flip.Point(k.X - Math.Sin(k.Yaw) * 1.6, k.Y + up, k.Z - Math.Cos(k.Yaw) * 1.6);
            void Jolt(float kick, float shake)
            {
                if (!mine) return;
                if (kick != 0) Chase.Kick = kick;
                Chase.Shake = Mathf.Max(Chase.Shake, shake);
            }

            switch (e.Type)
            {
                case RaceEvent.Hop: s.SquashSpeed += 3.4f; break;
                case RaceEvent.Boing:
                    s.SquashSpeed += 9;
                    island.Boing(At(0));
                    puffs.Burst(At(0.4), 16, new[] { Tint.Lemon, Tint.Coral, Tint.Cream }, 9, 1, 0.6f, 10, true);
                    Jolt(0.4f, 0.2f);
                    break;
                case RaceEvent.Launch:
                    s.SquashSpeed += 7;
                    puffs.Burst(Behind(0.4), 30, new[] { Tint.Cream, Tint.Green, Tint.Lemon }, 11, 1.1f, 0.7f, 0, true);
                    Jolt(1, 0.35f);
                    break;
                case RaceEvent.Splash:
                    puffs.Burst(At(0.4), 24, new[] { Tint.Foam, Tint.Water, Tint.Teal }, 9, 1.1f, 0.7f, 13, false, 4);
                    s.SquashSpeed -= 4;
                    break;
                case RaceEvent.Coin: puffs.Burst(At(1.3), 6, new[] { Tint.Lemon, Tint.Cream }, 5, 0.6f, 0.4f, 0, true); break;
                case RaceEvent.Guard: s.SquashSpeed -= 2; break;
                case RaceEvent.Rescue:
                    puffs.Burst(At(1), 26, new[] { Tint.Lilac, Tint.Cream, Tint.Teal }, 7, 1, 0.7f);
                    if (mine) Chase.Cut();
                    break;
                case RaceEvent.Land:
                    s.SquashSpeed -= Mathf.Clamp((float)e.Power * 0.6f, 3, 10);
                    s.HeaveSpeed -= Mathf.Clamp((float)e.Power * 0.25f, 1, 4);
                    puffs.Burst(At(0.2), 10, new[] { Tint.Cream, Tint.SmokeDark }, 5, 0.9f, 0.5f);
                    Jolt(0, 0.25f);
                    break;
                case RaceEvent.Trick:
                    s.Trick = 1;
                    puffs.Burst(At(1), 12, new[] { Tint.Lemon, Tint.Cream }, 6, 0.8f, 0.6f, 0, true);
                    break;
                case RaceEvent.DriftTier: puffs.Burst(Behind(0.4), 12, new[] { Tint.Spark[e.N] }, 7, 0.7f, 0.4f, 12, true); break;
                case RaceEvent.DriftBoost:
                    s.SquashSpeed -= 3;
                    puffs.Burst(Behind(0.5), 16, new[] { Tint.Spark[e.N], Tint.Cream }, 9, 1, 0.45f);
                    Jolt(0.5f + e.N * 0.28f, 0.1f * e.N);
                    break;
                case RaceEvent.Pad: case RaceEvent.Slip: case RaceEvent.StartBoost:
                    s.SquashSpeed -= 2.6f;
                    puffs.Burst(Behind(0.5), 14, new[] { Tint.Green, Tint.Cream }, 8, 1, 0.45f);
                    Jolt(0.9f, 0.18f);
                    break;
                case RaceEvent.Wall:
                    s.SquashSpeed += 4;
                    puffs.Burst(At(0.8), 10, new[] { Tint.GreenLight, Tint.Cream }, 6, 0.8f, 0.5f, 9);
                    Jolt(0, 0.3f);
                    break;
                case RaceEvent.Bump:
                    s.SquashSpeed += 3;
                    var o = race.Karts[e.Other];
                    puffs.Burst(Flip.Point((k.X + o.X) / 2, k.Y + 0.9, (k.Z + o.Z) / 2), 6, new[] { Tint.Lemon, Tint.Cream }, 5, 0.8f, 0.35f, 0, true);
                    if (mine || e.Other == me) Chase.Shake = Mathf.Max(Chase.Shake, 0.16f);
                    break;
                case RaceEvent.Hit:
                    s.SquashSpeed -= 6;
                    s.HatTime = 1.1f;
                    bool goo = e.Item == ItemId.Jelly;
                    puffs.Burst(At(1.4), 22, goo ? new[] { Tint.Goo, Tint.Coral } : new[] { Tint.Lemon, Tint.Coral, Tint.Cream }, 8, 1.2f, 0.8f, 10, !goo);
                    Jolt(-0.5f, 0.7f);
                    break;
                case RaceEvent.Blocked: puffs.Burst(At(1.2), 26, new[] { Tint.Teal, Tint.Cream, Tint.Lilac }, 9, 0.7f, 0.5f); break;
                case RaceEvent.Box: puffs.Burst(At(1.4), 14, new[] { Tint.Lemon, Tint.Cream, Tint.Tangerine }, 8, 0.8f, 0.6f, 12, true); break;
                case RaceEvent.UseItem:
                    s.ThrowTime = 0.4f;
                    if (e.Item == ItemId.Spring) puffs.Burst(At(0.3), 18, new[] { Tint.Lemon, Tint.Cream }, 8, 1, 0.5f);
                    if (e.Item == ItemId.Spring || e.Item == ItemId.Kazoo) Jolt(0.8f, 0.25f);
                    break;
                case RaceEvent.Respawn: puffs.Burst(At(1), 20, new[] { Tint.Lilac, Tint.Cream }, 6, 1, 0.6f); break;
                case RaceEvent.Finish:
                    s.Cheer = 99;
                    puffs.Burst(At(3), mine ? 120 : 24, Confetti, 14, 0.7f, 2.2f, 9, false, 5);
                    break;
            }
        }
    }
}
