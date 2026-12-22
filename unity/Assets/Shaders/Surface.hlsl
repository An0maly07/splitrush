#ifndef SPLITRUSH_SURFACE_INCLUDED
#define SPLITRUSH_SURFACE_INCLUDED

// Shared by every Split Rush shader: sky and haze, what things are made of, and how light falls on them.
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Core.hlsl"
#include "Packages/com.unity.render-pipelines.universal/ShaderLibrary/Lighting.hlsl"
// Written by tools/unity-export: the names of the surfaces, and the light of the sky.
#include "Kinds.hlsl"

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

static const half3 HAZE = half3(0.4851, 0.6514, 0.7913);
static const float HAZE_NEAR = 160, HAZE_FAR = 4200;

float3 SunWay() { return _MainLightPosition.xyz; }

// The sky in one direction, without its clouds: pale at the horizon, deep blue above, and a glow around the sun.
half3 SkyAt(float3 way)
{
    float y = max(way.y, 0.0);
    half3 c = lerp(half3(0.62, 0.76, 0.88), half3(0.22, 0.46, 0.80), smoothstep(0.0, 0.34, y));
    c = lerp(c, half3(0.065, 0.20, 0.52), smoothstep(0.22, 0.95, y));
    float near = saturate(dot(way, SunWay()));
    c += half3(1.0, 0.86, 0.66) * (pow(near, 8.0) * 0.10 + pow(near, 90.0) * 0.35);
    // Below the horizon it is the light off the land.
    return lerp(c, half3(0.20, 0.27, 0.16), smoothstep(0.0, -0.25, way.y));
}

half3 HazeColour(float3 at)
{
    float toSun = saturate(dot(normalize(at - _WorldSpaceCameraPos), SunWay()));
    return lerp(HAZE, half3(0.95, 0.87, 0.74), pow(toSun, 8.0) * 0.4);
}

// Haze that softens the far side of the island and lies a little thicker in the valleys.
half3 Haze(half3 colour, float depth, float3 at)
{
    float mist = saturate((34.0 - at.y) / 60.0) * smoothstep(120.0, 1100.0, depth) * 0.16;
    return lerp(colour, HazeColour(at), max(mist, smoothstep(HAZE_NEAR, HAZE_FAR, depth)));
}

// How much sun gets past the clouds that drift over the island.
half CloudLight(float3 at)
{
    float2 p = at.xz + SunWay().xz * ((420.0 - at.y) / max(0.2, SunWay().y));
    float c = SAMPLE_TEXTURE2D(_RushNoise, sampler_RushNoise, p / 1100.0 + _RushTime * float2(0.004, 0.0024)).r;
    return 1.0 - smoothstep(0.5, 0.66, c) * 0.5 * _RushClouds;
}

// ---- What things are made of ----

// Colours with their heights in alpha. Then slopes, gloss and shade, worked out from the heights.
TEXTURE2D_ARRAY(_RushSkin);
TEXTURE2D_ARRAY(_RushSlope);
SAMPLER(sampler_RushSkin);
// Leaves, needles, blossom and grass, with see-through edges.
TEXTURE2D_ARRAY(_RushCards);
SAMPLER(sampler_RushCards);

// Set once by Look.cs, from Kinds.cs. As a table in here it would be filled in again for every pixel, which is very slow.
float4 _RushMade[KINDS];
float4 _RushShine[KINDS];
#define KINDS_TILE(kind) _RushMade[kind].x
#define KINDS_SCALE(kind) _RushMade[kind].y
#define KINDS_FORCE(kind) _RushMade[kind].z
#define KINDS_RELIEF(kind) _RushMade[kind].w
#define KINDS_ROUGH(kind) _RushShine[kind].x
#define KINDS_METAL(kind) _RushShine[kind].y
#define KINDS_COAT(kind) _RushShine[kind].z

// Tint, height, slope in the model's own space, how much rougher or smoother than usual, and shade.
struct Skin
{
    half3 tint;
    half high;
    float3 slope;
    half rough, shade;
};

