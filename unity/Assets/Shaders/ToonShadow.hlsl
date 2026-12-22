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

half4 ShadowFrag() : SV_Target { return 0; }

#endif
