using System;

namespace SplitRush.Sim
{
    /// <summary>Every number that shapes how driving feels lives here.</summary>
    public static class Tune
    {
        /// <summary>Top speed is in metres a second, at 150 horsepower.</summary>
        public const double TopSpeed = 60, Accel = 34, Brake = 80, Coast = 14, Reverse = 15;
        /// <summary>How fast the wheels answer the stick, and how fast they straighten.</summary>
        public const double SteerIn = 8, SteerOut = 11;
        public const double TurnSlow = 2.3, TurnFast = 0.98, TurnBrake = 1.35, TurnScrub = 0.07;
        public const double DriftMinSpeed = 19;
        /// <summary>A drift follows the bend by itself, between these turning rates. Steering tightens or widens it by the range.</summary>
        public const double DriftLeast = 0.05, DriftMost = 1.8, DriftRange = 0.45;
        /// <summary>How many seconds ahead it looks for the bend, and how close to the edge of the road it leans back in.</summary>
        public const double DriftSight = 0.4, DriftRoom = 7;
        /// <summary>Turning rate of a drift away from the road, where there is no bend to follow.</summary>
        public const double DriftFree = 0.5;
        /// <summary>How far the back end hangs out, and a small sideways push as it lets go.</summary>
        public const double DriftAngle = 0.27, DriftKick = 2;
        /// <summary>A little extra angle as a drift begins, and for how many seconds.</summary>
        public const double DriftSwing = 0.14, DriftSwingTime = 0.7;
        /// <summary>Seconds of charge for each tier, and the boost each one pays out. Short bends give one, long bends all three.</summary>
        public static readonly double[] DriftTiers = { 0.7, 1.5, 2.5 }, DriftBoosts = { 0.5, 1, 1.7 };
        public const double DriftPower = 0.78, BoostTop = 1.32, BoostAccel = 125;
        public const double PadBoost = 1.0, TrickBoost = 0.9, StartBoost = 1.4, SlipBoost = 1.0;
        // A hop is a quick snap. Jumps off ramps hang for about a second.
        public const double Hop = 6, GravityHop = 40, GravityUp = 22, GravityTop = 18, GravityDown = 25, GravityGlide = 17;
        public const double Boing = 14.5, Launch = 11, AirTurn = 0.5;
        public const double GrassTop = 0.56, TrailTop = 0.72, WaterTop = 0.66;
        /// <summary>Hills steeper than this are walls, and gentler ones slow or speed you off the road.</summary>
        public const double Steep = 0.95, Slope = 17;
        public const double Radius = 1.15;
        /// <summary>The choices of horsepower, and how fast each one is next to 150.</summary>
        public static readonly int[] Powers = { 50, 100, 150, 200 };
        public static readonly double[] Paces = { 0.8, 0.9, 1, 1.5 };
        public static double Pace(int power) => Paces[Array.IndexOf(Powers, power)];
    }

    public struct Input
    {
        /// <summary>-1 left to 1 right.</summary>
        public double Steer;
        public double Throttle, Brake;
        public bool Drift, Item;
        /// <summary>Send the item the other way: lob goo ahead, or a Swirlwind behind.</summary>
        public bool Flip;
        public bool Look;
    }

    public enum RaceEvent
    {
        Boing, Launch, Guard, Rescue, Skipped, Splash, Hop, Land, Trick, Pad, Slip, Wall, Respawn, StartBoost, StartStall,
        DriftTier, DriftBoost, Bump, Hit, Blocked, Box, GotItem, UseItem, Steal, Lap, Finish, Count, Overtake,
    }

    /// <summary>Something that happened in the race, for the view and the sound to react to.</summary>
    public struct GameEvent
    {
        public RaceEvent Type;
        public int Kart;
        /// <summary>The other kart in a bump, a hit or a steal.</summary>
        public int Other;
        /// <summary>Drift tier, lap, place or countdown number.</summary>
        public int N;
        public double Power;
        public ItemId Item;

