// Flat round or star-shaped puffs that always face the camera. All of them are one mesh, made by Puffs.cs.
Shader "Split Rush/Puffs"
{
    SubShader
    {
        Tags { "RenderType" = "Transparent" "RenderPipeline" = "UniversalPipeline" "Queue" = "Transparent+10" }
        Blend SrcAlpha OneMinusSrcAlpha
        ZWrite Off
        Cull Off
        Pass
        {
            Tags { "LightMode" = "UniversalForward" }
            HLSLPROGRAM
            #pragma target 3.5
            #pragma vertex Vert
            #pragma fragment Frag
            #include "Paint.hlsl"

            struct Attributes
            {
                float3 centre : POSITION;
                half4 tint : COLOR;
                float2 corner : TEXCOORD0;
                // Size in metres, share of its life left, and 1 for a star.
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
                float r = length(i.p);
                float a = atan2(i.p.y, i.p.x) + i.look.x * 3.0;
                float edge = i.look.y > 0.5 ? 0.27 + 0.2 * cos(a * 5.0) : 0.48;
                clip(edge - r);
                half3 c = lerp(i.tint, half3(1.0, 0.97, 0.88), (1.0 - smoothstep(0.0, edge, r)) * 0.55);
                // Sparks are bright enough to glow.
                return half4(c * (1.0 + i.look.y * 1.2), min(1.0, i.look.x * 2.5));
            }
            ENDHLSL
        }
    }
}
