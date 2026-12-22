// The Bubble Shield: clear in the middle, bright at the rim.
Shader "Split Rush/Bubble"
{
    SubShader
    {
        Tags { "RenderType" = "Transparent" "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Surface.hlsl"

            struct Attributes { float4 position : POSITION; float3 normal : NORMAL; };
            struct Varyings { float4 position : SV_POSITION; float2 rim : TEXCOORD0; };

            Varyings Vert(Attributes v)
            {
                Varyings o;
                // Unity's sphere is 1 m wide. Height is measured in metres on the 4.1 m bubble.
                float y = v.position.y * 4.1;
                float3 world = TransformObjectToWorld(v.position.xyz * (1.0 + 0.03 * sin(_RushTime * 7.0 + y * 3.0)));
                o.position = TransformWorldToHClip(world);
                o.rim = float2(1.0 - abs(dot(TransformObjectToWorldNormal(v.normal), GetWorldSpaceNormalizeViewDir(world))), y);
                return o;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                // A thin film: rainbow colours and the sky mirrored at the edge.
                half3 film = 0.5 + 0.5 * cos(6.2832 * (i.rim.x * 1.4 + i.rim.y * 0.12 + _RushTime * 0.05 + float3(0.0, 0.33, 0.67)));
                half edge = pow(saturate(i.rim.x), 2.5);
                return half4(lerp(half3(0.75, 0.92, 1.0), film, 0.45) * (0.8 + edge * 0.5), 0.06 + edge * 0.8);
            }
            ENDHLSL
        }
    }
}
