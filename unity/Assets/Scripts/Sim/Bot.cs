using System;

namespace SplitRush.Sim
{
    /// <summary>Drives one kart with the same controls a player has.</summary>
    public sealed class Bot
    {
        private readonly Rng rng;
        /// <summary>Share of top speed, how willingly it drifts, and how far it eases off or pushes to stay close.</summary>
        private readonly double pace, driftSkill, band;
        private double lane, laneT, want, driftWait, aim, useAt;
        private bool drifting;

        public Bot(Rng rng, int power, double rank)
        {
            this.rng = rng;
            double lo, hi;
            switch (power)
            {
                case 50: (lo, hi, driftSkill, band) = (0.82, 0.9, 0.35, 0.05); break;
                case 100: (lo, hi, driftSkill, band) = (0.87, 0.95, 0.5, 0.05); break;
                case 150: (lo, hi, driftSkill, band) = (0.92, 1, 0.7, 0.05); break;
                default: (lo, hi, driftSkill, band) = (0.92, 1, 1, 0.05); break;
            }
            pace = M.Lerp(hi, lo, rank);
            lane = rng.Range(-3, 3);
        }

        public Input Drive(double dt, Kart me, Race race)
        {
            var track = race.Track;
            double L = track.Length;
            Kart lead = null;
            foreach (var k in race.Karts) if (!k.Bot) { lead = k; break; }
            // Offline bots ease off or push a touch to stay in the player's race.
            double gap = lead != null ? M.Clamp((lead.Dist - me.Dist) / 170, -1, 1) : 0;
            me.TopScale = pace + gap * band;

            laneT -= dt;
            if (laneT <= 0)
            {
                laneT = rng.Range(1.5, 4);
                lane = rng.Range(-6, 6);
            }
            double ahead = 7 + Math.Max(0, me.Speed) * 0.42, s = me.Spot.S + ahead;
            var p = track.Main.At(M.Mod(s, L));
            double off = track.LineAt(s) + lane;

            // Go for a box when empty-handed, and steer around goo.
            if (me.Item == ItemId.None && me.Roulette <= 0)
            {
                ItemBox box = null;
                foreach (var b in race.Boxes)
                {
                    if (b.Wait > 0 || !InFront(b.S, me.Spot.S, L, 60)) continue;
                    if (box == null || Math.Abs(b.L - me.Spot.L) < Math.Abs(box.L - me.Spot.L)) box = b;
                }
                if (box != null) off = M.Lerp(off, box.L, 0.85);
            }
            foreach (var b in track.Def.Boings)
            {
                // Some like the trampolines, some steer around them.
                if (InFront(b.S, me.Spot.S, L, 24) && Math.Abs(b.L - off) < 3.6) off = me.Id % 2 != 0 ? b.L : b.L + (off >= b.L ? 4.4 : -4.4);
            }
            foreach (var j in race.Jellies)
            {
                if (InFront(j.S, me.Spot.S, L, 26) && Math.Abs(j.L - off) < 3.2 && driftSkill > 0.5) off = j.L + (off >= j.L ? 3.6 : -3.6);
            }
            foreach (var k in race.Karts)
            {
                if (k != me && InFront(k.Spot.S, me.Spot.S, L, 9) && Math.Abs(k.Spot.L - me.Spot.L) < 2.4 && k.Speed < me.Speed) off += k.Spot.L > me.Spot.L ? -3 : 3;
            }
            off = M.Clamp(off, -(p.Hw - 1.8), p.Hw - 1.8);
            want = M.Lerp(want, off, M.Damp(5, dt));
            double tx = p.X + p.Rx * want, tz = p.Z + p.Rz * want;

            double err = M.AngDiff(M.Atan2(tx - me.X, tz - me.Z), me.Dir);
            // Negative yaw error means the target is to the right.
            double turn = -err * 3.1, steer = M.Clamp(turn / Tune.TurnFast, -1, 1), bend = Bend(me, race);
            driftWait -= dt;
            if (!drifting)
            {
                if (Math.Abs(bend) > 1.0 / 125 && me.Speed > 32 && me.Grounded && driftWait <= 0 && Math.Sign(bend) == Math.Sign(turn) && Math.Abs(turn) > 0.24)
                {
                    driftWait = 1.2;
                    if (rng.Next() < driftSkill) drifting = true;
                }
            }
            else
            {
                int d = me.Drift != 0 ? me.Drift : Math.Sign(turn);
                steer = me.Drift == 0 ? d : M.Clamp((d * turn - Tune.DriftBase) / Tune.DriftRange, -1, 1) * d;
                if (d * turn < 0.02 || (me.Tier >= 1 && Math.Abs(bend) < 1.0 / 220) || me.Tier == 3 || me.Speed < 22)
                {
                    drifting = false;
                    driftWait = 0.7;
                }
            }
            aim = M.Lerp(aim, steer, M.Damp(14, dt));

            // Tap drift in the air for a trick.
            bool trick = !me.Grounded && me.Air > 0.18 && !drifting && !me.Hopping && driftSkill > 0.5 && M.Mod(me.Id + me.Lap, 3) != 0;

            return new Input
            {
                Steer = aim, Throttle = 1, Brake = Math.Abs(err) > 1.4 && me.Speed > 18 ? 1 : 0,
                Drift = drifting || trick, Item = WantsItem(me, race), Flip = me.Item == ItemId.Jelly && me.Place > 3,
            };
        }

        private static double Bend(Kart me, Race race)
        {
            double k = 0;
            for (double d = 5; d <= 47; d += 7) k += race.Track.Main.At(M.Mod(me.Spot.S + d * Math.Max(1, me.Pace), race.Track.Length)).K / 7;
            return k;
        }

        private bool WantsItem(Kart me, Race race)
        {
            if (me.Item == ItemId.None || me.Roulette > 0)
            {
                useAt = race.Time + rng.Range(1.2, 4.5);
                return false;
            }
            if (race.Time < useAt) return false;
            bool behind = false, near = false, chased = false;
            foreach (var k in race.Karts)
            {
                if (k == me) continue;
                behind |= InFront(me.Spot.S, k.Spot.S, race.Track.Length, 22);
                near |= M.Hypot(k.X - me.X, k.Z - me.Z) < 11;
            }
            foreach (var w in race.Swirls) chased |= w.Target == me.Id;
            switch (me.Item)
            {
                case ItemId.Jelly: return behind || race.Time > useAt + 8;
                case ItemId.Kazoo: return near || race.Time > useAt + 10;
                case ItemId.Bubble: return chased || race.Time > useAt + 5;
                case ItemId.Swirl: return me.Place > 1;
                case ItemId.Spring: return Math.Abs(Bend(me, race)) < 1.0 / 110 && !me.Glide;
                default: return true;
            }
        }

        /// <summary>True when a is up to `range` metres ahead of b on the loop.</summary>
        public static bool InFront(double a, double b, double length, double range)
        {
            double d = M.Mod(a - b, length);
            return d > 0 && d < range;
        }
    }
}