        public GameEvent(RaceEvent type, int kart, int n = 0, int other = -1, double power = 0, ItemId item = ItemId.None)
        {
            Type = type; Kart = kart; N = n; Other = other; Power = power; Item = item;
        }
    }

    public sealed class Kart
    {
        public readonly int Id;
        public readonly bool Bot;
        public double X, Y, Z, Px, Py, Pz;
        /// <summary>Direction of travel, and the smoothed direction the body faces.</summary>
        public double Dir, Yaw, Pyaw;
        public double Speed, Vy;
        /// <summary>Knockback velocity that fades out.</summary>
        public double Kx, Kz;
        public bool Grounded = true;
        public double Air;
        public bool Trick;
        /// <summary>Hanging from a balloon after the canyon ramp.</summary>
        public bool Glide;
        /// <summary>In the air from a hop, not a jump.</summary>
        public bool Hopping;
        /// <summary>Fell into the canyon and is waiting to be lifted out.</summary>
        public bool Lost;
        /// <summary>Holding goo behind the kart.</summary>
        public bool Guard;
        /// <summary>Lean of the body while sliding, in radians.</summary>
        public double Slide;
        public double Steer;

        /// <summary>-1 or 1 while drifting left or right.</summary>
        public int Drift;
        /// <summary>Seconds since this drift began.</summary>
        public double DriftAge;
        /// <summary>How hard this drift turns by itself, before any steering.</summary>
        public double DriftTurn;
        public double Charge;
        public int Tier;
        private bool driftHeld;

        public double Boost, BoostPower = 1, Spin, Sticky, Safe, Shield, Spring, Slip, Stuck;
        /// <summary>Where the road was left, and how far has been driven since.</summary>
        public bool Away;
        public double AwayS, AwayDist, AwayDriven;
        /// <summary>Seconds spent on a part of the road that skips too much of the lap.</summary>
        public double Skipped;
        /// <summary>Time since the hedge was touched, and the way back to the road.</summary>
        private double brushed, hedgeX, hedgeZ;

        public ItemId Item = ItemId.None;
        public double Roulette;
        public bool ItemHeld;

        public Spot Spot;
        /// <summary>Total distance raced, across all laps.</summary>
        public double Dist;
        public int Lap;
        public int Place = 1;
        public double Finished;
        public double TopScale = 1;
        public bool Look;

        /// <summary>Scales the engine and the brakes.</summary>
        public readonly double Pace;
        /// <summary>How fast the kart would go at 150 horsepower. Sounds and speed lines follow this.</summary>
        public double Effort => Speed / Pace;

        public Kart(int id, bool bot, double pace = 1) { Id = id; Bot = bot; Pace = pace; }

        public bool Slowed => Spin > 0 || Sticky > 0;

        /// <summary>How far into the opening whip of a drift: 0 to 1 and back to 0.</summary>
        public double Swing => Drift != 0 && DriftAge < Tune.DriftSwingTime ? M.Sq(M.Sin(Math.PI * DriftAge / Tune.DriftSwingTime)) : 0;

        public void Put(Track track, double s, double l)
        {
            var p = track.Place(s, l);
            X = Px = p.X;
            Y = Py = p.Y;
            Z = Pz = p.Z;
            Dir = Yaw = Pyaw = p.Yaw;
            Speed = Vy = Kx = Kz = 0;
            CancelDrift();
            Boost = Spin = Sticky = Stuck = 0;
            Glide = Trick = Guard = false;
            Grounded = true;
            Hopping = false;
            Air = Slide = Steer = 0;
            Spot = track.Locate(X, Z, track.Main.Idx(M.Round(s / track.Main.Step)));
        }

        public void GiveBoost(double t, double power = 1)
        {
            BoostPower = Boost > 0 ? Math.Max(BoostPower, power) : power;
            Boost = Math.Max(Boost, t);
        }

        public void CancelDrift()
        {
            Drift = Tier = 0;
            Charge = 0;
        }

