using UnityEngine;

namespace SplitRush
{
    /// <summary>The rhyming race caller. Kept in one place so it can be translated.</summary>
    public static class Caller
    {
        public static readonly string[] Start = { "Hold on tight and hold on fast, somebody has to finish last!", "Springs are sprung and wheels are round, off they bounce on wobbly ground!" };
        public static readonly string[] Lead = { "Up in front and feeling fine, what a very wobbly line!", "Look who took the lead today, everyone get out the way!" };
        public static readonly string[] Climb = { "Zip and zoom and past they go, that was not remotely slow!", "One more kart is left behind, bouncy, bold and unrefined!" };
        public static readonly string[] Hit = { "Bonk and boing and round they spin, still a chance to go and win!", "Oopsy daisy, what a splat, no one saw a thing like that!" };
        public static readonly string[] Last = { "One lap left, the band plays quick, choose your corners, take your pick!", "Last time round the mushroom bend, everybody bounce to the end!" };
        public static readonly string[] Win = { "First across with style to spare, throw confetti in the air!", "Round the bend and up the hill, first place taken, what a thrill!" };
        public static readonly string[] Podium = { "On the podium, what a run, second helpings, so much fun!", "Quick and clever, nearly there, shiny medal, windswept hair!" };
        public static readonly string[] Rest = { "Not the front but still good cheer, everybody bounces here!", "Wobbly wheels and muddy knees, one more go at Spring Hollow, please!" };

        public static string Say(string[] lines) => lines[Random.Range(0, lines.Length)];
    }
}
