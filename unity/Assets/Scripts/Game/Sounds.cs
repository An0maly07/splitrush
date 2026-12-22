using System;
using System.Collections.Generic;
using System.Linq;
using SplitRush.Sim;
using UnityEngine;
using Random = UnityEngine.Random;

namespace SplitRush
{
    /// <summary>All the game's sound. The recordings and songs are listed in CREDITS.md.</summary>
    public sealed class Sounds : MonoBehaviour
    {
        private const float All = 0.9f, Effects = 0.66f;
        /// <summary>Semitones for fizz drops picked up one after another.</summary>
        private static readonly int[] Scale = { 0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24 };
        /// <summary>Share of top speed where each gear ends.</summary>
        private static readonly float[] Gears = { 0.24f, 0.47f, 0.72f, 1.5f };
        /// <summary>The note each engine loop was recorded at: idle, low and high.</summary>
        private static readonly float[] Notes = { 43, 62, 75 };

        /// <summary>One-off sounds by file name. Several takes of one sound are named hop-0, hop-1 and so on.</summary>
        public AudioClip[] clips = Array.Empty<AudioClip>();
        public Music music;
        public bool Muted { get; private set; }

        private readonly Dictionary<string, AudioClip[]> takes = new Dictionary<string, AudioClip[]>();
        private readonly Dictionary<string, AudioClip> last = new Dictionary<string, AudioClip>();
        private readonly Dictionary<string, float> heard = new Dictionary<string, float>();
        private readonly AudioSource[] voices = new AudioSource[20], engine = new AudioSource[3];
        private AudioSource skid, ground, wind, rival;
        private int nextVoice, gear, streak;
        private float revs, shift, lastCoin = -9;

        private void Awake()
        {
            foreach (var g in clips.GroupBy(c => c.name.Split('-')[0])) takes[g.Key] = g.ToArray();
            for (int i = 0; i < voices.Length; i++) voices[i] = gameObject.AddComponent<AudioSource>();
            string[] names = { "EngineIdle", "EngineLow", "EngineHigh" };
            for (int i = 0; i < 3; i++) engine[i] = Loop(names[i]);
            skid = Loop("Skid");
            ground = Loop("Ground");
            wind = Loop("Wind");
            rival = Loop("EngineRival");
            Mute(PlayerPrefs.GetInt("muted") == 1);
        }

        /// <summary>
        /// Loops are kept as plain samples, because browsers add a sliver of silence to compressed sound and the join
        /// would click.
        /// </summary>
        private AudioSource Loop(string file)
        {
            var bytes = Resources.Load<TextAsset>("Loops/" + file).bytes;
            var samples = new float[bytes.Length / 2];
            for (int i = 0; i < samples.Length; i++) samples[i] = (short)(bytes[i * 2] | bytes[i * 2 + 1] << 8) / 32768f;
            var clip = AudioClip.Create(file, samples.Length, 1, 24000, false);
            clip.SetData(samples, 0);
            var s = gameObject.AddComponent<AudioSource>();
            s.clip = clip;
            s.loop = true;
            s.volume = 0;
            s.time = Random.value * clip.length * 0.9f;
            s.Play();
            return s;
        }

        public void Mute(bool on)
        {
            Muted = on;
            PlayerPrefs.SetInt("muted", on ? 1 : 0);
            AudioListener.volume = on ? 0 : All;
        }

        /// <summary>Everything stops while the game is paused.</summary>
        public void Hush(bool on) => AudioListener.pause = on;

        public void PlayMusic(Mood mood) => music.Play(mood);

        /// <summary>The start of a lap. The last one gets its own fanfare and faster music.</summary>
        public void Lap(bool final)
        {
            Play(final ? "final" : "lap", 0.8f);
            Play("clap", 0.4f);
            if (final) music.Hurry();
        }

        public void Click() => Play("click", 0.6f);