        public void Step(double dt, in Input input, Track track, Action<GameEvent> emit)
        {
            Px = X; Py = Y; Pz = Z; Pyaw = Yaw;
            Look = input.Look;
            Boost = Math.Max(0, Boost - dt);
            Spin = Math.Max(0, Spin - dt);
            Sticky = Math.Max(0, Sticky - dt);
            Safe = Math.Max(0, Safe - dt);
            Shield = Math.Max(0, Shield - dt);
            Spring = Math.Max(0, Spring - dt);

            int control = Spin > 0 ? 0 : 1;
            double steerIn = M.Clamp(input.Steer, -1, 1) * control;
            double easing = steerIn == 0 || Math.Sign(steerIn) != Math.Sign(Steer) ? Tune.SteerOut : Tune.SteerIn;
            Steer = M.Lerp(Steer, steerIn, M.Damp(easing, dt));

            DriftTurn = Follow(track);
            Drifting(dt, input, steerIn, emit);
            Accelerate(dt, input, control);
            Turn(dt, input);

            // Move along the direction of travel, plus any knockback.
            double fx = M.Sin(Dir), fz = M.Cos(Dir);
            X += (fx * Speed + Kx) * dt;
            Z += (fz * Speed + Kz) * dt;
            double fade = M.Damp(4.5, dt);
            Kx -= Kx * fade;
            Kz -= Kz * fade;

            var before = Spot;
            Spot = track.Locate(X, Z, before.Hint, Y);
            Obstacles(before, track);
            if (Spot.Out > 0) HitWall(dt, track, emit);
            if (Spot.Surface == Surface.Water && before.Surface != Surface.Water) emit(new GameEvent(RaceEvent.Splash, Id));
            Vertical(dt, before, track, emit);

            double ds = Spot.S - before.S;
            ds = M.Mod(ds + track.Length / 2, track.Length) - track.Length / 2;
            Dist += ds;

            if (Grounded && Spot.Surface == Surface.Road && track.PadAt(Spot.S, Spot.L) && Spin <= 0)
            {
                if (Boost < Tune.PadBoost - 0.35) emit(new GameEvent(RaceEvent.Pad, Id));
                GiveBoost(Tune.PadBoost, 1);
            }
            if (Y - Spot.Y < 0.9 && Vy < 6 && track.BoingAt(X, Z))
            {
                Leap(Tune.Boing);
                emit(new GameEvent(RaceEvent.Boing, Id));
            }
        }

        /// <summary>Trees, houses and steep hillsides count as walls.</summary>
        private void Obstacles(in Spot before, Track track)
        {
            if (Spot.Off < 5) return;
            var hit = track.Land.Touching(X, Z, Y, Tune.Radius);
            if (hit != null)
            {
                double dx = X - hit.X, dz = Z - hit.Z, d = M.Hypot(dx, dz);
                if (d == 0) d = 1;
                Block(dx / d, dz / d, hit.R + Tune.Radius - d);
                return;
            }
            if (!Grounded || Spot.Surface == Surface.Void) return;
            double mx = X - Px, mz = Z - Pz, moved = M.Hypot(mx, mz);
            if (moved < 0.01) return;
            double rise = (Spot.Y - before.Y) / moved;
            if (rise > Tune.Steep)
            {
                int hint = Spot.Hint;
                double sx = track.Locate(X + 1.5, Z, hint, Y).Y - track.Locate(X - 1.5, Z, hint, Y).Y;
                double sz = track.Locate(X, Z + 1.5, hint, Y).Y - track.Locate(X, Z - 1.5, hint, Y).Y;
                double g = M.Hypot(sx, sz);
                if (g == 0) g = 1;
                double nx = g > 0.01 ? -sx / g : -mx / moved, nz = g > 0.01 ? -sz / g : -mz / moved;
                Block(nx, nz, Math.Max(0.05, -(mx * nx + mz * nz)));
            }
            else if (Boost <= 0) Speed -= M.Clamp(rise, -0.6, 0.9) * Tune.Slope * Math.Sign(Speed) * (1.0 / 60);
        }

