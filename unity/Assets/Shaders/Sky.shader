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
                float y = normalize(i.way).y;
                half3 c = lerp(half3(1.0, 0.93, 0.78), half3(0.62, 0.88, 0.96), smoothstep(-0.06, 0.2, y));
                return half4(SRGBToLinear(lerp(c, half3(0.34, 0.68, 0.93), smoothstep(0.2, 0.75, y))), 1);
            }
            ENDHLSL
        }
    }
}