        private void Play(string name, float volume, float rate = 1, float pan = 0, float vary = 0.05f, float wait = 0)
        {
            if (volume < 0.03f || !takes.TryGetValue(name, out var list)) return;
            // Eight karts can do the same thing at once. One copy is enough.
            if (wait == 0 && heard.TryGetValue(name, out float t) && Time.unscaledTime - t < 0.05f) return;
            heard[name] = Time.unscaledTime;
            // Never the same take twice running.
            int i = Random.Range(0, list.Length);
            if (list.Length > 1 && last.TryGetValue(name, out var before) && list[i] == before) i = (i + 1) % list.Length;
            last[name] = list[i];
            var v = voices[nextVoice = (nextVoice + 1) % voices.Length];
            v.clip = list[i];
            v.volume = volume * Effects;
            v.pitch = rate * (1 + Random.Range(-vary, vary));
            v.panStereo = pan;
            v.PlayDelayed(wait);
        }

        /// <summary>How high each driver's voice is, and which set of voices they use.</summary>
        private static (float rate, string set) Voice(string who) => who switch
        {
            "pip" => (1.12f, ""), "grumbleboot" => (0.92f, "gruff"), "twigtuck" => (1.36f, ""), _ => (0.88f, ""),
        };

        public void Speak(string who, string mood, float near = 1, float pan = 0)
        {
            var (rate, set) = Voice(who);
            Play(set + mood, 0.75f * near, rate, pan);
        }

        /// <summary>How loud another kart is from here, and on which side.</summary>
        private static (float near, float pan) Hear(Kart me, Kart k)
        {
            double x = k.X - me.X, z = k.Z - me.Z, d = M.Hypot(x, z);
            return ((float)Math.Max(0, 1 - d / 55), (float)((z * Math.Sin(me.Yaw) - x * Math.Cos(me.Yaw)) / Math.Max(d, 6) * 0.7));
        }

        public void Handle(in GameEvent e, Race race, int me, IReadOnlyList<RacerRig> field)
        {
            if (e.Type == RaceEvent.Count)
            {
                if (e.N > 0) Play("tick", 0.8f, 0.75f, 0, 0);
                else { Play("go", 0.9f, 1, 0, 0); Play("clap", 0.5f); }
                return;
            }
            bool mine = e.Kart == me;
            var (near, pan) = mine ? (1, 0) : Hear(race.Karts[me], race.Karts[e.Kart]);
            float v = mine ? 1 : near * 0.6f, power = (float)e.Power;
            if (v < 0.04f) return;
            string who = field[e.Kart].character;
            switch (e.Type)
            {
                case RaceEvent.Hop: if (mine) Play("hop", 0.45f); break;
                case RaceEvent.Boing: Play("spring", 0.8f * v, 1, pan); Play("rise", 0.4f * v, 1, pan); break;
                case RaceEvent.Launch: Play("whoosh", 0.8f * v, 1, pan); Play("rise", 0.55f * v, 0.9f, pan); if (mine) Speak(who, "happy"); break;
                case RaceEvent.Coin: if (mine) Drop(); break;
                case RaceEvent.Guard: if (mine) Play("bubble", 0.5f, 0.8f); break;
                case RaceEvent.Rescue: Play("rescue", 0.55f * v, 1, pan); break;
                case RaceEvent.Splash: Play("splash", 0.75f * v, 1, pan); break;
                case RaceEvent.Land:
                    float fall = Mathf.Min(1, power / 16);
                    Play("land", (0.35f + fall * 0.5f) * v, 1.1f - fall * 0.25f, pan);
                    if (fall > 0.6f) Play("spring", 0.25f * v, 0.75f, pan);
                    break;
                case RaceEvent.Trick: Play("trick", 0.55f * v, 1.1f, pan); if (Random.value < 0.4f) Speak(who, "happy", v, pan); break;
                case RaceEvent.DriftTier: if (mine) Play("tier", 0.65f, new[] { 1, 1.19f, 1.5f, 1.89f }[e.N], 0, 0); break;
                case RaceEvent.DriftBoost: Boost(v * (0.6f + e.N * 0.13f), pan, 0.85f + e.N * 0.12f); break;
                case RaceEvent.Pad: Boost(v, pan, 1); break;
                case RaceEvent.StartBoost: Boost(v, pan, 1); if (mine) Speak(who, "happy"); break;
                case RaceEvent.Slip: Play("whoosh", 0.7f * v, 1.15f, pan); break;
                case RaceEvent.StartStall: Play("flood", 0.6f, 0.8f); Speak(who, "sad", v, pan); break;
                case RaceEvent.Wall:
                    float hard = Mathf.Min(1, power / 24);
                    Play("wall", (0.4f + hard * 0.5f) * v, 1.1f - hard * 0.2f, pan);
                    if (hard > 0.5f) Play("spring", 0.35f * v, 0.8f, pan);
                    break;
                case RaceEvent.Bump: Play("bump", 0.55f * v, 1, pan, 0.12f); break;
                case RaceEvent.Box: Play("box", 0.55f * v, 1, pan); Play("pop", 0.6f * v, 1, pan); break;
                case RaceEvent.GotItem: if (mine) Play("got", 0.75f, 1, 0, 0); break;
                case RaceEvent.UseItem: Use(e.Item, v, pan); break;
                case RaceEvent.Steal: if (mine) Play("pop", 0.6f); break;
                case RaceEvent.Hit: Play("bonk", 0.8f * v, 1, pan); Play("fall", 0.5f * v, 1, pan); Speak(who, "ouch", v, pan); break;
                case RaceEvent.Blocked: Play("pop", 0.9f * v, 0.8f, pan); break;
                case RaceEvent.Finish: if (mine) Finish(e.N, who); break;
                case RaceEvent.Overtake: if (mine && Random.value < 0.35f) Speak(who, "happy"); break;
            }
        }

