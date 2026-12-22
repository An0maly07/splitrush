using System;
using System.Collections.Generic;

namespace SplitRush.Sim
{
    public sealed class RaceOptions
    {
        public int Seed, Bots;
        public Difficulty Difficulty = Difficulty.Normal;
        /// <summary>Which kart ids are people. The rest are bots.</summary>
        public int Players = 1;
        /// <summary>No countdown, laps or finish: just drive wherever you like.</summary>
        public bool Roam;
    }

    /// <summary>
    /// One whole race. It knows nothing about drawing, sound or Unity, and it only uses its own seeded randomness.
    /// </summary>
    public sealed class Race
    {
        public const double Dt = 1.0 / 60, Countdown = 3.6;

        public readonly Track Track;
        public readonly RaceOptions Options;
        public readonly List<Kart> Karts = new List<Kart>();
        public readonly List<ItemBox> Boxes = new List<ItemBox>();
        public readonly List<Coin> Coins = new List<Coin>();
        public readonly List<Jelly> Jellies = new List<Jelly>();
        public readonly List<Swirl> Swirls = new List<Swirl>();
        public readonly List<Blast> Blasts = new List<Blast>();
        /// <summary>Karts from first to last.</summary>
        public readonly List<Kart> Order = new List<Kart>();
        /// <summary>What happened since this was last cleared.</summary>
        public readonly List<GameEvent> Events = new List<GameEvent>();
        /// <summary>Below zero during the countdown.</summary>
        public double Time = -Countdown;
        private readonly Rng rng;
        private readonly Bot[] bots;
        private readonly double[] revs;
        private readonly Action<GameEvent> emit;
        private int nextId = 1, lastCount = 4, finishers;

        public int Laps => Track.Def.Laps;

        public Race(Track track, RaceOptions options)
        {
            Track = track;
            Options = options;
            emit = Events.Add;
            rng = new Rng(options.Seed);
            if (options.Roam) Time = lastCount = 0;
            int people = options.Players, total = people + options.Bots;
            bots = new Bot[total];
            revs = new double[total];
            for (int i = 0; i < total; i++)
            {
                var kart = new Kart(i, i >= people);
                // People start towards the back, so there is a race to win.
                int slot = kart.Bot ? (i - people < total - people - 2 ? i - people : i) : total - 3 + i;
                int grid = total == 1 ? 0 : M.Clamp(slot, 0, total - 1);
                kart.Put(track, track.Length - 7 - grid * 4, grid % 2 != 0 ? 4 : -4);
                kart.Dist = -7 - grid * 4;
                Karts.Add(kart);
                if (kart.Bot) bots[i] = new Bot(rng, options.Difficulty, options.Bots > 1 ? (double)(i - people) / (options.Bots - 1) : 0);
            }
            foreach (double s in track.Def.BoxRows)
            {
                double hw = track.Main.At(s).Hw;
                foreach (double f in new[] { -0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78 })
                {
                    var p = track.Place(s, hw * f);
                    Boxes.Add(new ItemBox { Id = nextId++, X = p.X, Y = p.Y, Z = p.Z, S = s, L = hw * f });
                }
            }
            foreach (var c in track.Def.Coins)
            {
                for (int i = 0; i < c.N; i++)
                {
                    double s = c.S + i * 4.5;
                    var p = track.Place(s, M.Lerp(c.L, c.M, c.N > 1 ? (double)i / (c.N - 1) : 0));
                    Coins.Add(new Coin { Id = nextId++, X = p.X, Y = p.Y, Z = p.Z, S = s });
                }
            }
            foreach (var c in track.Def.Land.Coins)
            {
                for (int i = 0; i < c.N; i++)
                {
                    double x = c.X + M.Sin(c.Yaw) * i * 4.5, z = c.Z + M.Cos(c.Yaw) * i * 4.5;
                    Coins.Add(new Coin { Id = nextId++, X = x, Y = track.Locate(x, z).Y, Z = z, S = i * 4.5 });
                }
            }
            Order.AddRange(Karts);
            Rank();
        }

