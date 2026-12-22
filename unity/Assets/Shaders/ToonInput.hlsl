#ifndef SPLITRUSH_TOON_INPUT_INCLUDED
#define SPLITRUSH_TOON_INPUT_INCLUDED

#include "Paint.hlsl"

CBUFFER_START(UnityPerMaterial)
    float4 _BaseMap_ST;
    float4 _BumpMap_ST;
    half4 _Color;
    half4 _Emission;
    float _Grain;
    float _Force;
    float _Sway;
    float _Bounce;
    float _Near;
    float _Far;
    float _Soft;
    half _Receive;
    half _Haze;
    float _Cull;
    float _Gloss;
CBUFFER_END

TEXTURE2D(_BaseMap);
SAMPLER(sampler_BaseMap);
TEXTURE2D(_BumpMap);
SAMPLER(sampler_BumpMap);

struct Attributes
{
    float4 position : POSITION;
    float3 normal : NORMAL;
    // Colour as painted, and which surface it is painted on.
    float4 colour : COLOR;
    float2 uv : TEXCOORD0;
    // Ground only. x: how hilly, y: metres to a sandy track, z: metres above the nearest lake.
    float3 lie : TEXCOORD1;
    UNITY_VERTEX_INPUT_INSTANCE_ID
};

// Where a point ends up in the world. Wobbly things sway, squash and lean out of the way as you pass, and only show
// between two distances from the camera.
float3 WorldPoint(float3 p)
{
#if defined(_WOBBLY)
    float3 root = float3(UNITY_MATRIX_M._m03, UNITY_MATRIX_M._m13, UNITY_MATRIX_M._m23);
    float phase = root.z * 0.21 - root.x * 0.37;
    float2 off = root.xz - _RushPlayer.xz;
    float close = 1.0 - smoothstep(4.0, 20.0, length(off) + abs(root.y - _RushPlayer.y));
    float squash = sin(_RushTime * 11.0 + phase) * close * _Bounce + sin(_RushTime * 2.4 + phase) * _Bounce * 0.18;
    float lift = p.y * p.y * _Sway;
    p.y *= 1.0 + squash;
    p.xz *= 1.0 - squash * 0.6;
    p.x += sin(_RushTime * 1.5 + phase) * lift;
    float3 at = TransformObjectToWorld(p) - root;
    // Blown aside by the kart, then springing back.
    at.xz += normalize(off + 0.001) * (close * lift * (2.2 + sin(_RushTime * 13.0 + phase)));
    float away = distance(root.xz, _RushEye.xz) / _RushDetail;
    float shown = _Soft > 0.5 ? 1.0 - smoothstep(_Far * 0.72, _Far, away) : 1.0 - step(_Far, away);
    return root + at * (shown * step(_Near, away));
#else
    return TransformObjectToWorld(p);
#endif
}

#endif