        private void Use(ItemId item, float v, float pan)
        {
            switch (item)
            {
                case ItemId.Spring: Play("spring", 0.85f * v, 1.1f, pan); Play("rise", 0.4f * v, 1, pan); break;
                case ItemId.Jelly: Play("jelly", 0.85f * v, 1, pan); break;
                case ItemId.Kazoo: Play("toot", 0.8f * v, 1.2f, pan); break;
                case ItemId.Bubble: Play("bubble", 0.85f * v, 1, pan); break;
                case ItemId.Swirl: Play("twirl", 0.85f * v, 1, pan); break;
                default: Play("copy", 0.65f * v, 1, pan); break;
            }
        }

        private void Boost(float v, float pan, float rate)
        {
            Play("zoom", 0.7f * v, rate, pan);
            Play("whoosh", 0.75f * v, rate, pan);
        }

        /// <summary>Each drop in a row rings one step higher.</summary>
        private void Drop()
        {
            streak = Time.time - lastCoin < 1.3f ? Mathf.Min(streak + 1, Scale.Length - 1) : 0;
            lastCoin = Time.time;
            Play("coin", 0.5f, 0.62f * Mathf.Pow(2, Scale[streak] / 12f), 0, 0);
        }

        private void Finish(int place, string who)
        {
            music.Stop();
            if (place <= 3)
            {
                Play("go", 0.9f, 1, 0, 0);
                Play("win", 0.8f, 1, 0, 0, 0.75f);
                Play("confetti", 0.6f, 1, 0, 0.05f, 0.2f);
                Play("cheer", 0.8f, 1, 0, 0.05f, 0.1f);
            }
            else
            {
                Play(place <= 5 ? "finish" : "lose", 0.8f, 1, 0, 0);
                Play("clap", 0.7f, 1, 0, 0.05f, 0.1f);
            }
            Speak(who, place <= 5 ? "happy" : "sad");
        }

