using System.Collections.Generic;

namespace SplitRush.Sim
{
    public enum ItemId { None = -1, Spring, Jelly, Kazoo, Bubble, Swirl, Copycat }

    public sealed class ItemBox { public int Id; public double X, Y, Z, S, L, Wait; }
    public sealed class Coin { public int Id; public double X, Y, Z, S, Wait; }
    public sealed class Jelly { public int Id, Owner; public double X, Y, Z, S, L, Age, Fly, FromX, FromY, FromZ; }
    public sealed class Swirl { public int Id, Owner, Target, Way; public double X, Y, Z, Px, Pz, S, L, Age; }
    public sealed class Blast { public int Id, Owner; public double X, Y, Z, Age; public readonly HashSet<int> Hit = new HashSet<int>(); }

    public static class Items
    {
        public const int Count = 6;
        public static readonly string[] Names = { "Boing Spring", "Jelly Splat", "Kazoo Blast", "Bubble Shield", "Swirlwind", "Copycat" };

        public const int CoinMax = 10, CoinDrop = 3;
        public const double CoinEach = 0.006;
        public const double BlastRadius = 18, BlastTime = 0.45;
        public const double SwirlSpeed = 90, SwirlLife = 7, SwirlRadius = 2.3;
        public const double JellyRadius = 2.2, JellyLife = 45, JellyLob = 40, JellyFly = 0.75;

        /// <summary>Odds for the front of the race and the back. Places in between are blended.</summary>
        private static readonly double[] Front = { 1, 4, 1.2, 3.4, 0, 0.4 }, Back = { 4.2, 0.3, 2.2, 0.8, 3.6, 1.8 };

        public static ItemId Roll(Rng rng, int place, int field)
        {
            double t = field > 1 ? (double)(place - 1) / (field - 1) : 0, sum = 0;
            for (int i = 0; i < Count; i++) sum += Front[i] * (1 - t) + Back[i] * t;
            double r = rng.Next() * sum;
            for (int i = 0; i < Count; i++) if ((r -= Front[i] * (1 - t) + Back[i] * t) <= 0) return (ItemId)i;
            return ItemId.Bubble;
        }
    }
}
