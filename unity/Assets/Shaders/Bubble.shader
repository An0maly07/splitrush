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
            #include "Paint.hlsl"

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
                half3 c = lerp(half3(0.45, 0.92, 0.88), half3(0.85, 0.75, 1.0), 0.5 + 0.5 * sin(i.rim.y * 2.0));
                return half4(SRGBToLinear(c), 0.12 + step(0.62, i.rim.x) * 0.55);
            }
            ENDHLSL
        }
    }
}
