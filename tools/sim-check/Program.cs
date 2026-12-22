using System;
using System.IO;
using System.Runtime.InteropServices;
using SplitRush.Sim;

/// <summary>Replays the races recorded by trace.mjs and stops at the first number that differs.</summary>
internal static class Program
{
    private static double[] nums;
    private static int at;
    private static string where = "";

    private static double Take() => nums[at++];
    private static int Int() => (int)Take();

    private static void Same(double v, string what)
    {
        double want = Take();
        if (v == want) return;
        Console.WriteLine($"DIFFERENT {where} {what}: C# {v:R}, browser {want:R}");
        Environment.Exit(1);
    }

    private static int Main(string[] args)
    {
        nums = MemoryMarshal.Cast<byte, double>(File.ReadAllBytes(args[0])).ToArray();
        var clock = System.Diagnostics.Stopwatch.StartNew();
        var track = new Track(SpringHollow.Def);
        Console.WriteLine($"Track built in {clock.ElapsedMilliseconds} ms");
        var L = track.Land;
        where = "track";
        Same(track.Length, "length");
        Same(track.Main.Samples.Length, "samples");
        Same(L.Nx, "nx"); Same(L.Nz, "nz"); Same(L.X0, "x0"); Same(L.Z0, "z0");
        Same(L.Solids.Count, "solids");
        Same(track.Boings.Length, "boings");
        foreach (var s in track.Main.Samples)
            foreach (double v in new[] { s.X, s.Y, s.Z, s.Tx, s.Tz, s.Rx, s.Rz, s.K, s.Hw, s.Gl, s.Gr }) Same(v, "sample");
        foreach (double v in track.Line) Same(v, "line");
        foreach (float v in L.H) Same(v, "height");
        foreach (float v in L.Rim) Same(v, "rim");
        foreach (float v in L.Gap) Same(v, "gap");
        foreach (int v in L.Nearest) Same(v, "nearest");
        foreach (float v in L.Trail) Same(v, "trail");
        foreach (var s in L.Solids) foreach (double v in new[] { (int)s.Kind, s.X, s.Y, s.Z, s.R, s.Size, s.Turn, s.Tint }) Same(v, "solid");
        foreach (var b in track.Boings) foreach (double v in new[] { b.X, b.Y, b.Z }) Same(v, "boing");
        Console.WriteLine($"Track matches: {at} numbers");

        int races = Int();
        for (int r = 0; r < races; r++)
        {
            var o = new RaceOptions { Seed = Int(), Bots = Int(), Difficulty = (Difficulty)Int(), Players = Int(), Roam = Int() != 0 };
            int ticks = Int(), start = at;
            var race = new Race(track, o);
            var inputs = new Input[1];
            clock.Restart();
            for (int t = 0; t < ticks; t++)
            {
                where = $"race {r} tick {t}";
                inputs[0] = new Input { Steer = Take(), Throttle = Take(), Brake = Take() };
                int buttons = Int();
                inputs[0].Drift = (buttons & 1) != 0; inputs[0].Item = (buttons & 2) != 0; inputs[0].Flip = (buttons & 4) != 0;
                race.Step(inputs);
                Same(race.Events.Count, "events");
                foreach (var e in race.Events)
                {
                    Same((int)e.Type, "event type"); Same(e.Kart, $"{e.Type} kart"); Same(e.N, $"{e.Type} n");
                    Same(e.Other, $"{e.Type} other"); Same(e.Power, $"{e.Type} power"); Same((int)e.Item, $"{e.Type} item");
                }
                race.Events.Clear();
                foreach (var k in race.Karts)
                {
                    string n = $"kart {k.Id} ";
                    Same(k.X, n + "x"); Same(k.Y, n + "y"); Same(k.Z, n + "z"); Same(k.Dir, n + "dir"); Same(k.Yaw, n + "yaw"); Same(k.Speed, n + "speed");
                    Same(k.Vy, n + "vy"); Same(k.Kx, n + "kx"); Same(k.Kz, n + "kz"); Same(k.Slide, n + "slide"); Same(k.Steer, n + "steer"); Same(k.Drift, n + "drift");
                    Same(k.Charge, n + "charge"); Same(k.Boost, n + "boost"); Same(k.Spin, n + "spin"); Same(k.Sticky, n + "sticky"); Same(k.Dist, n + "dist");
                    Same(k.Place, n + "place"); Same(k.Lap, n + "lap"); Same(k.Finished, n + "finished"); Same(k.Coins, n + "coins"); Same((int)k.Item, n + "item");
                    Same(k.Spot.S, n + "s"); Same(k.Spot.L, n + "l"); Same(k.Spot.Y, n + "ground");
                }
                Same(race.Jellies.Count, "jellies"); Same(race.Swirls.Count, "swirls"); Same(race.Blasts.Count, "blasts");
                foreach (var j in race.Jellies) { Same(j.X, "jelly x"); Same(j.Y, "jelly y"); Same(j.Z, "jelly z"); Same(j.Fly, "jelly fly"); }
                foreach (var w in race.Swirls) { Same(w.X, "swirl x"); Same(w.Y, "swirl y"); Same(w.Z, "swirl z"); Same(w.L, "swirl l"); }
            }
            Console.WriteLine($"Race {r} matches: {ticks} ticks, {race.Karts.Count} karts, {at - start} numbers, {clock.ElapsedMilliseconds / (double)ticks:0.000} ms a tick");
        }
        Console.WriteLine(at == nums.Length ? "Everything matches" : "Trace has numbers left over");
        return at == nums.Length ? 0 : 1;
    }
}