        /// <summary>Moves the race on by one tick of 1/60 s. Inputs are listed by kart id, for the people in the race.</summary>
        public void Step(IReadOnlyList<Input> inputs)
        {
            double before = Time;
            Time += Dt;
            if (Time < 0)
            {
                int n = M.Ceil(Time);
                if (-n < lastCount - 1 && Time > -3)
                {
                    lastCount = -n + 1;
                    emit(new GameEvent(EventType.Count, -1, lastCount));
                }
                WaitOnGrid(inputs);
                return;
            }
            if (before < 0 && !Options.Roam) Go();

            foreach (var k in Karts)
            {
                var input = bots[k.Id] != null ? bots[k.Id].Drive(Dt, k, this) : k.Id < inputs.Count ? inputs[k.Id] : default;
                k.Step(Dt, input, Track, emit);
                HoldItem(k, input);
                Slipstream(k);
                Unstick(k, input);
                Rejoin(k);
                if (k.Lost) Rescue(k, k.Spot.S);
            }
            Collide();
            StepItems();
            Progress();
        }

        /// <summary>Hand a person's kart to a bot, for the victory lap.</summary>
        public void Autopilot(int id) => bots[id] ??= new Bot(rng, Difficulty.Normal, 0.3);

        private void WaitOnGrid(IReadOnlyList<Input> inputs)
        {
            foreach (var k in Karts)
            {
                k.Px = k.X; k.Py = k.Y; k.Pz = k.Z; k.Pyaw = k.Yaw;
                if (k.Bot) continue;
                bool gas = k.Id < inputs.Count && inputs[k.Id].Throttle > 0.5;
                revs[k.Id] = gas ? revs[k.Id] + Dt : 0;
            }
        }

        private void Go()
        {
            emit(new GameEvent(EventType.Count, -1));
            foreach (var k in Karts)
            {
                if (k.Bot)
                {
                    if (rng.Next() < 0.3) k.GiveBoost(0.6);
                    continue;
                }
                double held = revs[k.Id];
                if (held > 0.05 && held <= 0.95)
                {
                    k.GiveBoost(Tune.StartBoost);
                    emit(new GameEvent(EventType.StartBoost, k.Id));
                }
                else if (held > 2.2)
                {
                    k.Sticky = 0.7;
                    emit(new GameEvent(EventType.StartStall, k.Id));
                }
            }
        }

        private void Slipstream(Kart k)
        {
            bool tucked = false;
            if (k.Speed > 36 && k.Boost <= 0)
            {
                double fx = M.Sin(k.Dir), fz = M.Cos(k.Dir);
                foreach (var o in Karts)
                {
                    if (o == k || o.Speed < 32 || Math.Abs(o.Y - k.Y) > 4) continue;
                    double dx = o.X - k.X, dz = o.Z - k.Z, f = dx * fx + dz * fz, side = Math.Abs(dx * fz - dz * fx);
                    if (f > 3 && f < 27 && side < 2.1) { tucked = true; break; }
                }
            }
            k.Slip = tucked ? k.Slip + Dt : Math.Max(0, k.Slip - Dt * 2);
            if (k.Slip > 1.1)
            {
                k.Slip = 0;
                k.GiveBoost(Tune.SlipBoost, 0.8);
                emit(new GameEvent(EventType.Slip, k.Id));
            }
        }

        private void Unstick(Kart k, in Input input)
        {
            bool trying = input.Throttle > 0.5 && k.Spin <= 0 && k.Sticky <= 0;
            k.Stuck = trying && Math.Abs(k.Speed) < 3 ? k.Stuck + Dt : 0;
            if (k.Stuck > 2.2) Respawn(k);
        }

