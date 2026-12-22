// Storybook sky, drawn as the scene's skybox.
Shader "Split Rush/Sky"
{
    SubShader
    {
        Tags { "RenderType" = "Background" "Queue" = "Background" "PreviewType" = "Skybox" "RenderPipeline" = "UniversalPipeline" }
        Cull Off
        ZWrite Off
        Pass
        {
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Paint.hlsl"

            struct Varyings { float4 position : SV_POSITION; float3 way : TEXCOORD0; };

            Varyings Vert(float4 position : POSITION)
            {
                Varyings o;
                o.position = TransformObjectToHClip(position.xyz);
                o.way = position.xyz;
                return o;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                float3 way = normalize(i.way);
                half3 c = SkyAt(way);
                // Thin, high wisps of cloud that drift across.
                float2 p = way.xz / (max(0.0, way.y) + 0.14);
                float2 drift = _RushTime * float2(0.0022, 0.001);
                float wisp = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p * float2(0.13, 0.3) + drift).a * SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p * 0.09 - drift).r;
                float near = saturate(dot(way, SunWay()));
                c = lerp(c, half3(1.0, 0.97, 0.92) + WARM * (pow(near, 20.0) * 0.5), smoothstep(0.24, 0.5, wisp) * 0.6 * smoothstep(0.04, 0.3, way.y));
                // The sun itself, bright enough to glow.
                c += half3(1.0, 0.86, 0.6) * (smoothstep(0.9986, 0.9992, near) * 7.0);
                return half4(c, 1);
            }
            ENDHLSL
        }
    }
}
