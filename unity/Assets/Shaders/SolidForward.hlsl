#ifndef SPLITRUSH_SOLID_FORWARD_INCLUDED
#define SPLITRUSH_SOLID_FORWARD_INCLUDED

#include "SolidInput.hlsl"

struct Varyings
{
    float4 position : SV_POSITION;
    // Place and direction in the model's own space, which the surface sticks to.
    float3 at : TEXCOORD0;
    float3 upward : TEXCOORD1;
    float3 world : TEXCOORD2;
    float3 normal : TEXCOORD3;
    // Alpha is how far up a strand of fur this is, from 0 to 1.
    half4 colour : TEXCOORD4;
    float3 uv : TEXCOORD5;
    nointerpolation float kind : TEXCOORD6;
    // How the model is turned, to turn the slopes of its surface along with it.
    nointerpolation float3 turnX : TEXCOORD7;
    nointerpolation float3 turnY : TEXCOORD8;
    nointerpolation float3 turnZ : TEXCOORD9;
#if defined(_LAND)
    float3 lie : TEXCOORD10;
#endif
};

Varyings Vert(Attributes v)
{
    Varyings o;
    UNITY_SETUP_INSTANCE_ID(v);
    float strand = 0;
#if defined(FUR) && UNITY_ANY_INSTANCING_ENABLED
    // The same shape again and again, each a little further out and hanging a little lower.
    strand = UNITY_GET_INSTANCE_ID(v) / FUR;
    v.position.xyz += (v.normal + float3(0.0, -0.5, -0.55) * strand) * (strand * v.uv.x * _Coat);
#endif
    o.world = WorldPoint(v.position.xyz);
    o.position = TransformWorldToHClip(o.world);
    o.normal = TransformObjectToWorldNormal(v.normal);
    // The surfaces were made for the browser version, where x runs the other way.
    o.at = v.position.xyz * float3(-1, 1, 1);
    o.upward = v.normal * float3(-1, 1, 1);
    o.colour = half4(SRGBToLinear(v.colour.rgb), strand);
    o.kind = v.colour.a * 255.0;
#if defined(_MAP) || defined(_BUMPS)
    o.uv = float3(TRANSFORM_TEX(v.uv, _BaseMap), o.position.w);
#else
    o.uv = float3(v.uv, o.position.w);
#endif
    float3x3 m = (float3x3)UNITY_MATRIX_M;
    float size = 1.0 / max(1e-5, length(m._m01_m11_m21));
    o.turnX = m._m00_m10_m20 * -size;
    o.turnY = m._m01_m11_m21 * size;
    o.turnZ = m._m02_m12_m22 * size;
#if defined(_LAND)
    o.lie = v.lie;
#endif
    return o;
}

#if defined(_LAND)
// Island ground: grass, sandy tracks and beaches, rock where it is steep and snow on the peaks.
half3 Ground(float3 at, float3 up, float3 lie, out Skin skin, out half rough)
{
    half3 wide = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, at.xz / 310.0).rga, near = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, at.xz / 47.0).rga;
    // Two sizes of grass on top of each other, so the pattern never shows.
    Skin turf = Laid(KIND_GRASS, at.xz, 1.0), broad = Laid(KIND_GRASS, at.zx + 7.3, 0.23);
    turf.tint *= lerp(1.0, broad.tint, 0.6);
    half3 grassy = lerp(half3(0.0844, 0.1946, 0.0296), half3(0.2122, 0.3419, 0.0595), smoothstep(0.3, 0.7, wide.x * 0.6 + near.x * 0.4));
    grassy = lerp(grassy, half3(0.3663, 0.3515, 0.0976), smoothstep(0.58, 0.78, wide.z * 0.6 + near.y * 0.4) * 0.55);
    half3 colour = grassy * turf.tint;
    rough = KINDS_ROUGH(KIND_GRASS);
    skin = turf;

    // Tracks and shores: sand, with grass creeping in at the edges.
    float path = min(lie.y, lie.z * 2.5 - 1.5) + (near.x - 0.5) * 5.0 + (turf.high - 0.5) * 1.4;
    float shore = smoothstep(9.0, 2.0, at.y + 30.0 + near.x * 5.0);
    float sandy = max(smoothstep(0.35, -0.35, path), shore);
    Skin dust = Laid(KIND_DIRT, at.xz, 1.0), beach = Laid(KIND_SAND, at.xz, 1.0);
    float wet = max(shore, smoothstep(2.5, 0.8, lie.z));
    skin = Blend(skin, Blend(dust, beach, wet), sandy);
    colour = lerp(colour, lerp(half3(0.3968, 0.2384, 0.0976), half3(0.6939, 0.5271, 0.2705), wet) * lerp(dust.tint, beach.tint, wet), sandy);

    // Bare rock where it is too steep to grow anything.
    Skin stone = Wrapped(KIND_ROCK, at, up);
    float steep = smoothstep(0.74, 0.62, up.y + (turf.high - 0.5) * 0.16 + (near.x - 0.5) * 0.18);
    half3 rocky = lerp(half3(0.2051, 0.1714, 0.1384), half3(0.3763, 0.2832, 0.1946), smoothstep(0.35, 0.65, near.y * 0.5 + 0.25 + 0.25 * sin(at.y * 0.42 + wide.x * 9.0))) * stone.tint;
    colour = lerp(colour, rocky, steep);
    skin = Blend(skin, stone, steep);

    // Snow on the peaks, thinner where it is steep.
    float snow = smoothstep(-5.0, 5.0, at.y - 92.0 - (near.x - 0.5) * 34.0 - (stone.high - 0.5) * 12.0 - (1.0 - up.y) * 26.0);
    rough = lerp(rough, 0.6, snow);
    skin.slope *= 1.0 - snow * 0.6;
    return lerp(colour, half3(0.86, 0.9, 0.96) * lerp(1.0, beach.tint, 0.25), snow);
}
#endif