        /// <summary>
        /// Karts may leave the road and join it again anywhere. A short cut across a field is fair, and so is dropping
        /// back. Skipping a big part of the lap is not, so a balloon carries the kart back to where it left.
        /// </summary>
        private void Rejoin(Kart k)
        {
            double L = Track.Length;
            if (k.Spot.Off > 5 && !k.Away) { k.Away = true; k.AwayS = k.Spot.S; k.AwayDist = k.Dist; k.AwayDriven = 0; }
            if (!k.Away) return;
            k.AwayDriven += Math.Abs(k.Speed) * Dt;
            if (!k.Grounded) return;
            double gain = k.Dist - k.AwayDist;
            bool joined = k.Spot.Off < 0;
            if (!joined)
            {
                // Is this a different stretch of road from the one being followed?
                int near = Track.Land.RoadNear(k.X, k.Z);
                if (near < 0 || Math.Abs(near - k.Spot.Hint) < 20) return;
                var p = Track.Main.Project(k.X, k.Z, near);
                var m = Track.Main.At(p.s);
                if (Math.Abs(p.l) > m.Hw || Math.Abs(m.Y - k.Y) > 3) return;
                double ahead = M.Mod(p.s - k.Spot.S, L), jump = ahead < L - 1900 ? ahead : ahead - L;
                gain += jump;
                if (gain - k.AwayDriven < Track.MaxCut || Options.Roam)
                {
                    k.Dist += jump;
                    k.Spot = Track.Locate(k.X, k.Z, p.i, k.Y);
                    joined = true;
                }
            }
            if (joined && (gain - k.AwayDriven < Track.MaxCut || Options.Roam))
            {
                k.Away = false;
                k.Skipped = 0;
            }
            else if ((k.Skipped += Dt) > 0.6)
            {
                emit(new GameEvent(EventType.Skipped, k.Id));
                k.Dist = k.AwayDist;
                Rescue(k, k.AwayS);
            }
        }

        /// <summary>A balloon sets fallen karts back down on the road, past the canyon if that is where they fell.</summary>
        private void Rescue(Kart k, double s)
        {
            Drop(k, s);
            k.Y = k.Py = k.Y + 7;
            k.Leap(0);
            k.Safe = 2;
            emit(new GameEvent(EventType.Rescue, k.Id));
        }

        public void Respawn(Kart k)
        {
            Drop(k, k.Spot.S);
            k.Safe = 1.5;
            emit(new GameEvent(EventType.Respawn, k.Id));
        }

        private void Drop(Kart k, double s)
        {
            var c = Track.Def.Canyon;
            double dist = k.Dist, over = s > c.S && s < c.Land + 8 ? c.Land + 8 - s : 0;
            k.Put(Track, s + over, 0);
            k.Dist = dist + over;
            k.Lost = false;
            k.Away = false;
            k.Skipped = 0;
        }

        private void Collide()
        {
            const double R = Tune.Radius * 2;
            for (int i = 0; i < Karts.Count; i++)
            {
                for (int j = i + 1; j < Karts.Count; j++)
                {
                    Kart a = Karts[i], b = Karts[j];
                    double dx = b.X - a.X, dz = b.Z - a.Z, d = M.Hypot(dx, dz);
                    if (d >= R || Math.Abs(a.Y - b.Y) > 1.6) continue;
                    double nx = d > 0.01 ? dx / d : 1, nz = d > 0.01 ? dz / d : 0, push = (R - d) / 2;
                    a.X -= nx * push; a.Z -= nz * push;
                    b.X += nx * push; b.Z += nz * push;
                    double av = (M.Sin(a.Dir) * a.Speed + a.Kx) * nx + (M.Cos(a.Dir) * a.Speed + a.Kz) * nz;
                    double bv = (M.Sin(b.Dir) * b.Speed + b.Kx) * nx + (M.Cos(b.Dir) * b.Speed + b.Kz) * nz;
                    double closing = av - bv;
                    if (closing <= 0.5) continue;
                    double kick = M.Clamp(closing * 0.7, 1.5, 9);
                    a.Kx -= nx * kick; a.Kz -= nz * kick;
                    b.Kx += nx * kick; b.Kz += nz * kick;
                    if (closing > 2.5) emit(new GameEvent(EventType.Bump, a.Id, other: b.Id));
                }
            }
        }

