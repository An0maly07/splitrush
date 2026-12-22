// Cartoon water: drifting rings of foam, ripples that mirror the sky, and sun glitter.
Shader "Split Rush/Water"
{
    Properties { _Flow ("Flow", Float) = 0.12 }
    HLSLINCLUDE
    #include "Paint.hlsl"

    CBUFFER_START(UnityPerMaterial)
        float _Flow;
    CBUFFER_END

    struct Attributes { float4 position : POSITION; float3 normal : NORMAL; float2 uv : TEXCOORD0; };
    struct Varyings { float4 position : SV_POSITION; float3 q : TEXCOORD0; float3 world : TEXCOORD1; float3 normal : TEXCOORD2; };

    Varyings Vert(Attributes v)
    {
        Varyings o;
        o.world = TransformObjectToWorld(v.position.xyz);
        o.position = TransformWorldToHClip(o.world);
        o.q = float3(v.uv, o.position.w);
        o.normal = TransformObjectToWorldNormal(v.normal);
        return o;
    }
    ENDHLSL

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
            #pragma multi_compile_fragment _ _MAIN_LIGHT_SHADOWS _MAIN_LIGHT_SHADOWS_CASCADE
            #pragma multi_compile_fragment _ _SHADOWS_SOFT _SHADOWS_SOFT_LOW _SHADOWS_SOFT_MEDIUM _SHADOWS_SOFT_HIGH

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

            // Slope of the ripples: two sets of waves crossing each other.
            float2 Ripples(float2 p)
            {
                float2 a = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p / 23.0 + _RushTime * float2(0.021, 0.013)).gb;
                float2 b = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p.yx / 9.0 - _RushTime * float2(0.034, 0.019)).gb;
                return a + b.yx - 1.0;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                float2 q = i.q.xy;
                // Only flat water mirrors the sky. Waterfalls stay foamy.
                float flat = smoothstep(0.6, 0.9, abs(normalize(i.normal).y));
                float a = Cell(q * lerp(1.0, 3.6, flat) + float2(0.0, -_RushTime * _Flow)), b = Cell(q * 0.31 + float2(3.0, -_RushTime * _Flow * 0.5));
                half3 colour = lerp(half3(0.03, 0.36, 0.56), half3(0.12, 0.66, 0.72), smoothstep(0.2, 0.7, b));
                float soft = clamp(fwidth(q.x) + fwidth(q.y), 0.02, 1.0);
                float foam = smoothstep(0.66 + flat * 0.05 - soft * 0.4, 0.68 + flat * 0.07 + soft, a) * lerp(0.8, 0.6, flat) * (1.0 - smoothstep(0.25, 0.9, soft));

                Light sun = GetMainLight(TransformWorldToShadowCoord(i.world), i.world, half4(1, 1, 1, 1));
                half open = sun.shadowAttenuation * CloudLight(i.world);
                colour = lerp(colour, half3(0.93, 0.98, 0.95), foam) * lerp(half3(0.55, 0.62, 0.78), 1.0, open);

                float3 eye = normalize(_WorldSpaceCameraPos - i.world);
                float2 slope = Ripples(i.world.xz) * flat;
                float3 normal = normalize(float3(slope.x * 0.35, 1.0, slope.y * 0.35));
                float3 mirror = reflect(-eye, normal);
                mirror.y = abs(mirror.y);
                float glance = 0.06 + 0.7 * pow(1.0 - saturate(dot(normal, eye)), 4.0);
                colour = lerp(colour, SkyAt(mirror), glance * flat * (1.0 - foam * 0.6));
                // Glitter where the ripples catch the sun.
                float3 rough = normalize(float3(slope.x, 1.0, slope.y));
                colour += sun.color * (smoothstep(0.985, 0.995, dot(reflect(-eye, rough), sun.direction)) * open * flat * 0.9);
                return half4(Haze(colour, i.q.z, i.world), 1);
            }
            ENDHLSL
        }

        Pass
        {
            Tags { "LightMode" = "DepthOnly" }
            ColorMask R
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment DepthFrag
            half4 DepthFrag() : SV_Target { return 0; }
            ENDHLSL
        }
    }
}
