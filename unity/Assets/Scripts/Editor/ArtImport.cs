using UnityEditor;
using UnityEngine;

namespace SplitRush.Editing
{
    /// <summary>Import settings for the pictures and sounds, by folder.</summary>
    public sealed class ArtImport : AssetPostprocessor
    {
        private void OnPreprocessTexture()
        {
            var t = (TextureImporter)assetImporter;
            if (assetPath.StartsWith("Assets/Art/Textures/"))
            {
                t.sRGBTexture = !assetPath.EndsWith("Bumps.png");
                t.wrapMode = TextureWrapMode.Repeat;
                t.filterMode = FilterMode.Trilinear;
                t.anisoLevel = 8;
                t.alphaIsTransparency = true;
                t.npotScale = TextureImporterNPOTScale.None;
                t.textureCompression = TextureImporterCompression.CompressedHQ;
            }
            else if (assetPath.StartsWith("Assets/Art/Icons/"))
            {
                t.alphaIsTransparency = true;
                t.wrapMode = TextureWrapMode.Clamp;
                t.filterMode = FilterMode.Trilinear;
                t.npotScale = TextureImporterNPOTScale.None;
                t.textureCompression = TextureImporterCompression.Uncompressed;
            }
        }

        private void OnPreprocessAudio()
        {
            if (!assetPath.StartsWith(Builder.Out + "/Sounds/")) return;
            var a = (AudioImporter)assetImporter;
            a.forceToMono = true;
            var s = a.defaultSampleSettings;
            s.loadType = AudioClipLoadType.DecompressOnLoad;
            s.compressionFormat = AudioCompressionFormat.Vorbis;
            s.quality = 0.6f;
            a.defaultSampleSettings = s;
        }
    }
}