        /// <summary>The player's engine, tyres, the ground and the wind, and the nearest rival. Call every frame.</summary>
        public void Drive(Kart me, Race race, float throttle, bool on, float dt)
        {
            float t = Look.Clock, v = Mathf.Abs((float)(me.Speed / Tune.TopSpeed));
            bool waiting = race.Time < 0, drifting = me.Drift != 0 && me.Grounded;
            if (gear < 3 && v > Gears[gear]) { gear++; shift = 0.12f; }
            else if (gear > 0 && v < Gears[gear - 1] - 0.06f) gear--;
            shift = Mathf.Max(0, shift - dt);

            float from = gear > 0 ? Gears[gear - 1] : 0, to = gear < 3 ? Gears[gear] : 1;
            float want = (gear > 0 ? 0.46f : 0.1f) + Mathf.Clamp((v - from) / (to - from), 0, 1.5f) * (gear < 3 ? 0.48f : 0.36f);
            if (waiting) want = throttle > 0.5f ? 0.66f + Mathf.Sin(t * 19) * 0.07f : 0.06f;
            else if (!me.Grounded) want += 0.1f;
            if (me.Boost > 0) want += 0.12f;
            revs += (Mathf.Clamp(want, 0.05f, 1.15f) - revs) * Mathf.Min(1, dt * 11);
            float r = revs;

            // A slight waver keeps a steady speed from sounding like a machine tone.
            float note = (68 + r * 112) * (1 + Mathf.Sin(t * 2.3f) * 0.006f + Mathf.Sin(t * 7.1f) * 0.004f);
            // The deep idle needs more help to be heard than high revs do.
            float push = on ? 0.3f * (0.62f + throttle * 0.38f) * (shift > 0 ? 0.45f : 1) * (2.1f - 1.35f * Flip.Smooth(0, 0.95f, r)) : 0;
            for (int i = 0; i < 3; i++)
            {
                float blend = i == 0 ? 1 - Flip.Smooth(0.1f, 0.42f, r) : i == 1 ? Flip.Smooth(0.08f, 0.36f, r) * (1 - Flip.Smooth(0.5f, 0.85f, r)) : Flip.Smooth(0.45f, 0.85f, r);
                engine[i].pitch = note / Notes[i];
                Ease(engine[i], Mathf.Sqrt(blend) * push, 0.04f, dt);
            }

            float rolling = on && me.Grounded && !waiting ? Mathf.Min(1, v) : 0;
            Ease(skid, drifting && rolling > 0 ? 0.1f : 0, drifting ? 0.05f : 0.09f, dt);
            skid.pitch = 0.78f + me.Tier * 0.07f + v * 0.08f;
            float rough = me.Spot.Surface switch { Surface.Road => 0.12f, Surface.Trail => 0.7f, Surface.Grass => 0.8f, Surface.Water => 0.65f, _ => 0.1f };
            Ease(ground, rough * rolling * 0.34f, 0.08f, dt);
            ground.pitch = me.Spot.Surface switch { Surface.Water => 2.2f, Surface.Grass => 1.4f, _ => 0.9f };
            Ease(wind, on ? Flip.Smooth(0.55f, 1.25f, v) * 0.5f + (me.Grounded ? 0 : 0.12f) : 0, 0.15f, dt);
            wind.pitch = 0.75f + v * 0.7f;
            Rival(me, race, on, dt);
        }

        private void Rival(Kart me, Race race, bool on, float dt)
        {
            Kart best = null;
            float near = 0, pan = 0;
            foreach (var k in race.Karts)
            {
                if (k == me) continue;
                var at = Hear(me, k);
                if (at.near > near) (best, near, pan) = (k, at.near, at.pan);
            }
            Ease(rival, on && best != null ? near * near * 0.2f : 0, 0.1f, dt);
            if (best == null) return;
            double ahead = (best.X - me.X) * Math.Sin(me.Yaw) + (best.Z - me.Z) * Math.Cos(me.Yaw);
            float closing = (float)(me.Speed - best.Speed) * Mathf.Sign((float)ahead);
            rival.panStereo = pan;
            rival.pitch = (0.85f + Mathf.Clamp((float)(best.Speed / Tune.TopSpeed), 0, 1.2f) * 0.62f) * (1 + Mathf.Clamp(closing / 340, -0.12f, 0.12f));
        }

        private static void Ease(AudioSource s, float goal, float seconds, float dt) => s.volume = Mathf.Lerp(s.volume, goal, 1 - Mathf.Exp(-dt / seconds));
    }
}
