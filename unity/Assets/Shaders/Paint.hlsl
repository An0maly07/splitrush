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

// ---- Air: sky, clouds and haze. Colours are linear. ----

// Soft noise that repeats without a seam. Red is billows, green and blue are how steeply they slope, alpha is wisps.
TEXTURE2D(_RushNoise);
SAMPLER(sampler_RushNoise);
// Strength of the cloud shadows, from 0 to 1.
float _RushClouds;
// Light thrown by boosts and drift sparks: place and reach in metres, and colour.
#define GLOWS 4
float4 _RushGlowAt[GLOWS];
half4 _RushGlowTint[GLOWS];

static const half3 HAZE = half3(0.6105, 0.8308, 0.8963), WARM = half3(1.0, 0.72, 0.4);
static const float HAZE_NEAR = 420, HAZE_FAR = 3000;

float3 SunWay() { return _MainLightPosition.xyz; }

// The sky in one direction: cream at the horizon, deep blue above, and a glow around the sun.
half3 SkyAt(float3 way)
{
    half3 c = lerp(half3(1.0, 0.8469, 0.5711), half3(0.3424, 0.7454, 0.9131), smoothstep(-0.06, 0.2, way.y));
    c = lerp(c, half3(0.0704, 0.3467, 0.8), smoothstep(0.15, 0.8, way.y));
    float near = saturate(dot(way, SunWay()));
    return c + WARM * (pow(near, 6.0) * 0.16 + pow(near, 60.0) * 0.45);
}

half3 HazeColour(float3 at)
{
    float toSun = saturate(dot(normalize(at - _WorldSpaceCameraPos), SunWay()));
    return lerp(HAZE, half3(1.0, 0.83, 0.62), pow(toSun, 5.0) * 0.6);
}

// Haze that softens the far side of the island, glows towards the sun and lies a little thicker in the valleys.
half3 Haze(half3 colour, float depth, float3 at)
{
    float mist = saturate((34.0 - at.y) / 50.0) * smoothstep(90.0, 900.0, depth) * 0.3;
    return lerp(colour, HazeColour(at), max(mist, smoothstep(HAZE_NEAR, HAZE_FAR, depth)));
}

// How much sun gets past the clouds that drift over the island.
half CloudLight(float3 at)
{
    // The clouds themselves float above it all.
    if (at.y > 150.0) return 1.0;
    float2 p = at.xz + SunWay().xz * ((180.0 - at.y) / max(0.2, SunWay().y));
    float c = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p / 760.0 + _RushTime * float2(0.006, 0.0035)).r;
    return 1.0 - smoothstep(0.54, 0.68, c) * 0.55 * _RushClouds;
}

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
static const half3 SKY_LIGHT = half3(0.74, 0.88, 1.02) * 1.66, GRASS_LIGHT = half3(0.56, 0.74, 0.42) * 1.6;

struct Look
{
    half3 colour;
    // Which way it faces with and without the fine grain, and where it is.
    float3 normal, plain, at;
    // Whether it takes shadows, how much it shines, and how much sun comes through from behind, each from 0 to 1.
    half receive, gloss, leafy;
};

// Three soft-edged bands of light: shade, middle and sun.
half Band(half lit)
{
    half x = lit * 0.5 + 0.5;
    return 0.36 + 0.24 * smoothstep(0.43, 0.49, x) + 0.22 * smoothstep(0.57, 0.63, x) + 0.18 * smoothstep(0.68, 0.78, x);
}

half3 Cartoon(Look s)
{
    Light sun = GetMainLight(TransformWorldToShadowCoord(s.at), s.at, half4(1, 1, 1, 1));
    half cloud = CloudLight(s.at), open = lerp(1.0, sun.shadowAttenuation, s.receive) * cloud;
    float3 eye = normalize(_WorldSpaceCameraPos - s.at);
    half facing = dot(s.normal, sun.direction), across = saturate(dot(s.plain, eye));
    half3 light = sun.color * (Band(facing) * open) + lerp(GRASS_LIGHT, SKY_LIGHT, s.normal.y * 0.5 + 0.5);
    // Colour warms up where the light turns into shade.
    half turn = smoothstep(-0.25, 0.0, facing) * (1.0 - smoothstep(0.05, 0.35, facing)) * open;
    light += half3(0.9, 0.34, 0.08) * (turn * 0.55);
    for (int i = 0; i < GLOWS; i++)
    {
        float3 to = _RushGlowAt[i].xyz - s.at;
        half fall = saturate(1.0 - dot(to, to) * _RushGlowAt[i].w);
        light += _RushGlowTint[i].rgb * (fall * fall * saturate(dot(s.normal, normalize(to)) * 0.6 + 0.4));
    }
    half3 lit = s.colour * light * INV_PI;
    // Sun shining through leaves and petals towards you.
    half behind = pow(saturate(dot(-eye, sun.direction)), 3.0) * s.leafy * open;
    lit += s.colour * s.colour * sun.color * (behind * 0.55);
    // A soft edge of sky light, then a clean highlight and the sky mirrored in anything shiny.
    half edge = pow(1.0 - across, 4.0) * (1.0 - smoothstep(50.0, 160.0, distance(s.at, _WorldSpaceCameraPos)));
    lit += SKY_LIGHT * (edge * 0.12 * saturate(s.plain.y * 0.5 + 0.6));
    if (s.gloss > 0.01)
    {
        // The paint is smoother than the brush strokes under it.
        float3 mirror = reflect(-eye, normalize(s.plain * 2.0 + s.normal));
        half shine = smoothstep(0.955, 0.975, dot(mirror, sun.direction)) * open;
        lit = lerp(lit, SkyAt(normalize(mirror + float3(0, 0.05, 0))), (0.05 + 0.6 * edge) * s.gloss * saturate(mirror.y + 0.6));
        lit += sun.color * (shine * 0.5 * s.gloss);
    }
    return lit;
}

#endif
