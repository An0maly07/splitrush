using SplitRush.Sim;
using UnityEngine;

namespace SplitRush
{
    /// <summary>
    /// The race rules and the models come from the browser version, where x runs the other way. Everything that crosses
    /// into Unity goes through here, so nothing else has to think about it.
    /// </summary>
    public static class Flip
    {
        public static Vector3 Point(double x, double y, double z) => new Vector3((float)-x, (float)y, (float)z);
        public static Vector3 Point(Vector3 p) => new Vector3(-p.x, p.y, p.z);

        public static Quaternion Yaw(double yaw) => Turn(Vector3.up, -(float)yaw);

        /// <summary>Turns about x, then y, then z, each in the turned frame of the last. In radians.</summary>
        public static Quaternion XYZ(float x, float y, float z) => Turn(Vector3.right, x) * Turn(Vector3.up, -y) * Turn(Vector3.forward, -z);
        /// <summary>Turns about y, then x, then z.</summary>
        public static Quaternion YXZ(float x, float y, float z) => Turn(Vector3.up, -y) * Turn(Vector3.right, x) * Turn(Vector3.forward, -z);

        private static Quaternion Turn(Vector3 axis, float angle) => Quaternion.AngleAxis(angle * Mathf.Rad2Deg, axis);

        /// <summary>Frame-rate independent approach factor.</summary>
        public static float Damp(float rate, float dt) => 1 - Mathf.Exp(-rate * dt);
        /// <summary>Eases from 0 at a to 1 at b.</summary>
        public static float Smooth(float a, float b, float v) => (float)M.Smooth(a, b, v);
        public static Color Hex(string hex) => ColorUtility.TryParseHtmlString(hex, out var c) ? c : Color.magenta;
    }

    /// <summary>Colours from the Art Bible.</summary>
    public static class Tint
    {
        public static readonly Color Teal = Flip.Hex("#2EC4B6"), Coral = Flip.Hex("#FF6B6B"), Lemon = Flip.Hex("#FFD93D"), Lilac = Flip.Hex("#B39DDB");
        public static readonly Color Green = Flip.Hex("#6BCB77"), Tangerine = Flip.Hex("#FF9F45"), Ink = Flip.Hex("#2B2D6E"), Cream = Flip.Hex("#FFF8E7");
        public static readonly Color GreenLight = Flip.Hex("#9BE08B"), Goo = Flip.Hex("#F49AC1"), Foam = Flip.Hex("#E9FBFF"), Water = Flip.Hex("#9BE3EA");
        public static readonly Color Smoke = Flip.Hex("#F6F2FF"), SmokeDark = Flip.Hex("#E3DAF5"), Dust = Flip.Hex("#F7D58C");
        /// <summary>Drift sparks: none, then the three tiers.</summary>
        public static readonly Color[] Spark = { Cream, Teal, Tangerine, Lilac };
    }
}
