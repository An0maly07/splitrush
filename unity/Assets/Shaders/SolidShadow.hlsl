#ifndef SPLITRUSH_SOLID_SHADOW_INCLUDED
#define SPLITRUSH_SOLID_SHADOW_INCLUDED

#include "SolidInput.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"

float3 _LightDirection;

struct Cast
{
    float4 position : SV_POSITION;
#if defined(_CUTOUT)
    float2 uv : TEXCOORD0;
    nointerpolation float kind : TEXCOORD1;
#endif
};

Cast Fill(Attributes v, float4 at)
{
    Cast o;
    o.position = at;
#if defined(_CUTOUT)
    o.uv = v.uv;
    o.kind = v.colour.a * 255.0;
#endif
    return o;
}

Cast ShadowVert(Attributes v)
{
    UNITY_SETUP_INSTANCE_ID(v);
    float4 p = TransformWorldToHClip(ApplyShadowBias(WorldPoint(v.position.xyz), TransformObjectToWorldNormal(v.normal), _LightDirection));
    return Fill(v, ApplyShadowClamping(p));
}

// The same shape from the camera, for effects that need to know how far away things are.
Cast DepthVert(Attributes v)
{
    UNITY_SETUP_INSTANCE_ID(v);
    return Fill(v, TransformWorldToHClip(WorldPoint(v.position.xyz)));
}

half4 ShadowFrag(Cast i) : SV_Target
{
#if defined(_CUTOUT)
    // Sun gets through the gaps between leaves.
    if ((int)(i.kind + 0.5) == KIND_CARD) clip(Leaf(i.uv).a - 0.4);
#endif
    return 0;
}

#endif
