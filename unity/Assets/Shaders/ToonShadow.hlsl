#ifndef SPLITRUSH_TOON_SHADOW_INCLUDED
#define SPLITRUSH_TOON_SHADOW_INCLUDED

#include "ToonInput.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Shadows.hlsl"

float3 _LightDirection;

float4 ShadowVert(Attributes v) : SV_POSITION
{
    UNITY_SETUP_INSTANCE_ID(v);
    float4 p = TransformWorldToHClip(ApplyShadowBias(WorldPoint(v.position.xyz), TransformObjectToWorldNormal(v.normal), _LightDirection));
    return ApplyShadowClamping(p);
}

// The same shape from the camera, for effects that need to know how far away things are.
float4 DepthVert(Attributes v) : SV_POSITION
{
    UNITY_SETUP_INSTANCE_ID(v);
    return TransformWorldToHClip(WorldPoint(v.position.xyz));
}

half4 ShadowFrag() : SV_Target { return 0; }

#endif
