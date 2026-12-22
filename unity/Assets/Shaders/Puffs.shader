// Smoke, dust, spray and glowing sparks that always face the camera. All of them are one mesh, made by Puffs.cs.
Shader "Split Rush/Puffs"
{
    SubShader
    {
        Tags { "RenderType" = "Transparent" "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent+10" }
        Blend One OneMinusSrcAlpha
        ZWrite Off
        Cull Off
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Surface.hlsl"

            struct Attributes
            {
                float3 centre : POSITION;
                half4 tint : COLOR;
                float2 corner : TEXCOORD0;
                // Size in metres, share of its life left, and 1 for a spark.
                float3 look : TEXCOORD1;
            };
            struct Varyings { float4 position : SV_POSITION; float2 p : TEXCOORD0; half3 tint : TEXCOORD1; float2 look : TEXCOORD2; };

            Varyings Vert(Attributes v)
            {
                Varyings o;
                o.position = TransformWorldToHClip(v.centre);
                float depth = o.position.w;
                // Puffs shrink away right in front of the lens.
                float size = min(v.look.x * 0.75 / max(0.5, depth), 0.22) * smoothstep(2.6, 5.5, depth);
                o.position.xy += v.corner * float2(_ScreenParams.y / _ScreenParams.x, 1.0) * size * 2.0 * depth;
                // Drawn a little nearer than it is, so the ground never cuts a puff off in a straight line.
                float3 eye = _WorldSpaceCameraPos - v.centre;
                float4 nearer = TransformWorldToHClip(v.centre + normalize(eye) * min(v.look.x * 1.2, length(eye) * 0.4));
                o.position.z = nearer.z / nearer.w * o.position.w;
                o.p = v.corner;
                o.tint = SRGBToLinear(v.tint.rgb);
                o.look = v.look.yz;
                return o;
            }

            half4 Frag(Varyings i) : SV_Target
            {
                float r = length(i.p) * 2.0, life = min(1.0, i.look.x * 2.0);
                if (i.look.y > 0.5)
                {
                    // A spark: a white-hot middle with a glow around it.
                    float glow = pow(saturate(1.0 - r), 2.5), core = smoothstep(0.26, 0.08, r);
                    return half4((i.tint * glow * 2.2 + core * 1.6) * life, core * life * 0.5);
                }
                // Smoke, dust and spray: soft and lit from above.
                float n = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, i.p * 0.42 + i.tint.xy * 3.1 + i.look.x * 0.08).r;
                float a = smoothstep(1.0, 0.15, r + (n - 0.5) * 1.6) * smoothstep(1.0, 0.8, r) * life * 0.5;
                return half4(i.tint * ((0.86 + i.p.y * 0.35 + (n - 0.5) * 0.5) * a), a);
            }
            ENDHLSL
        }
    }
}
