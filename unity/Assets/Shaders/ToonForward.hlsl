#ifndef SPLITRUSH_TOON_FORWARD_INCLUDED
#define SPLITRUSH_TOON_FORWARD_INCLUDED

#include "ToonInput.hlsl"

struct Varyings
{
    float4 position : SV_POSITION;
    // Place and direction in the model's own space, which the paint sticks to.
    float3 at : TEXCOORD0;
    float3 upward : TEXCOORD1;
    float3 world : TEXCOORD2;
    float3 normal : TEXCOORD3;
    half4 colour : TEXCOORD4;
    float3 uv : TEXCOORD5;
    float3 lie : TEXCOORD6;
};

Varyings Vert(Attributes v)
{
    Varyings o;
    UNITY_SETUP_INSTANCE_ID(v);
    o.world = WorldPoint(v.position.xyz);
    o.position = TransformWorldToHClip(o.world);
    o.normal = TransformObjectToWorldNormal(v.normal);
    // The paint was made for the browser version, where x runs the other way.
    o.at = v.position.xyz * float3(-1, 1, 1);
    o.upward = v.normal;
    o.colour = half4(SRGBToLinear(v.colour.rgb), v.colour.a * 255.0);
    o.uv = float3(TRANSFORM_TEX(v.uv, _BaseMap), o.position.w);
    o.lie = v.lie;
    return o;
}

#if defined(_LAND)
// Island ground: meadow, flower fields, striped hills, sandy tracks, rock where it is steep and icing on the peaks.
half3 Ground(float3 at, float3 up, float3 lie, out float relief)
{
    const float3 FLAT = float3(0, 1, 0);
    float wave = at.y * 0.8 + sin(at.x * 0.07) * 1.1 + cos(at.z * 0.08) * 1.1;
    half4 g = Brush(GRASS, at, FLAT), big = Brush(GRASS, at.zyx * 0.13, FLAT);
    float fuzz = g.a - 0.5;
    float band = smoothstep(-0.12, 0.12, sin(wave * 0.62) + fuzz * 0.35);
    // Broad drifts of colour, so no two fields look alike.
    float drift = sin(at.x * 0.021 + 1.7 * sin(at.z * 0.013)) + cos(at.z * 0.026 + 1.3 * sin(at.x * 0.011));
    half3 meadow = lerp(half3(0.1500, 0.5972, 0.1912), half3(0.2747, 0.7011, 0.1683), smoothstep(0.1, 0.5, drift + fuzz * 0.6));
    meadow = lerp(meadow, half3(0.0953, 0.5149, 0.2086), smoothstep(0.5, 0.9, fuzz * 0.6 - drift));
    half3 striped = lerp(half3(0.0931, 0.5029, 0.1559), half3(0.3813, 0.7454, 0.1946), band);
    half3 grassy = lerp(meadow, striped, smoothstep(0.45, 0.6, lie.x + fuzz * 0.2)) * g.rgb * lerp(1.0, big.rgb, 0.5);
    half4 r = Brush(ROCK, at, up);
    half3 rocky = lerp(half3(0.4851, 0.2307, 0.1248), half3(0.6939, 0.3712, 0.2016), smoothstep(-0.2, 0.2, sin(at.y * 0.5 + sin(at.x * 0.06) * 1.4))) * r.rgb;
    half4 d = Brush(SAND, at, FLAT);
    float path = min(lie.y, lie.z * 2.5 - 1.5) + fuzz * 1.6;
    half3 sandy = lerp(half3(0.9216, 0.5776, 0.1878), half3(0.7835, 0.4233, 0.1221), smoothstep(-1.4, -0.7, path)) * d.rgb;
    grassy = lerp(sandy, grassy, smoothstep(-0.25, 0.25, path));
    float steep = 1.0 - smoothstep(0.62, 0.7, up.y + fuzz * 0.12);
    half3 colour = lerp(grassy, rocky, steep);
    // Peaks are iced like buns, with the icing running down in drips.
    float turn = atan2(sin(at.x * 0.045), cos(at.z * 0.045));
    float icing = smoothstep(-0.6, 0.6, at.y - 92.0 - sin(at.x * 0.16) * 5.0 - sin(at.z * 0.19 + turn) * 5.0);
    half3 cream = lerp(half3(1.0, 0.5841, 0.6724), half3(1.0, 0.9387, 0.7991), smoothstep(0.0, 14.0, at.y - 94.0));
    colour = lerp(colour, cream * lerp(1.0, d.rgb, 0.4), icing);
    relief = lerp(g.a / PAINT_SCALE[GRASS], r.a / PAINT_SCALE[ROCK] * 1.6, steep) * (1.0 - icing) * 0.07;
    return colour;
}
#endif

half4 Frag(Varyings i, bool front : SV_IsFrontFace) : SV_Target
{
    Look s;
    s.gloss = s.leafy = 0;
    float3 normal = normalize(i.normal);
    if (_Cull < 0.5 && !front) normal = -normal;
    s.plain = normal;
    half3 colour = _Color.rgb;
    float relief;
#if defined(_LAND)
    colour = Ground(i.at, normalize(i.upward), i.lie, relief);
    // Gusts of wind roll over the meadows.
    float gust = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, i.world.xz / 170.0 + _RushTime * float2(0.05, 0.028)).r;
    colour *= 1.0 + (smoothstep(0.35, 0.75, gust) - 0.4) * 0.22 * saturate(colour.g * 3.0 - colour.r * 3.0 + 0.2);
#else
    #if defined(_MAP)
    colour *= SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, i.uv.xy).rgb;
    #else
    colour *= i.colour.rgb;
    #endif
    #if defined(_GROUND)
    // A picture laid flat, with fine grain on top.
    int kind = (int)(_Grain + 0.5);
    half4 paint = Brush(kind, i.at, float3(0, 1, 0));
    colour *= lerp(1.0, paint.rgb, _Force);
    relief = paint.a / PAINT_SCALE[kind] * _Force * 0.05;
    s.gloss = _Gloss;
    #else
    int kind = (int)(i.colour.a + 0.5);
    half4 paint = Brush(kind, i.at, i.upward);
    colour *= paint.rgb;
    relief = paint.a / PAINT_SCALE[kind] * 0.05;
    // Smooth paint shines, mushroom caps a little less. Leaves let the sun through.
    s.gloss = kind == 0 ? 0.8 : kind == 8 ? 0.45 : kind == 13 ? 0.25 : 0.0;
    s.leafy = kind == 1 || kind == 2 ? 1.0 : 0.0;
    #endif
#endif
#if defined(_BUMPS)
    normal = Emboss(i.world, normal, SAMPLE_TEXTURE2D(_BumpMap, sampler_BumpMap, i.uv.xy).r * 2.2);
#endif
    // Fine grain only shows up close. Further away it would flicker.
    normal = Emboss(i.world, normal, relief * (1.0 - smoothstep(12.0, 70.0, i.uv.z)));
    s.colour = colour;
    s.normal = normal;
    s.at = i.world;
    s.receive = _Receive;
    half3 lit = Cartoon(s) + _Emission.rgb;
    return half4(lerp(lit, Haze(lit, i.uv.z, i.world), _Haze), 1);
}

#endif