        private void Block(double nx, double nz, double depth)
        {
            Spot.Nx = nx;
            Spot.Nz = nz;
            Spot.Tx = -nz;
            Spot.Tz = nx;
            Spot.Out = depth;
            if (M.Sin(Dir) * Spot.Tx + M.Cos(Dir) * Spot.Tz < 0) { Spot.Tx *= -1; Spot.Tz *= -1; }
        }

        /// <summary>Leave the ground with a spring.</summary>
        public void Leap(double vy)
        {
            Vy = vy;
            Grounded = false;
            Air = 0;
            Trick = false;
            Hopping = false;
        }

        /// <summary>The turning rate that carries a drift round the bend ahead in the lane it is in, but not onto the grass.</summary>
        private double Follow(Track track)
        {
            if (Drift == 0) return 0;
            if (Spot.Off > 12) return Tune.DriftFree;
            double v = Math.Min(Speed, Tune.TopSpeed), at = Spot.S + 4 + Speed * Tune.DriftSight;
            var p = track.Main.At(M.Mod(at, track.Length));
            double room = p.Hw - Tune.DriftRoom, l = M.Clamp(Spot.L, -room, room);
            double x = p.X + p.Rx * l - X, z = p.Z + p.Rz * l - Z;
            double right = -M.AngDiff(M.Atan2(x, z), Dir);
            // Near the edge it leans back towards the road, even against the stick.
            double least = Math.Abs(Spot.L) > room ? -Tune.DriftRange : Tune.DriftLeast;
            return M.Clamp(2 * v * M.Sin(M.Clamp(right, -1.5, 1.5)) / Math.Max(4, M.Hypot(x, z)) * Drift, least, Tune.DriftMost);
        }

        private void Drifting(double dt, in Input input, double steer, Action<GameEvent> emit)
        {
            bool pressed = input.Drift && !driftHeld;
            driftHeld = input.Drift;

            if (pressed && !Grounded && Air > 0.08 && !Trick && !Lost && Spin <= 0 && Drift == 0 && Vy > -9)
            {
                Trick = true;
                emit(new GameEvent(RaceEvent.Trick, Id));
            }
            if (pressed && Grounded && Spin <= 0)
            {
                Leap(Tune.Hop);
                Hopping = true;
                emit(new GameEvent(RaceEvent.Hop, Id));
            }
            // Drift starts as soon as the button and a direction are both held.
            if (Drift == 0 && input.Drift && Math.Abs(steer) > 0.3 && Speed > Tune.DriftMinSpeed && Spin <= 0 && Sticky <= 0 && !Glide && (Grounded || Air < 0.3))
            {
                Drift = Math.Sign(steer);
                Charge = DriftAge = 0;
                Tier = 0;
                // The back end swings out before the tyres bite.
                Kx += M.Cos(Dir) * Drift * Tune.DriftKick;
                Kz -= M.Sin(Dir) * Drift * Tune.DriftKick;
            }
            if (Drift == 0) return;
            DriftAge += dt;
            if (Spin > 0 || Speed < Tune.DriftMinSpeed * 0.75 || Sticky > 0) { CancelDrift(); return; }
            if (!input.Drift)
            {
                if (Tier > 0)
                {
                    GiveBoost(Tune.DriftBoosts[Tier - 1], Tune.DriftPower);
                    emit(new GameEvent(RaceEvent.DriftBoost, Id, Tier));
                }
                CancelDrift();
                return;
            }
            if (!Grounded) return;
            double tight = steer * Drift, onGrass = Spot.Surface == Surface.Road ? 1 : 0.5;
            // Faster karts are through a bend sooner, so they charge sooner too.
            Charge += dt * Pace * onGrass * (tight > -0.3 ? 1 : 0.6);
            int tier = 0;
            foreach (double t in Tune.DriftTiers) if (Charge >= t) tier++;
            if (tier > Tier)
            {
                Tier = tier;
                emit(new GameEvent(RaceEvent.DriftTier, Id, tier));
            }
        }