        // ---- Items ----

        private void HoldItem(Kart k, in Input input)
        {
            if (k.Roulette > 0)
            {
                k.Roulette -= Dt;
                if (k.Roulette <= 0)
                {
                    k.Item = Items.Roll(rng, k.Place, Karts.Count);
                    emit(new GameEvent(EventType.GotItem, k.Id, item: k.Item));
                }
            }
            bool pressed = input.Item && !k.ItemHeld;
            k.ItemHeld = input.Item;
            if (k.Spin > 0 || k.Roulette > 0) { k.Guard = false; return; }
            if (k.Guard && !input.Item)
            {
                k.Guard = false;
                if (k.Item == ItemId.Jelly) Use(k, input.Flip);
            }
            else if (pressed && k.Item == ItemId.Jelly && !input.Flip)
            {
                k.Guard = true;
                emit(new GameEvent(EventType.Guard, k.Id));
            }
            else if (pressed && k.Item != ItemId.None) Use(k, input.Flip);
        }

        private void Use(Kart k, bool flip)
        {
            var item = k.Item;
            k.Item = ItemId.None;
            emit(new GameEvent(EventType.UseItem, k.Id, item: item));
            double bx = -M.Sin(k.Dir), bz = -M.Cos(k.Dir);
            switch (item)
            {
                case ItemId.Spring:
                    k.Leap(14);
                    k.Spring = 1.1;
                    k.GiveBoost(1.25, 1.05);
                    break;
                case ItemId.Jelly:
                    var j = new Jelly { Id = nextId++, Owner = k.Id, FromX = k.X, FromY = k.Y + 1.6, FromZ = k.Z };
                    if (flip)
                    {
                        j.S = M.Mod(k.Spot.S + Items.JellyLob + k.Speed * Items.JellyFly, Track.Length);
                        double hw = Track.Main.At(j.S).Hw - 1.5;
                        j.L = M.Clamp(k.Spot.L, -hw, hw);
                        var p = Track.Place(j.S, j.L);
                        j.X = p.X; j.Y = p.Y; j.Z = p.Z;
                        j.Fly = Items.JellyFly;
                    }
                    else
                    {
                        j.S = k.Spot.S - 3.4;
                        j.L = k.Spot.L;
                        j.X = k.X + bx * 3.4;
                        j.Z = k.Z + bz * 3.4;
                        j.Y = Track.Locate(j.X, j.Z, k.Spot.Hint, k.Y).Y;
                    }
                    Jellies.Add(j);
                    if (Jellies.Count > 20) Jellies.RemoveAt(0);
                    break;
                case ItemId.Kazoo:
                    var blast = new Blast { Id = nextId++, Owner = k.Id, X = k.X, Y = k.Y, Z = k.Z };
                    blast.Hit.Add(k.Id);
                    Blasts.Add(blast);
                    break;
                case ItemId.Bubble:
                    k.Shield = 8;
                    break;
                case ItemId.Swirl:
                    Kart target = null;
                    if (!flip) foreach (var o in Karts)
                        if (o.Place < k.Place && o.Finished == 0 && (target == null || o.Place > target.Place)) target = o;
                    int way = flip ? -1 : 1;
                    Swirls.Add(new Swirl
                    {
                        Id = nextId++, X = k.X - bx * 3 * way, Y = k.Y, Z = k.Z - bz * 3 * way, Px = k.X, Pz = k.Z, S = k.Spot.S, L = k.Spot.L,
                        Owner = k.Id, Target = target?.Id ?? -1, Way = way,
                    });
                    break;
                default:
                    Kart victim = null;
                    foreach (var o in Karts)
                    {
                        if (o == k || o.Item == ItemId.None || o.Item == ItemId.Copycat || o.Finished != 0) continue;
                        if (victim == null || Math.Abs(o.Dist - k.Dist) < Math.Abs(victim.Dist - k.Dist)) victim = o;
                    }
                    var got = victim != null ? victim.Item : (ItemId)M.Floor(rng.Next() * 5);
                    if (victim != null) victim.Item = ItemId.None;
                    k.Item = got;
                    emit(new GameEvent(EventType.Steal, k.Id, other: victim?.Id ?? -1, item: got));
                    break;
            }
        }

