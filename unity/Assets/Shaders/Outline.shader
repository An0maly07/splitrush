// Ink outline: the same shape, pushed out along its normals and seen from inside.
Shader "Split Rush/Outline"
{
    Properties
    {
        _Color ("Ink", Color) = (0.169, 0.176, 0.431, 1)
        _Width ("Width", Float) = 0.035
    }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Cull Front
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Paint.hlsl"

            CBUFFER_START(UnityPerMaterial)
                half4 _Color;
                float _Width;
            CBUFFER_END

            struct Attributes { float4 position : POSITION; float3 normal : NORMAL; };
            struct Varyings { float4 position : SV_POSITION; float depth : TEXCOORD0; };

            Varyings Vert(Attributes v)
            {
                Varyings o;
                o.position = TransformObjectToHClip(v.position.xyz + normalize(v.normal) * _Width);
                o.depth = o.position.w;
                return o;
            }

            half4 Frag(Varyings i) : SV_Target { return half4(Haze(_Color.rgb, i.depth), 1); }
            ENDHLSL
        }
    }
}
