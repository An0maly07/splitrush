// Water that mirrors the sky, with ripples, sun glitter and white water where it falls.
Shader "Split Rush/Water"
{
    Properties
    {
        _Flow ("Flow", Float) = 0.12
        _Deep ("Deep", Color) = (0.055, 0.29, 0.36, 1)
        _Shallow ("Shallow", Color) = (0.18, 0.55, 0.56, 1)
    }
    HLSLINCLUDE
    #include "Surface.hlsl"

    CBUFFER_START(UnityPerMaterial)
        float _Flow;
        half4 _Deep;
        half4 _Shallow;
    CBUFFER_END

    struct Attributes { float4 position : POSITION; float2 uv : TEXCOORD0; };
    struct Varyings { float4 position : SV_POSITION; float3 q : TEXCOORD0; float3 world : TEXCOORD1; };

    Varyings Vert(Attributes v)
    {
        Varyings o;
        o.world = TransformObjectToWorld(v.position.xyz);
        o.position = TransformWorldToHClip(o.world);
        o.q = float3(v.uv, o.position.w);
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

            half4 Noise(float2 p) { return SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p); }

            // Slope of the ripples: three sets of waves crossing each other.
            float2 Ripples(float2 p)
            {
                float2 a = Noise(p / 31.0 + _RushTime * float2(0.017, 0.011)).gb, b = Noise(p.yx / 11.0 - _RushTime * float2(0.031, 0.018)).gb, c = Noise(p / 4.3 + _RushTime * float2(-0.05, 0.043)).gb;
                return a * 0.9 + b.yx * 0.7 + c * 0.4 - 1.0;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                // Only flat water mirrors the sky.
                float level = smoothstep(0.6, 0.9, abs(normalize(cross(ddx(i.world), ddy(i.world))).y));
                float3 eye = normalize(_WorldSpaceCameraPos - i.world);
                float2 slope = Ripples(i.world.xz) * (level / (1.0 + i.q.z / 260.0));
                float3 normal = normalize(float3(slope.x * 0.42, 1.0, slope.y * 0.42));
                half open = CloudLight(i.world);
                half3 colour = lerp(_Deep.rgb, _Shallow.rgb, smoothstep(0.35, 0.65, Noise(i.world.xz / 210.0).r) * 0.5 + slope.x * 0.25) * (0.55 + 0.45 * open);
                float3 mirror = reflect(-eye, normal);
                mirror.y = abs(mirror.y);
                float glance = 0.03 + 0.97 * pow(1.0 - saturate(dot(normal, eye)), 5.0);
                colour = lerp(colour, Mirrored(mirror, 0.08), glance * level);
                // Glitter where the ripples catch the sun.
                colour += half3(1.0, 0.93, 0.8) * (min(pow(saturate(dot(normal, normalize(eye + SunWay()))), 480.0) * 26.0, 12.0) * level * open);
                // Fast and falling water breaks up into white.
                float2 q = i.q.xy;
                float run = _RushTime * _Flow;
                float froth = Noise(q * float2(0.16, 0.05) + float2(0.0, -run * 0.06)).r * 0.6 + Noise(q * float2(0.5, 0.13) + float2(0.3, -run * 0.15)).a * 0.6;
                colour = lerp(colour, half3(0.86, 0.93, 0.97), smoothstep(0.62, 0.86, froth + (1.0 - level) * 0.24) * step(0.5, _Flow) * 0.9);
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