        private void Accelerate(double dt, in Input input, int control)
        {
            double top = Tune.TopSpeed * Pace * TopScale;
            bool boosting = Boost > 0 && Spin <= 0;
            if (boosting) top *= 1 + (Tune.BoostTop - 1) * BoostPower;
            else if (Grounded)
            {
                if (Spot.Surface == Surface.Grass) top *= Tune.GrassTop;
                if (Spot.Surface == Surface.Trail) top *= Tune.TrailTop;
                if (Spot.Surface == Surface.Water) top *= Tune.WaterTop;
                if (Drift == 0) top *= 1 - Tune.TurnScrub * Math.Abs(Steer);
            }
            if (Sticky > 0) top *= 0.4;
            if (Spin > 0) top *= 0.22;

            double gas = M.Clamp(input.Throttle, 0, 1) * control, brake = M.Clamp(input.Brake, 0, 1) * control;
            if (!Grounded && !boosting)
            {
                Speed -= Speed * 0.05 * dt;
                return;
            }
            if (brake > 0.1 && Speed > 0.5)
            {
                // The brake always wins, so tapping it tucks the nose in.
                Speed = Math.Max(0, Speed - Tune.Brake * Pace * (gas > 0.1 ? 0.55 : 1) * brake * dt);
            }
            else if (Speed > top)
            {
                // Bleed extra speed gently after a boost, quickly in grass or goo.
                double rate = Slowed ? 50 : Spot.Surface == Surface.Grass ? 34 : 19;
                Speed = Math.Max(top, Speed - rate * Pace * dt);
            }
            else if (boosting) Speed = Math.Min(top, Speed + Tune.BoostAccel * Pace * dt);
            else if (brake > 0.1) Speed = Math.Max(-Tune.Reverse, Speed - 18 * brake * dt);
            else if (gas > 0)
            {
                double push = Tune.Accel * Pace * (1.15 - 0.85 * M.Smooth(0.3, 1.02, Speed / top));
                Speed = Math.Min(top, Speed + push * gas * dt * (Speed < 0 ? 3 : 1));
            }
            else Speed -= Math.Sign(Speed) * Math.Min(Math.Abs(Speed), Tune.Coast * dt);
        }

        private void Turn(double dt, in Input input)
        {
            double v = Math.Abs(Speed), rate;
            if (Drift != 0) rate = Drift * (DriftTurn + Tune.DriftRange * Steer * Drift);
            else
            {
                rate = Steer * M.Lerp(Tune.TurnSlow, Tune.TurnFast, M.Smooth(9, 48, v)) * M.Clamp(v / 4, 0, 1) * (Speed < 0 ? -1 : 1);
                if (input.Brake > 0.1 && Speed > 5) rate *= Tune.TurnBrake;
            }
            // The turning circle stays the same at any speed, so neither a boost nor 200 horsepower throws you wide.
            rate *= Math.Max(1, v / Tune.TopSpeed);
            if (!Grounded && Drift == 0) rate *= Tune.AirTurn;
            brushed = Math.Max(0, brushed - dt);
            if (brushed > 0)
            {
                // Holding the stick into the hedge slides along it instead of digging in.
                double right = -M.Cos(Dir) * hedgeX + M.Sin(Dir) * hedgeZ;
                if (rate * right < 0) rate *= 0.12;
            }
            // Steering right is a clockwise turn seen from above, so yaw goes down.
            Dir -= rate * dt;
            Slide = M.Lerp(Slide, Drift * (Tune.DriftAngle * (1 + 0.35 * Steer * Drift) + Tune.DriftSwing * Swing), M.Damp(Drift != 0 ? 12 : 7, dt));
            // The nose leads into the turn, then the kart follows it.
            double nose = Dir - (Drift == 0 ? M.Clamp(rate, -2, 2) * 0.13 : 0);
            Yaw += M.AngDiff(nose, Yaw) * M.Damp(18, dt);
        }