        private void Hit(Kart k, int by, ItemId item)
        {
            if (k.Safe > 0 || k.Finished != 0) return;
            if (k.Shield > 0)
            {
                k.Shield = 0;
                k.Safe = 0.8;
                emit(new GameEvent(EventType.Blocked, k.Id));
                return;
            }
            if (item == ItemId.Jelly)
            {
                k.Sticky = 1.5;
                k.Safe = 2.6;
            }
            else
            {
                k.Spin = 1.15;
                k.Safe = 3;
                k.Leap(9);
                k.Glide = false;
            }
            k.Boost = 0;
            k.Coins = Math.Max(0, k.Coins - Items.CoinDrop);
            k.Guard = false;
            k.CancelDrift();
            emit(new GameEvent(EventType.Hit, k.Id, other: by, item: item));
        }

        private void StepItems()
        {
            double L = Track.Length;
            foreach (var b in Boxes)
            {
                if (b.Wait > 0) { b.Wait -= Dt; continue; }
                foreach (var k in Karts)
                {
                    if (M.Sq(k.X - b.X) + M.Sq(k.Z - b.Z) >= 4.6 || Math.Abs(k.Y - b.Y) >= 3.4) continue;
                    b.Wait = 2.5;
                    emit(new GameEvent(EventType.Box, k.Id));
                    if (k.Item == ItemId.None && k.Roulette <= 0 && k.Finished == 0) k.Roulette = 1.3;
                    break;
                }
            }

            foreach (var c in Coins)
            {
                if (c.Wait > 0) { c.Wait -= Dt; continue; }
                foreach (var k in Karts)
                {
                    if (M.Sq(k.X - c.X) + M.Sq(k.Z - c.Z) >= 3.6 || Math.Abs(k.Y - c.Y) >= 3) continue;
                    c.Wait = 7;
                    if (k.Coins < Items.CoinMax) k.Coins++;
                    emit(new GameEvent(EventType.Coin, k.Id));
                    break;
                }
            }

            for (int i = 0; i < Jellies.Count;)
            {
                if (StepJelly(Jellies[i])) i++;
                else Jellies.RemoveAt(i);
            }
            foreach (var w in Swirls) StepSwirl(w, L);
            Swirls.RemoveAll(w => w.Age >= Items.SwirlLife);

            foreach (var b in Blasts)
            {
                b.Age += Dt;
                var o = Karts[b.Owner];
                b.X = o.X; b.Y = o.Y; b.Z = o.Z;
                double r = Items.BlastRadius * M.Clamp(b.Age / Items.BlastTime, 0, 1);
                foreach (var k in Karts)
                {
                    if (b.Hit.Contains(k.Id) || M.Hypot(k.X - b.X, k.Z - b.Z) > r) continue;
                    b.Hit.Add(k.Id);
                    if (Math.Abs(k.Y - b.Y) < 2.6) Hit(k, b.Owner, ItemId.Kazoo);
                }
                Jellies.RemoveAll(j => M.Hypot(j.X - b.X, j.Z - b.Z) <= r && Math.Abs(j.Y - b.Y) <= 5);
                Swirls.RemoveAll(w => w.Owner != b.Owner && M.Hypot(w.X - b.X, w.Z - b.Z) <= r);
            }
            Blasts.RemoveAll(b => b.Age >= Items.BlastTime);
        }

