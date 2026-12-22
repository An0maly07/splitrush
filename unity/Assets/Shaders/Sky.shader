// The sky with drifting clouds that are lit by the sun, drawn as the scene's skybox.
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
            #include "Surface.hlsl"

            struct Varyings { float4 position : SV_POSITION; float3 way : TEXCOORD0; };

            Varyings Vert(float4 position : POSITION)
            {
                Varyings o;
                o.position = TransformObjectToHClip(position.xyz);
                o.way = position.xyz;
                return o;
            }

            // How thick the cloud is at one point of the sky.
            float Cloud(float2 p)
            {
                float2 wind = _RushTime * float2(0.0016, 0.0009);
                float big = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p * 0.055 + wind).r, mid = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p * 0.17 + wind * 1.7 + 0.31).r;
                float small = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p * 0.53 + wind * 2.6).r, tiny = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p * 1.7 + wind * 4.0).r;
                return big * 0.55 + mid * 0.27 + small * 0.13 + tiny * 0.05;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                float3 way = normalize(i.way);
                half3 c = SkyAt(way);
                float up = max(way.y, 0.0);
                float2 p = way.xz / (up + 0.09);
                float thick = Cloud(p), body = smoothstep(0.515, 0.62, thick);
                // Looking a step towards the sun tells which side of the cloud is lit.
                float dark = saturate((Cloud(p + normalize(SunWay().xz) * 0.22) - thick) * 7.0 + smoothstep(0.55, 0.78, thick) * 0.75);
                float near = saturate(dot(way, SunWay()));
                half3 bright = half3(1.25, 1.2, 1.14) + half3(0.9, 0.7, 0.45) * (pow(near, 12.0) * (1.0 - body * 0.6));
                half3 puff = lerp(bright, half3(0.52, 0.60, 0.72), dark);
                // Far clouds sink into the haze.
                puff = lerp(half3(0.72, 0.82, 0.92), puff, smoothstep(0.02, 0.3, way.y));
                c = lerp(c, puff, body * smoothstep(0.015, 0.16, way.y) * 0.96);
                // The sun itself, bright enough to glow.
                c += half3(1.0, 0.92, 0.75) * (smoothstep(0.99935, 0.9997, near) * 9.0 * (1.0 - body));
                return half4(c, 1);
            }
            ENDHLSL
        }
    }
}
