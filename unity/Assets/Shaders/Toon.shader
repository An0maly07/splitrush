// Everything solid: painted, cartoon-lit, and wobbly where asked.
Shader "Split Rush/Toon"
{
    Properties
    {
        [MainColor] _Color ("Colour", Color) = (1, 1, 1, 1)
        [MainTexture] _BaseMap ("Picture", 2D) = "white" {}
        _BumpMap ("Bumps", 2D) = "black" {}
        [HDR] _Emission ("Glow", Color) = (0, 0, 0, 0)
        [Toggle(_MAP)] _UseMap ("Use the picture", Float) = 0
        [Toggle(_BUMPS)] _UseBumps ("Use the bumps", Float) = 0
        _Grain ("Grain (layer of the paint)", Float) = 0
        _Force ("Grain strength", Range(0, 1)) = 1
        [Toggle(_WOBBLY)] _Wobbly ("Wobbly", Float) = 0
        _Sway ("Sway", Float) = 0
        _Bounce ("Bounce", Float) = 0
        _Near ("Shown from", Float) = 0
        _Far ("Shown up to", Float) = 1000000
        _Gloss ("Shine (ground only)", Range(0, 1)) = 0
        [Toggle] _Soft ("Shrink away softly", Float) = 0
        [Toggle] _Receive ("Takes shadows", Float) = 1
        [Toggle] _Haze ("Fades into the haze", Float) = 1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Cull [_Cull]

        Pass
        {
            Name "Forward"
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling
            #pragma multi_compile_fragment _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH
            #pragma shader_feature_local _ _GROUND _LAND
            #pragma shader_feature_local_fragment _MAP
            #pragma shader_feature_local_fragment _BUMPS
            #pragma shader_feature_local_vertex _WOBBLY
            #include "ToonForward.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "Shadow"
            Tags { "LightMode" = "ShadowCaster" }
            ColorMask 0
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling
            #pragma shader_feature_local_vertex _WOBBLY
            #include "ToonShadow.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "Depth"
            Tags { "LightMode" = "DepthOnly" }
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex DepthVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling
            #pragma shader_feature_local_vertex _WOBBLY
            #include "ToonShadow.hlsl"
            ENDHLSL
        }
    }
}