        /// <summary>False once the goo is used up.</summary>
        private bool StepJelly(Jelly j)
        {
            if (j.Fly > 0) { j.Fly -= Dt; return true; }
            j.Age += Dt;
            if (j.Age > Items.JellyLife) return false;
            foreach (var k in Karts)
            {
                if (k.Id == j.Owner && j.Age < 1) continue;
                // Hopping or springing over the goo is the counter.
                if (M.Sq(k.X - j.X) + M.Sq(k.Z - j.Z) < Items.JellyRadius * Items.JellyRadius && Math.Abs(k.Y - j.Y) < 0.8 && k.Safe <= 0)
                {
                    Hit(k, j.Owner, ItemId.Jelly);
                    return false;
                }
            }
            return true;
        }

        private void StepSwirl(Swirl w, double L)
        {
            w.Age += Dt;
            w.Px = w.X; w.Pz = w.Z;
            var target = w.Target >= 0 ? Karts[w.Target] : null;
            w.S = M.Mod(w.S + (w.Way > 0 ? Items.SwirlSpeed : -30) * Dt, L);
            bool close = target != null && Bot.InFront(target.Spot.S, w.S, L, 40);
            double aim = w.Way < 0 ? w.L : close ? target.Spot.L : Track.LineAt(w.S);
            w.L = M.Lerp(w.L, aim, M.Damp(close ? 3.2 : 1.5, Dt));
            var p = Track.Place(w.S, w.L);
            w.X = p.X; w.Z = p.Z;
            w.Y = Track.IsGap(w.S) ? Track.Main.At(w.S).Y : p.Y;
            foreach (var k in Karts)
            {
                if (k.Id == w.Owner && w.Age < 1.5) continue;
                if (M.Sq(k.X - w.X) + M.Sq(k.Z - w.Z) >= Items.SwirlRadius * Items.SwirlRadius || Math.Abs(k.Y - w.Y) >= 3.2) continue;
                if (k.Guard && w.Way > 0)
                {
                    // Goo held behind the kart soaks it up.
                    k.Guard = false;
                    k.Item = ItemId.None;
                    emit(new GameEvent(EventType.Blocked, k.Id));
                }
                else Hit(k, w.Owner, ItemId.Swirl);
                w.Age = 99;
                break;
            }
            int goo = Jellies.FindIndex(j => j.Fly <= 0 && M.Sq(j.X - w.X) + M.Sq(j.Z - w.Z) < 9 && j.Owner != w.Owner);
            if (goo < 0) return;
            Jellies.RemoveAt(goo);
            w.Age = 99;
        }

        // ---- Laps and places ----

        private void Progress()
        {
            if (Options.Roam) return;
            foreach (var k in Karts)
            {
                int lap = M.Floor(k.Dist / Track.Length) + 1;
                if (lap <= k.Lap) continue;
                k.Lap = lap;
                if (k.Finished != 0) continue;
                if (lap > Laps)
                {
                    k.Finished = Time;
                    k.Place = ++finishers;
                    emit(new GameEvent(EventType.Finish, k.Id, k.Place));
                }
                else if (lap > 1) emit(new GameEvent(EventType.Lap, k.Id, lap));
            }
            Rank();
        }

        private static bool Ahead(Kart a, Kart b)
        {
            if (a.Finished != 0 && b.Finished != 0) return a.Finished < b.Finished;
            if (a.Finished != 0 || b.Finished != 0) return a.Finished != 0;
            return a.Dist > b.Dist;
        }

        private void Rank()
        {
            // An insertion sort keeps ties in kart order, and the list is nearly sorted already.
            Order.Clear();
            foreach (var k in Karts)
            {
                int at = Order.Count;
                while (at > 0 && Ahead(k, Order[at - 1])) at--;
                Order.Insert(at, k);
            }
            for (int i = 0; i < Order.Count; i++)
            {
                var k = Order[i];
                if (k.Place > i + 1 && Time > 2 && k.Finished == 0) emit(new GameEvent(EventType.Overtake, k.Id, i + 1));
                k.Place = i + 1;
            }
        }
    }
}
