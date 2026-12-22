// Fur: the same shape drawn in many layers, each a little further out, showing only the strands that reach that far.
// KartView.cs draws the layers as copies.
Shader "Split Rush/Fur"
{
    Properties
    {
        [MainColor] _Color ("Colour", Color) = (1, 1, 1, 1)
        _Coat ("Length in metres", Float) = 0.1
        [HideInInspector] _Receive ("Takes shadows", Float) = 1
        [HideInInspector] _Haze ("Fades into the haze", Float) = 1
        [HideInInspector] _Cull ("Cull", Float) = 2
    }
    HLSLINCLUDE
    // The most layers. Keep it the same as RacerRig.Coats.
    #define FUR 18.0
    #include "SolidForward.hlsl"

    half4 DepthFrag(Varyings i) : SV_Target
    {
        clip(i.colour.a < 0.01 ? 1.0 : Wrapped((int)(i.kind + 0.5), i.at, i.upward).high * 1.05 - i.colour.a);
        return 0;
    }
    ENDHLSL

    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry+10" }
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
            ENDHLSL
        }

        Pass
        {
            Name "Depth"
            Tags { "LightMode" = "DepthOnly" }
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment DepthFrag
            #pragma multi_compile_instancing
            #pragma instancing_options assumeuniformscaling
            ENDHLSL
        }
    }
}
