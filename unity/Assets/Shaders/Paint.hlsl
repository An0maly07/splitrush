#ifndef SPLITRUSH_PAINT_INCLUDED
#define SPLITRUSH_PAINT_INCLUDED

// Shared by every Split Rush shader: haze, the painted surfaces and the cartoon light.
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"

// Set once a frame by Look.cs.
float _RushTime;
float3 _RushPlayer;
float3 _RushEye;
// Scales every drawing distance: 1 on high quality, less on low.
float _RushDetail;

// Haze that softens the far side of the island. Colours are linear.
static const half3 HAZE = half3(0.6105, 0.8308, 0.8963);
static const float HAZE_NEAR = 420, HAZE_FAR = 3000;

half3 Haze(half3 colour, float depth) { return lerp(colour, HAZE, smoothstep(HAZE_NEAR, HAZE_FAR, depth)); }

// ---- Painted surfaces ----

TEXTURE2D_ARRAY(_Paint);
SAMPLER(sampler_Paint);

// One layer per surface: repeats per metre, and how strongly the paint shows.
#define GRASS 1
#define ROCK 9
#define SAND 12
static const float PAINT_SCALE[14] = { 0.5, 0.3, 0.42, 0.42, 0.85, 0.95, 0.9, 0.2, 0.4, 0.1, 0.2, 0.4, 0.16, 0.9 };
static const float PAINT_FORCE[14] = { 1.0, 1.2, 1.25, 1.3, 1.5, 1.35, 1.5, 1.4, 1.5, 1.5, 1.4, 1.4, 1.4, 1.3 };

// Paint from three sides, so nothing needs its own unwrapped texture. Alpha is the height of the brush marks.
half4 Brush(int kind, float3 p, float3 n)
{
    float3 w = abs(n);
    w *= w;
    w *= w;
    w /= w.x + w.y + w.z + 1e-5;
    float3 q = p * PAINT_SCALE[kind];
    half4 c = SAMPLE_TEXTURE2D_ARRAY(_Paint, sampler_Paint, float2(q.z, -q.y), kind) * w.x
        + SAMPLE_TEXTURE2D_ARRAY(_Paint, sampler_Paint, float2(q.x, q.z), kind) * w.y
        + SAMPLE_TEXTURE2D_ARRAY(_Paint, sampler_Paint, float2(q.x, -q.y), kind) * w.z;
    c.rgb = max(0.05, 1.0 + (c.rgb * 1.992 - 1.0) * PAINT_FORCE[kind]);
    return c;
}

// Tilts a normal by the slope of a height, using only how it changes from pixel to pixel.
float3 Emboss(float3 at, float3 n, float h)
{
    float2 dh = float2(ddx(h), ddy(h));
    float3 sx = ddx(at), sy = ddy(at);
    float3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    float3 g = sign(det) * (dh.x * r1 + dh.y * r2);
    return normalize(abs(det) * n - g);
}

// ---- Light ----

// Light from the sky above and off the grass below.
static const half3 SKY_LIGHT = half3(0.7758, 0.9047, 1.0) * 1.75, GRASS_LIGHT = half3(0.5457, 0.7991, 0.3813) * 1.75;

// Three soft-edged bands of light: shade, middle and sun.
half Band(half lit)
{
    half x = lit * 0.5 + 0.5;
    return (128.0 + 46.0 * smoothstep(0.44, 0.48, x) + 46.0 * smoothstep(0.58, 0.62, x) + 35.0 * smoothstep(0.8, 0.84, x)) / 255.0;
}

half3 Cartoon(half3 colour, float3 normal, float3 at, half receive)
{
    Light sun = GetMainLight(TransformWorldToShadowCoord(at), at, half4(1, 1, 1, 1));
    half shadow = lerp(1.0, sun.shadowAttenuation, receive);
    half3 light = sun.color * (Band(dot(normal, sun.direction)) * shadow) + lerp(GRASS_LIGHT, SKY_LIGHT, normal.y * 0.5 + 0.5);
    return colour * light * INV_PI;
}

#endif
