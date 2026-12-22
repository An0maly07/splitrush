// Cartoon water with drifting rings of foam.
Shader "Split Rush/Water"
{
    Properties { _Flow ("Flow", Float) = 0.12 }
    SubShader
    {
        Tags { "RenderType" = "Opaque" "RenderPipeline" = "UniversalPipeline" "Queue" = "Geometry" }
        Cull Off
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Paint.hlsl"

            CBUFFER_START(UnityPerMaterial)
                float _Flow;
            CBUFFER_END

            struct Attributes { float4 position : POSITION; float2 uv : TEXCOORD0; };
            struct Varyings { float4 position : SV_POSITION; float3 q : TEXCOORD0; };

            Varyings Vert(Attributes v)
            {
                Varyings o;
                o.position = TransformObjectToHClip(v.position.xyz);
                o.q = float3(v.uv, o.position.w);
                return o;
            }

            float Hash(float2 p) { return frac(sin(dot(p, float2(41.3, 289.1))) * 43758.5); }

            float Cell(float2 p)
            {
                float2 i = floor(p), f = frac(p);
                float d = 1.0;
                for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++)
                {
                    float2 o = float2(x, y);
                    float2 c = o + 0.5 + 0.4 * sin(_RushTime * 1.3 + 6.28 * float2(Hash(i + o), Hash(i + o + 7.0))) - f;
                    d = min(d, dot(c, c));
                }
                return sqrt(d);
            }

            half4 Frag(Varyings i) : SV_Target
            {
                float2 q = i.q.xy;
                float a = Cell(q + float2(0.0, -_RushTime * _Flow)), b = Cell(q * 0.31 + float2(3.0, -_RushTime * _Flow * 0.5));
                half3 colour = lerp(half3(0.05, 0.44, 0.60), half3(0.14, 0.68, 0.74), smoothstep(0.2, 0.7, b));
                float soft = clamp(fwidth(q.x) + fwidth(q.y), 0.02, 1.0);
                float foam = smoothstep(0.66 - soft * 0.4, 0.68 + soft, a) * 0.8 * (1.0 - smoothstep(0.25, 0.9, soft));
                return half4(Haze(lerp(colour, half3(0.93, 0.98, 0.95), foam), i.q.z), 1);
            }
            ENDHLSL
        }
    }
}
