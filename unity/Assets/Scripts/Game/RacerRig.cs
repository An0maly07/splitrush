using System;
using UnityEngine;

namespace SplitRush
{
    /// <summary>A driver and their kart: names the joints that KartView moves.</summary>
    public sealed class RacerRig : MonoBehaviour
    {
        [Serializable]
        public struct Wheel { public Transform pivot, spin; public bool front; }

        /// <summary>One coat of fur: a shape drawn in many layers.</summary>
        [Serializable]
        public struct Fur { public Transform at; public Mesh mesh; public Material material; }

        /// <summary>The most layers of fur. Keep it the same as FUR in Fur.shader.</summary>
        public const int Coats = 18;

        public string id, character, title, motto;
        /// <summary>The kart's own colour, for the map and the results.</summary>
        public Color colour;
        /// <summary>Everything above the wheels, which squashes and leans, and the driver on top of it.</summary>
        public Transform body, driver;
        public Transform[] heads = Array.Empty<Transform>(), arms = Array.Empty<Transform>();
        public Transform hat, neck;
        public Wheel[] wheels = Array.Empty<Wheel>();
        public Fur[] furs = Array.Empty<Fur>();
        /// <summary>The balloon that carries this kart over the canyon.</summary>
        public Transform balloon;
    }
}
