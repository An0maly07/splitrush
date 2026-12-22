using System;
using System.Collections.Generic;
using System.Linq;
using SplitRush.Sim;
using UnityEngine;

namespace SplitRush
{
    /// <summary>Teaches one thing at a time, only when it matters, and only once.</summary>
    public sealed class Hints
    {
        private const string Saved = "hints";

        private enum Step { None, Gas, Drift, Release, Item, Trick }

        private readonly HashSet<Step> done = new HashSet<Step>();
        private Step shown;
        private int lastTier;
        private float left;

        public Hints()
        {
            foreach (string s in PlayerPrefs.GetString(Saved).Split(','))
                if (Enum.TryParse(s, out Step step)) done.Add(step);
        }

        private void Learn(Step s)
        {
            if (!done.Add(s)) return;
            PlayerPrefs.SetString(Saved, string.Join(",", done.Select(d => d.ToString())));
            if (shown == s) shown = Step.None;
        }

        public void Used() => Learn(Step.Item);

        /// <summary>The hint to show now, or nothing.</summary>
        public string Say(Race race, Kart k, bool touch, float dt)
        {
            if (k.Speed > 20) Learn(Step.Gas);
            if (k.Tier > 0) Learn(Step.Drift);
            if (lastTier > 0 && k.Drift == 0 && k.Boost > 0) Learn(Step.Release);
            lastTier = k.Tier;
            if (k.Trick) Learn(Step.Trick);

            var want = Step.None;
            if (race.Time < 0 || (race.Time < 6 && k.Speed < 5)) want = touch ? Step.None : Step.Gas;
            else if (k.Tier > 0) want = Step.Release;
            else if (k.Item != ItemId.None && k.Roulette <= 0) want = Step.Item;
            else if (!k.Grounded && k.Air > 0.15 && !k.Hopping && !k.Trick) want = Step.Trick;
            else if (race.Time > 7 && k.Grounded && (Math.Abs(race.Track.Main.At(M.Mod(k.Spot.S + 30, race.Track.Length)).K) > 1.0 / 75 || shown == Step.Drift)) want = Step.Drift;
            if (done.Contains(want)) want = Step.None;
            if (want != shown && (want != Step.None || (left -= dt) <= 0))
            {
                shown = want;
                left = 0.8f;
            }
            string drift = touch ? "Drift" : "Space";
            return shown switch
            {
                Step.Gas => "Hold W when you see 1 for a flying start",
                Step.Drift => $"Hold {drift} while you turn to drift",
                Step.Release => $"Let go of {drift} to boost",
                Step.Item => touch ? "Press Item to use your item" : "Press E to use your item",
                Step.Trick => $"Tap {drift} in the air for a trick",
                _ => "",
            };
        }
    }
}
