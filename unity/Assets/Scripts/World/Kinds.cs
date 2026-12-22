// Written by tools/unity-export from src/render/surfaces.ts and sky.ts. Do not change it by hand.
using UnityEngine;

namespace SplitRush
{
    /// <summary>What things are made of, in the order of Kinds.hlsl.</summary>
    public static class Kinds
    {
        /// <summary>Which texture, its repeats a metre, how strong its colours are and how deep its relief is.</summary>
        public static readonly Vector4[] Made =
        {
            new Vector4(0f, 0.5f, 1f, 0.25f), // paint
            new Vector4(1f, 0.4f, 1f, 1f), // grass
            new Vector4(2f, 0.42f, 1f, 1.2f), // leaf
            new Vector4(3f, 0.5f, 1f, 1.4f), // bark
            new Vector4(4f, 1.7f, 1f, 0f), // fur
            new Vector4(5f, 1.3f, 1f, 1.2f), // knit
            new Vector4(6f, 0.4f, 1f, 1.2f), // shingle
            new Vector4(7f, 0.4f, 1f, 1f), // brick
            new Vector4(8f, 0.4f, 1f, 0.4f), // cap
            new Vector4(9f, 0.12f, 1f, 1.6f), // rock
            new Vector4(10f, 0.4f, 1f, 1f), // plank
            new Vector4(11f, 0.5f, 0.9f, 0.8f), // asphalt
            new Vector4(12f, 0.3f, 1f, 0.8f), // sand
            new Vector4(13f, 1.5f, 1f, 0.5f), // rubber
            new Vector4(14f, 0.35f, 1f, 1f), // dirt
            new Vector4(0f, 1.5f, 1f, 0.6f), // metal
            new Vector4(0f, 0.5f, 0.3f, 0.1f), // chrome
            new Vector4(8f, 1f, 0.5f, 0.15f), // skin
            new Vector4(0f, 0.5f, 0f, 0f), // glass
            new Vector4(8f, 3f, 0.8f, 0.8f), // leather
            new Vector4(0f, 0.5f, 0.5f, 0.1f), // latex
            new Vector4(12f, 0.25f, 0.5f, 0.5f), // plaster
            new Vector4(0f, 1f, 0.6f, 0.4f), // plastic
            new Vector4(2f, 1f, 0f, 0f), // card
            new Vector4(5f, 5f, 0.6f, 0.35f), // cloth
            new Vector4(4f, 2f, 0.25f, 0.1f), // feather
        };

        /// <summary>Roughness, metal and clear varnish.</summary>
        public static readonly Vector4[] Shine =
        {
            new Vector4(0.42f, 0f, 1f, 0f), // paint
            new Vector4(0.92f, 0f, 0f, 0f), // grass
            new Vector4(0.7f, 0f, 0f, 0f), // leaf
            new Vector4(0.95f, 0f, 0f, 0f), // bark
            new Vector4(0.85f, 0f, 0f, 0f), // fur
            new Vector4(0.95f, 0f, 0f, 0f), // knit
            new Vector4(0.75f, 0f, 0f, 0f), // shingle
            new Vector4(0.9f, 0f, 0f, 0f), // brick
            new Vector4(0.38f, 0f, 0f, 0f), // cap
            new Vector4(0.92f, 0f, 0f, 0f), // rock
            new Vector4(0.75f, 0f, 0f, 0f), // plank
            new Vector4(0.88f, 0f, 0f, 0f), // asphalt
            new Vector4(0.95f, 0f, 0f, 0f), // sand
            new Vector4(0.78f, 0f, 0f, 0f), // rubber
            new Vector4(0.96f, 0f, 0f, 0f), // dirt
            new Vector4(0.38f, 1f, 0f, 0f), // metal
            new Vector4(0.12f, 1f, 0f, 0f), // chrome
            new Vector4(0.48f, 0f, 0f, 0f), // skin
            new Vector4(0.06f, 0f, 1f, 0f), // glass
            new Vector4(0.55f, 0f, 0f, 0f), // leather
            new Vector4(0.22f, 0f, 0f, 0f), // latex
            new Vector4(0.9f, 0f, 0f, 0f), // plaster
            new Vector4(0.5f, 0f, 0f, 0f), // plastic
            new Vector4(0.8f, 0f, 0f, 0f), // card
            new Vector4(0.92f, 0f, 0f, 0f), // cloth
            new Vector4(0.62f, 0f, 0f, 0f), // feather
        };
    }
}