#if defined(FUR)
// How many layers this coat is drawn in.
float _Layers;
#endif

half4 Frag(Varyings i, bool front : SV_IsFrontFace) : SV_Target
{
    Look s;
    int kind = (int)(i.kind + 0.5);
    float3 normal = normalize(i.normal), rounded = normal;
    if (_Cull < 0.5 && !front) normal = -normal;
    half3 colour = _Color.rgb, glow = _Emission.rgb;
    half alpha = 1;
    Skin skin;
    s.through = 0;
#if defined(_LAND)
    colour = Ground(i.at, normalize(i.upward), i.lie, skin, s.rough);
    // Gusts of wind roll over the meadows.
    float gust = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, i.world.xz / 170.0 + _RushTime * float2(0.05, 0.028)).r;
    colour *= 1.0 + (smoothstep(0.35, 0.75, gust) - 0.4) * 0.12 * saturate((colour.g - colour.r) * 8.0);
    kind = KIND_GRASS;
#else
    #if defined(_MAP)
    half4 picture = SAMPLE_TEXTURE2D(_BaseMap, sampler_BaseMap, i.uv.xy);
    colour *= picture.rgb;
    alpha = picture.a;
    glow *= lerp(1.0, picture.rgb, _GlowMap);
    #else
    colour *= i.colour.rgb;
    #endif
    #if defined(_GROUND)
    // A picture laid flat, with fine grain on top.
    kind = (int)(_Grain + 0.5);
    skin = Laid(kind, i.at.xz, 1.0);
    colour *= lerp(1.0, skin.tint, _Force);
    #else
    skin = Wrapped(kind, i.at, i.upward);
    colour *= skin.tint;
    #endif
    s.rough = KINDS_ROUGH(kind);
#endif
#if defined(FUR)
    // Only the tips catch the light. It is dark down between the strands.
    half strand = i.colour.a;
    clip(strand < 0.01 ? 1.0 : skin.high * 1.05 - strand);
    half patchy = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, i.at.xy * 0.21 + i.at.z * 0.13).r;
    // Seen from outside, the last layer is always the tips, however few layers there are.
    strand = _Layers < 1.5 ? 0.6 : min(1.0, strand * FUR / _Layers);
    colour *= lerp(0.55, 1.25, sqrt(strand)) * lerp(0.72, 1.24, smoothstep(0.3, 0.7, patchy)) * lerp(0.86, 1.1, smoothstep(-0.6, 0.9, i.upward.y));
    skin.rough = 0;
    skin.shade = lerp(0.6, 1.0, strand);
    skin.slope = 0;
#endif
#if defined(_CUTOUT)
    if (kind == KIND_CARD)
    {
        float2 size = fwidth(i.uv.xy) * 512.0;
        half4 leaf = Leaf(i.uv.xy);
        colour *= leaf.rgb * 1.992;
        // Leaves far away would thin out to nothing without this. Right in front of the lens they would hide the kart.
        alpha = leaf.a * (1.0 + max(0.0, log2(max(size.x, size.y))) * 0.3) * smoothstep(2.5, 6.5, i.uv.z);
        normal = rounded;
        s.through = 1;
    }
    // Softening these edges through the picture's own smoothing makes them vanish in Chrome on a Mac.
    clip(alpha - 0.5);
#endif
    s.plain = normal;
#if defined(_BUMPS)
    normal = Emboss(i.world, normal, SAMPLE_TEXTURE2D(_BumpMap, sampler_BumpMap, i.uv.xy).r * 0.12);
#endif
    s.normal = normalize(normal + i.turnX * skin.slope.x + i.turnY * skin.slope.y + i.turnZ * skin.slope.z);
    s.colour = colour;
    s.rough = clamp(s.rough + skin.rough * 0.7, 0.04, 1.0);
    s.metal = KINDS_METAL(kind);
    s.coat = KINDS_COAT(kind) * _Coat;
    s.shade = skin.shade;
    s.at = i.world;
    s.receive = _Receive;
#if defined(FUR)
    s.coat = 0;
#endif
    half3 lit = Lit(s) + glow;
    return half4(lerp(lit, Haze(lit, i.uv.z, i.world), _Haze), alpha);
}

#endif