Skin Made(int kind, half4 c, half4 d, float3 slope)
{
    Skin s;
    s.tint = max(0.0, 1.0 + (c.rgb * 1.992 - 1.0) * KINDS_FORCE(kind));
    s.high = c.a;
    s.slope = slope * KINDS_RELIEF(kind) * 2.0;
    s.rough = (d.b - 0.5) * KINDS_FORCE(kind);
    s.shade = lerp(1.0, d.a, min(1.0, KINDS_RELIEF(kind)));
    return s;
}

// The texture from three sides, so nothing needs its own unwrapped picture.
Skin Wrapped(int kind, float3 p, float3 n)
{
    float3 w = pow(abs(n), 5.0);
    w /= w.x + w.y + w.z + 1e-5;
    float3 q = p * KINDS_SCALE(kind);
    float tile = KINDS_TILE(kind);
    float2 a = float2(q.z, -q.y), b = float2(q.x, q.z), e = float2(q.x, -q.y);
    half4 c = SAMPLE_TEXTURE2D_ARRAY(_RushSkin, sampler_RushSkin, a, tile) * w.x + SAMPLE_TEXTURE2D_ARRAY(_RushSkin, sampler_RushSkin, b, tile) * w.y
        + SAMPLE_TEXTURE2D_ARRAY(_RushSkin, sampler_RushSkin, e, tile) * w.z;
    half4 da = SAMPLE_TEXTURE2D_ARRAY(_RushSlope, sampler_RushSkin, a, tile), db = SAMPLE_TEXTURE2D_ARRAY(_RushSlope, sampler_RushSkin, b, tile),
        de = SAMPLE_TEXTURE2D_ARRAY(_RushSlope, sampler_RushSkin, e, tile);
    float2 sa = da.xy - 0.5, sb = db.xy - 0.5, se = de.xy - 0.5;
    return Made(kind, c, da * w.x + db * w.y + de * w.z, float3(0.0, -sa.y, sa.x) * w.x + float3(sb.x, 0.0, sb.y) * w.y + float3(se.x, -se.y, 0.0) * w.z);
}

// Laid flat on the ground: one look instead of three.
Skin Laid(int kind, float2 p, float scale)
{
    float2 q = p * KINDS_SCALE(kind) * scale;
    half4 d = SAMPLE_TEXTURE2D_ARRAY(_RushSlope, sampler_RushSkin, q, KINDS_TILE(kind));
    return Made(kind, SAMPLE_TEXTURE2D_ARRAY(_RushSkin, sampler_RushSkin, q, KINDS_TILE(kind)), d, float3(d.x - 0.5, 0.0, d.y - 0.5));
}

