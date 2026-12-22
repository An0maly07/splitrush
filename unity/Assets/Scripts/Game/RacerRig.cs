using System;
using UnityEngine;

namespace SplitRush
{
    /// <summary>A driver and their kart: names the joints that KartView moves.</summary>
    public sealed class RacerRig : MonoBehaviour
    {
        [Serializable]
        public struct Wheel { public Transform pivot, spin; public bool front; }

        public string id, character, title, motto;
        /// <summary>The kart's own colour, for the map and the results.</summary>
        public Color colour;
        /// <summary>Everything above the wheels, which squashes and leans, and the driver on top of it.</summary>
        public Transform body, driver;
        public Transform[] heads = Array.Empty<Transform>(), arms = Array.Empty<Transform>();
        public Transform hat, neck;
        public Wheel[] wheels = Array.Empty<Wheel>();
        /// <summary>Ink lines, skipped when the kart is far away.</summary>
        public Renderer[] outlines = Array.Empty<Renderer>();
        /// <summary>The balloon that carries this kart over the canyon.</summary>
        public Transform balloon;
    }
}