        private void HitWall(double dt, Track track, Action<GameEvent> emit)
        {
            var w = Spot;
            brushed = 0.35;
            hedgeX = w.Nx;
            hedgeZ = w.Nz;
            X += w.Nx * w.Out;
            Z += w.Nz * w.Out;
            double vx = M.Sin(Dir) * Speed, vz = M.Cos(Dir) * Speed;
            double into = -(vx * w.Nx + vz * w.Nz);
            // Knockback towards the hedge stops too.
            double kInto = -(Kx * w.Nx + Kz * w.Nz);
            if (kInto > 0) { Kx += w.Nx * kInto; Kz += w.Nz * kInto; }
            if (into > 0)
            {
                double abs = Math.Abs(Speed), frac = into / (abs == 0 ? 1 : abs);
                double back = M.Clamp(into * 0.5, 1, 10);
                Kx += w.Nx * back;
                Kz += w.Nz * back;
                if (into > 5)
                {
                    emit(new GameEvent(RaceEvent.Wall, Id, power: into));
                    CancelDrift();
                }
                Speed *= 1 - 0.6 * frac * frac;
            }
            // Ease the nose back along the track so nobody gets wedged.
            if (Speed > 0)
            {
                int fwd = M.Sin(Dir) * w.Tx + M.Cos(Dir) * w.Tz >= -0.6 ? 1 : -1;
                double along = M.Atan2(w.Tx * fwd + w.Nx * 0.25, w.Tz * fwd + w.Nz * 0.25);
                Dir += M.AngDiff(along, Dir) * M.Damp(into > 5 ? 12 : 6, dt);
            }
            Spot = track.Locate(X, Z, w.Hint, Y);
        }

        private void Vertical(double dt, in Spot before, Track track, Action<GameEvent> emit)
        {
            double ground = Spot.Y, climb = M.Clamp((ground - before.Y) / dt, -40, 40);
            double lip = track.Def.Canyon.S + track.Def.Canyon.Len;
            if (before.S <= lip && Spot.S > lip && Spot.S < lip + 10 && Spot.Off < 3 && Y - before.Y < 1.5)
            {
                // The canyon ramp always throws far enough, however slowly you got here.
                Leap(Tune.Launch);
                Glide = true;
                Speed = Math.Max(Speed, Tune.TopSpeed * 1.02);
                CancelDrift();
                emit(new GameEvent(RaceEvent.Launch, Id));
            }
            if (Spot.Surface == Surface.Void && Y < Spot.Deck - 13)
            {
                Y = Py = Spot.Deck - 13;
                Lost = true;
                return;
            }
            double g = Glide ? Tune.GravityGlide : Hopping ? Tune.GravityHop : Air > 0.12 && Math.Abs(Vy) < 4 ? Tune.GravityTop : Vy > 0 ? Tune.GravityUp : Tune.GravityDown;
            Vy -= g * dt;
            if (Glide) Vy = Math.Max(Vy, -13);
            double next = Y + Vy * dt;
            if (Grounded)
            {
                double drop = Y - ground;
                // Small dips keep the wheels down. Ramp lips are big drops, so they launch.
                if (next <= ground || drop < 0.32)
                {
                    Y = ground;
                    Vy = M.Clamp(climb, -20, 15);
                    return;
                }
                Leap(Vy);
            }
            Air += dt;
            if (next <= ground)
            {
                double fall = Math.Max(0, M.Clamp(climb, -20, 15) - Vy);
                Y = ground;
                Glide = false;
                if (Trick)
                {
                    GiveBoost(Tune.TrickBoost, 1);
                    Trick = false;
                }
                if (Air > 0.3) emit(new GameEvent(RaceEvent.Land, Id, power: fall));
                Air = 0;
                Vy = M.Clamp(climb, -20, 15);
                Grounded = true;
                return;
            }
            Y = next;
        }
    }
}