Skin Blend(Skin a, Skin b, half t)
{
    a.tint = lerp(a.tint, b.tint, t);
    a.high = lerp(a.high, b.high, t);
    a.slope = lerp(a.slope, b.slope, t);
    a.rough = lerp(a.rough, b.rough, t);
    a.shade = lerp(a.shade, b.shade, t);
    return a;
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

// Light from the whole sky on something that faces one way.
half3 Ambient(float3 n)
{
    // Worked out for the browser version, where x runs the other way.
    float x = -n.x, y = n.y, z = n.z;
    return max(0.0, SKY_LIGHT[0] + SKY_LIGHT[1] * y + SKY_LIGHT[2] * z + SKY_LIGHT[3] * x + SKY_LIGHT[4] * (x * y) + SKY_LIGHT[5] * (y * z)
        + SKY_LIGHT[6] * (3.0 * z * z - 1.0) + SKY_LIGHT[7] * (x * z) + SKY_LIGHT[8] * (x * x - y * y));
}

// The sky as something mirrors it: with its clouds if it is smooth, and blurred if it is rough.
half3 Mirrored(float3 way, half rough)
{
    half3 c = SkyAt(way);
    float up = max(way.y, 0.0), blur = rough * 6.0;
    float2 p = way.xz / (up + 0.09);
    half thick = SAMPLE_TEXTURE2D_LOD(_RushNoise, sampler_RushNoise, p * 0.055, blur).r * 0.65 + SAMPLE_TEXTURE2D_LOD(_RushNoise, sampler_RushNoise, p * 0.17 + 0.31, blur).r * 0.35;
    c = lerp(c, half3(1.02, 1.0, 0.98), smoothstep(0.51, 0.62, thick) * smoothstep(0.015, 0.16, up) * 0.85);
    return lerp(c, Ambient(way) * 1.1, smoothstep(0.12, 0.7, rough)) * 0.9;
}

struct Look
{
    half3 colour;
    // Which way it faces with and without the fine grain, and where it is.
    float3 normal, plain, at;
    // Roughness, metal, clear varnish on top, shade in its hollows, whether it takes shadows, and how much sun comes through
    // from behind, each from 0 to 1.
    half rough, metal, coat, shade, receive, through;
};

// How strongly a surface mirrors the sun (GGX), for a given roughness.
half3 Highlight(half3 f0, float rough, float3 n, float3 eye, float3 sun, float lit, float across)
{
    float a = max(rough * rough, 0.003), a2 = a * a;
    float3 h = normalize(eye + sun);
    float nh = saturate(dot(n, h)), d = nh * nh * (a2 - 1.0) + 1.0;
    float v = 0.5 / (lit * sqrt(across * across * (1.0 - a2) + a2) + across * sqrt(lit * lit * (1.0 - a2) + a2) + 1e-5);
    half3 f = f0 + (1.0 - f0) * pow(1.0 - saturate(dot(eye, h)), 5.0);
    return f * min(a2 / (PI * d * d) * v, 120.0);
}

half3 Lit(Look s)
{
    Light sun = GetMainLight(TransformWorldToShadowCoord(s.at), s.at, half4(1, 1, 1, 1));
    half open = lerp(1.0, sun.shadowAttenuation, s.receive) * CloudLight(s.at);
    float3 eye = normalize(_WorldSpaceCameraPos - s.at);
    float facing = saturate(dot(s.normal, sun.direction)), across = saturate(dot(s.normal, eye)) + 1e-4;
    half3 diffuse = s.colour * (1.0 - s.metal), f0 = lerp(0.04, s.colour, s.metal);

    // The sun.
    half3 lit = sun.color * (facing * open) * (diffuse * INV_PI + Highlight(f0, s.rough, s.normal, eye, sun.direction, facing, across));
    // Sun shining through leaves and petals towards you.
    lit += diffuse * diffuse * sun.color * (pow(saturate(dot(-eye, sun.direction)), 3.0) * s.through * 0.5 * open);

    // Light from boosts and sparks.
    for (int i = 0; i < GLOWS; i++)
    {
        float3 to = _RushGlowAt[i].xyz - s.at;
        half fall = saturate(1.0 - dot(to, to) * _RushGlowAt[i].w);
        lit += diffuse * _RushGlowTint[i].rgb * (fall * fall * saturate(dot(s.normal, normalize(to)) * 0.6 + 0.4) * INV_PI);
    }

    // The sky: soft light all over, and its mirror image.
    float4 r = s.rough * float4(-1, -0.0275, -0.572, 0.022) + float4(1, 0.0425, 1.04, -0.04);
    float a = min(r.x * r.x, exp2(-9.28 * across)) * r.x + r.y;
    float2 share = float2(-1.04, 1.04) * a + r.zw;
    half3 gleam = f0 * share.x + share.y;
    lit += (Ambient(s.normal) * diffuse + Mirrored(reflect(-eye, s.normal), s.rough) * gleam) * s.shade;

    // Clear varnish over paint is smoother than what is under it.
    if (s.coat > 0.01)
    {
        float square = saturate(dot(s.plain, eye)), front = saturate(dot(s.plain, sun.direction));
        half f = (0.04 + 0.96 * pow(1.0 - square, 5.0)) * s.coat;
        lit = lit * (1.0 - f) + Mirrored(reflect(-eye, s.plain), 0.05) * f + sun.color * (front * open * s.coat) * Highlight(0.04, 0.09, s.plain, eye, sun.direction, front, square + 1e-4);
    }
    return lit;
}

#endif
