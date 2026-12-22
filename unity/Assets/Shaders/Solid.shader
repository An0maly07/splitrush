// Everything solid, from karts to leaves: lit by the sun and the sky, and wobbly where asked.
Shader "Split Rush/Solid"
{
    Properties
    {
        [MainColor] _Color ("Colour", Color) = (1, 1, 1, 1)
        [MainTexture] _BaseMap ("Picture", 2D) = "white" {}
        _BumpMap ("Bumps", 2D) = "black" {}
        [HDR] _Emission ("Glow", Color) = (0, 0, 0, 0)
        [Toggle(_MAP)] _UseMap ("Use the picture", Float) = 0
        [Toggle(_BUMPS)] _UseBumps ("Use the bumps", Float) = 0
        _GlowMap ("Glow follows the picture", Float) = 0
        _Grain ("Grain (which surface)", Float) = 0
        _Force ("Grain strength", Range(0, 1)) = 1
        [Toggle(_WOBBLY)] _Wobbly ("Wobbly", Float) = 0
        _Sway ("Sway", Float) = 0
        _Bounce ("Bounce", Float) = 0
        _Near ("Shown from", Float) = 0
        _Far ("Shown up to", Float) = 1000000
        _Coat ("Clear varnish", Range(0, 1)) = 0
        [Toggle(_CUTOUT)] _Mask ("See-through edges", Float) = 0
        [Toggle] _Soft ("Shrink away softly", Float) = 0
        [Toggle] _Receive ("Takes shadows", Float) = 1
        [Toggle] _Haze ("Fades into the haze", Float) = 1
        [Enum(UnityEngine.Rendering.CullMode)] _Cull ("Cull", Float) = 2
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Cull [_Cull]
        AlphaToMask [_Mask]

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
            #pragma shader_feature_local _MAP
            #pragma shader_feature_local _BUMPS
            #pragma shader_feature_local _CUTOUT
            #pragma shader_feature_local_vertex _WOBBLY
            #include "SolidForward.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "Shadow"
            Tags { "LightMode" = "ShadowCaster" }
            ColorMask 0
            AlphaToMask Off
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex ShadowVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling
            #pragma shader_feature_local_vertex _WOBBLY
            #pragma shader_feature_local _CUTOUT
            #include "SolidShadow.hlsl"
            ENDHLSL
        }

        Pass
        {
            Name "Depth"
            Tags { "LightMode" = "DepthOnly" }
            ColorMask R
            AlphaToMask Off
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex DepthVert
            #pragma fragment ShadowFrag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling
            #pragma shader_feature_local_vertex _WOBBLY
            #pragma shader_feature_local _CUTOUT
            #include "SolidShadow.hlsl"
            ENDHLSL
        }
    }
}
