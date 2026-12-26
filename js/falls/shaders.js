import { NOISE, STARFIELD } from '../glsl.js';

// Four templates, compiled on demand. Units are kilometres; the camera sits at (0, alt, 0)
// above a curved ground, so every world gets a real horizon and real parallax.

const HEAD = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float uTime; uniform float uAspect; uniform float uTanHalf; uniform float uYaw; uniform float uPitch;
uniform float uAlt; uniform float uR; uniform float uCover; uniform sampler2D tScene; uniform float uExposure;
uniform vec3 uSun; uniform vec3 uSunCol; uniform float uSunSize; uniform vec3 uSkyZen; uniform vec3 uSkyHor;
uniform float uHs; uniform float uAtmo; uniform float uFogDen; uniform vec3 uFogCol;
uniform float uCloudBase; uniform float uCloudTop; uniform float uCloudCover; uniform vec3 uCloudCol; uniform float uCloudScale;
uniform vec3 uGroundA; uniform vec3 uGroundB; uniform vec3 uGroundC; uniform float uAmp; uniform float uScale;
uniform float uSea; uniform vec3 uSeaCol; uniform float uMapSea; uniform float uVeil;
uniform vec4 uFeat; uniform vec4 uFeat2; uniform vec4 uFeat3; uniform vec2 uOffset;
uniform sampler2D uTex; uniform float uTexOn; uniform vec2 uLand; uniform float uTexBias;
uniform sampler2D uCloudTex; uniform float uCloudMapOn;
uniform sampler2D uParentTex; uniform float uParentOn; uniform vec3 uParentDir; uniform float uParentAng; uniform float uParentRing; uniform vec3 uParentTint;
uniform sampler2D uRingTex;
uniform float uIce; uniform float uFloor;
uniform vec4 uDeckAlt; uniform vec4 uDeckScale; uniform vec4 uDeckDen;
uniform vec3 uDeck0; uniform vec3 uDeck1; uniform vec3 uDeck2; uniform vec3 uDeck3;
uniform float uWind; uniform float uLightScale; uniform vec3 uGlow; uniform float uGlowAmt; uniform float uDark; uniform float uLightning; uniform float uRing;
uniform float uHeat;
#define PI 3.14159265
${NOISE}
${STARFIELD}

vec3 camRay(out vec3 fw){
  vec2 ndc = vUv * 2.0 - 1.0;
  float cp = cos(uPitch);
  fw = vec3(sin(uYaw) * cp, sin(uPitch), -cos(uYaw) * cp);
  vec3 rt = normalize(cross(fw, vec3(0.0, 1.0, 0.0)));
  vec3 up = cross(rt, fw);
  return normalize(fw + rt * ndc.x * uTanHalf * uAspect + up * ndc.y * uTanHalf);
}

// sphere of radius R centred below the camera
float hitSphere(vec3 ro, vec3 rd, float R, out float tFar){
  vec3 c = vec3(0.0, -R, 0.0);
  vec3 oc = ro - c; float b = dot(oc, rd); float cc = dot(oc, oc) - R * R;
  float h = b * b - cc; tFar = -1.0;
  if (h < 0.0) return -1.0;
  h = sqrt(h); tFar = -b + h;
  return -b - h;
}

// closest approach of a ray to the planet centre, as an altitude
float minAlt(vec3 ro, vec3 rd, float R){
  vec3 oc = ro - vec3(0.0, -R, 0.0);
  float t = max(0.0, -dot(oc, rd));
  return length(oc + rd * t) - R;
}

vec3 sunDisc(vec3 rd, float k){
  float d = dot(rd, uSun);
  float a = acos(clamp(d, -1.0, 1.0));
  float disc = (1.0 - smoothstep(uSunSize * 0.9, uSunSize * 1.05, a));
  return uSunCol * (disc * 60.0 * k + exp(-a / (uSunSize * 3.0)) * 1.2 * k);
}

// the planet, moon or companion that hangs in the sky
vec4 parent(vec3 rd){
  if (uParentOn < 0.5) return vec4(0.0);
  float c = dot(rd, uParentDir);
  float s = sin(uParentAng);
  vec3 col = vec3(0.0); float a = 0.0;
  if (c > cos(uParentAng)){
    vec3 w = uParentDir;
    vec3 u = normalize(cross(w, vec3(0.0, 1.0, 0.0)));
    vec3 v = cross(u, w);
    vec2 q = vec2(dot(rd, u), dot(rd, v)) / s;
    float r2 = dot(q, q);
    if (r2 < 1.0){
      vec3 n = normalize(q.x * u + q.y * v - sqrt(1.0 - r2) * w);
      // the planet's own frame: its poles roughly up in our sky
      float lat = asin(clamp(dot(n, v), -1.0, 1.0));
      float lon = atan(dot(n, u), dot(n, -w)) + uTime * 0.004;
      vec3 tex = texture2D(uParentTex, vec2(0.5 + lon / (2.0 * PI), 0.5 + lat / PI)).rgb * uParentTint;
      vec3 Ls = normalize(mix(uSun, -uParentDir + vec3(0.0, 0.0, 0.2), 1.0 - smoothstep(-0.1, 0.12, uSun.y)));
      float lit = clamp(dot(n, Ls), 0.0, 1.0) * 0.95 + 0.012;
      float limb = 0.75 + 0.25 * sqrt(1.0 - r2);
      col = tex * lit * limb * 1.6;
      a = (1.0 - smoothstep(0.985, 1.0, r2));
    }
  }
  // the rings, seen almost edge on from a moon in the ring plane
  if (uParentRing > 0.5){
    vec3 w = uParentDir;
    vec3 u = normalize(cross(w, vec3(0.0, 1.0, 0.0)));
    vec3 v = cross(u, w);
    vec2 q = vec2(dot(rd, u), dot(rd, v)) / s;
    float tl = 0.045;
    float y = q.y - q.x * 0.12;
    float rr = length(vec2(q.x, y / tl));
    bool front = y < 0.0;
    if (rr > 1.24 && rr < 2.27 && (front || a < 0.5)){
      float t = (rr - 1.24) / (2.27 - 1.24);
      vec4 ring = texture2D(uRingTex, vec2(t, 0.5));
      float ra = ring.a * 0.85;
      col = mix(col, ring.rgb * 1.3, ra);
      a = max(a, ra);
    }
  }
  return vec4(col, a);
}

vec3 stars(vec3 rd){ return starfield(rd) * 1.2; }

// sky with Rayleigh-like falloff, fading to space with height
vec3 sky(vec3 rd, float alt){
  float thin = exp(-max(alt, 0.0) / uHs);
  float up = clamp(rd.y, -0.2, 1.0);
  vec3 c = mix(uSkyHor, uSkyZen, pow(max(up, 0.0), 0.45));
  float sd = clamp(dot(rd, uSun), 0.0, 1.0);
  c += uSunCol * uSkyHor * (pow(sd, 6.0) * 0.6 + pow(sd, 40.0) * 0.8);
  float sunUp = smoothstep(-0.25, 0.1, uSun.y);
  c *= mix(0.03, 1.0, sunUp);
  // the limb of the atmosphere, from above
  float ma = minAlt(vec3(0.0, alt, 0.0), rd, uR);
  float limb = exp(-max(ma, 0.0) / uHs) * (1.0 - thin) * smoothstep(-0.02, 0.06, dot(normalize(vec3(0.0, alt + uR, 0.0) + rd * 1.0), uSun) + 0.4);
  float atmoK = uAtmo * thin;
  vec3 space = stars(rd);
  vec3 col = mix(space, c, clamp(atmoK, 0.0, 1.0));
  col += uSkyHor * limb * min(uAtmo, 1.0) * 1.6 * sunUp;
  return col;
}
`;

// shared ground: terrain, sea, features
const GROUND = /* glsl */`
float craterField(vec2 p){
  vec2 c = floor(p); vec2 f = fract(p);
  float h = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){
    vec2 g = vec2(float(x), float(y));
    vec2 o = hash22(c + g);
    float r = 0.18 + 0.3 * hash12(c + g + 7.3);
    float d = length(g + o - f) / r;
    float on = step(0.45, hash12(c + g + 3.1));
    h += on * (d < 1.0 ? (d * d - 1.0) * 0.55 : 0.0) + on * exp(-(d - 1.0) * (d - 1.0) * 10.0) * 0.22;
  }
  return h;
}

// Mars: a fan of old river channels, now ridges, inside a crater rim
float delta(vec2 p){
  vec2 q = p - vec2(0.0, 6.0);
  float r = length(q);
  float a = atan(q.x, -q.y);
  float fan = (1.0 - smoothstep(4.5, 7.5, r)) * (1.0 - smoothstep(0.6, 1.3, abs(a)));
  float w = fbm2(p * 0.35) * 3.0;
  float ch = exp(-pow(sin(a * 34.0 + w + r * 0.6) * 2.2, 2.0));
  float ch2 = exp(-pow(sin(a * 90.0 + w * 2.3 - r * 2.0) * 2.6, 2.0)) * 0.5;
  float rim = smoothstep(16.0, 21.0, length(p - vec2(0.0, -8.0))) * (0.6 + 0.6 * fbm2(p * 0.12));
  return fan * (0.03 + (ch + ch2) * 0.022) + rim * 0.9;
}

float baseH(vec2 p){
  p += uOffset;
  vec2 s = p / uScale;
  float h = (fbm2(s) - 0.5) * uAmp;
  if (uFeat3.w > 0.0) h += ridged2(s * 0.7) * uAmp * uFeat3.w;
  if (uFeat.x > 0.0) h += craterField(s * 0.35) * uAmp * 1.6 * uFeat.x + craterField(s * 2.5) * uAmp * 0.6 * uFeat.x + craterField(s * 9.0) * uAmp * 0.12 * uFeat.x;
  if (uFeat.y > 0.0) h += delta(p) * uFeat.y;
  if (uFeat.z > 0.0){
    // a shore: land behind, sea ahead
    float s2 = p.y + 0.06 + (fbm2(p * 0.08) - fbm2(vec2(0.0))) * 10.0 + (fbm2(p * 0.9) - fbm2(vec2(0.0))) * 1.2 * smoothstep(0.0, 0.6, length(p));
    float hs = mix(-0.03 - 0.04 * (1.0 - smoothstep(-4.0, 0.0, s2)), h + 0.004 + smoothstep(0.0, 6.0, s2) * uAmp * 0.6, smoothstep(-0.25, 0.25, s2));
    // the shore is local: far away it is land, and the real map decides
    h = mix(h + 0.004 + uAmp * 0.3, hs, (1.0 - smoothstep(40.0, 80.0, length(p))));
  }
  if (uFeat3.x > 0.0){
    // a nitrogen glacier broken into slowly turning cells
    vec2 v = voronoi2(p * 0.18);
    vec2 v2 = voronoi2(p * 2.2);
    h = mix(h, -0.02 - (1.0 - smoothstep(0.0, 0.1, v.y - v.x)) * 0.08 - (1.0 - smoothstep(0.0, 0.12, v2.x)) * 0.006, uFeat3.x * (1.0 - smoothstep(10.0, 30.0, length(p))));
  }
  return h;
}
float detailH(vec2 p){
  float h = 0.0;
  if (uFeat.x > 0.0) h += craterField(p * 3.0) * 0.012 * uFeat.x + craterField(p * 18.0) * 0.002 * uFeat.x;
  h += (vnoise2(p * 40.0) - 0.5) * 0.0012 + (vnoise2(p * 160.0) - 0.5) * 0.0003;
  return h;
}
float curv(vec2 p){ return dot(p, p) / (2.0 * uR); }
float groundH(vec2 p){ return max(baseH(p), uSea > 0.5 ? 0.0 : -1e9) - curv(p); }
float groundHi(vec2 p){ return max(baseH(p) + detailH(p), uSea > 0.5 ? 0.0 : -1e9) - curv(p); }

vec3 groundNormal(vec2 p, float e){
  float h0 = groundHi(p);
  return normalize(vec3(h0 - groundHi(p + vec2(e, 0.0)), e, h0 - groundHi(p + vec2(0.0, e))));
}

vec2 mapUV(vec2 p){
  // lat/lon on the real map, around the landing site
  vec3 n = normalize(vec3(p.x / uR, 1.0, p.y / uR));
  float lat0 = uLand.x, lon0 = uLand.y;
  vec3 U = vec3(cos(lat0) * cos(lon0), sin(lat0), cos(lat0) * sin(lon0));
  vec3 E = normalize(vec3(-sin(lon0), 0.0, cos(lon0)));
  vec3 N = cross(U, E);
  vec3 g = E * n.x + U * n.y - N * n.z;
  float lat = asin(clamp(g.y, -1.0, 1.0)), lon = atan(g.z, g.x);
  return vec2(0.5 + lon / (2.0 * PI), 0.5 + lat / PI);
}
vec3 mapCol(vec2 p){ return texture2D(uTex, mapUV(p), uTexBias).rgb; }

vec3 albedo(vec2 p, float h, vec3 n, float t){
  vec2 q = p + uOffset;
  float v = fbm2(q / (uScale * 0.4));
  float fine = vnoise2(q * 30.0);
  vec3 c = mix(uGroundA, uGroundB, smoothstep(0.35, 0.7, v));
  c = mix(c, uGroundC, smoothstep(0.6, 0.9, fbm2(q * 0.7 + 4.0)) * 0.2);
  c *= 0.82 + 0.36 * fine;
  // grit underfoot
  c *= 0.8 + 0.4 * vnoise2(q * 2500.0) * (1.0 - smoothstep(0.01, 0.25, t)) + 0.2 * (1.0 - (1.0 - smoothstep(0.01, 0.25, t)));
  // pebbles and rocks close by
  float rk = smoothstep(0.72, 0.9, vnoise2(q * 900.0)) * (1.0 - smoothstep(0.05, 0.6, t));
  c *= 1.0 - rk * 0.45;
  if (uFeat.y > 0.0) c = mix(c * 0.85, c * 1.25 + 0.02, smoothstep(0.035, 0.065, h));
  if (uFeat.w > 0.0){
    // cracks and lineae in ice
    float l1 = abs(sin(dot(q, vec2(0.8, 0.6)) * 0.9 + fbm2(q * 0.2) * 6.0));
    float l2 = abs(sin(dot(q, vec2(-0.5, 0.86)) * 0.5 + fbm2(q * 0.15 + 9.0) * 5.0));
    float lin = (1.0 - smoothstep(0.02, 0.16, l1)) + (1.0 - smoothstep(0.0, 0.1, l2)) * 0.7;
    c = mix(c, uGroundC, clamp(lin, 0.0, 1.0) * uFeat.w);
  }
  if (uFeat.z > 0.0){
    float shore = (1.0 - smoothstep(0.0, 0.012, h));
    c = mix(c, uGroundC, shore * 0.8);
  }
  if (uFeat3.x > 0.0){
    vec2 vv = voronoi2(q * 0.18);
    float trough = (1.0 - smoothstep(0.0, 0.1, vv.y - vv.x));
    float glacier = uFeat3.x * (1.0 - smoothstep(10.0, 30.0, length(q)));
    vec2 v2 = voronoi2(q * 2.2);
    float pits = (1.0 - smoothstep(0.0, 0.12, v2.x)) * 0.5 + (1.0 - smoothstep(0.0, 0.05, v2.y - v2.x)) * 0.35;
    c = mix(c, mix(vec3(0.95, 0.88, 0.8), vec3(0.5, 0.38, 0.32), clamp(trough + pits * 0.6, 0.0, 1.0)), glacier);
  }
  // far away, the real map takes over
  if (uTexOn > 0.5){
    float w = smoothstep(uScale * 0.3, uScale * 6.0, t);
    vec3 m = mapCol(p);
    c = mix(c, m * (0.75 + 0.5 * v), w);
  }
  return c;
}

// march the heightfield; returns t or -1
float marchGround(vec3 ro, vec3 rd, float tmax){
  float t = 0.0008;
  float lh = 0.0, ly = 0.0;
  for (int i = 0; i < 170; i++){
    vec3 p = ro + rd * t;
    float h = groundH(p.xz);
    float d = p.y - h;
    if (d < 0.0){
      // refine between the last two samples
      float tt = t - (t - lh) * (d / (d - ly));
      return tt;
    }
    lh = t; ly = d;
    t += max(d * 0.45, 0.0006) + t * 0.022;
    if (t > tmax || p.y > uAmp * 2.0 + 3.0 && rd.y > 0.0) break;
  }
  return -1.0;
}

vec3 shadeGround(vec3 ro, vec3 rd, float t, out float hgt){
  vec3 p = ro + rd * t;
  float h0 = baseH(p.xz);
  hgt = h0;
  bool sea = uSea > 0.5 && h0 < 0.0;
  if (uMapSea > 0.5 && uTexOn > 0.5 && length(p.xz) > 60.0){
    vec3 m = mapCol(p.xz);
    sea = m.b > m.r * 1.5 && m.b > m.g * 1.15;
  }
  vec3 n = groundNormal(p.xz, max(0.0004, t * 0.0025));
  float sunK = smoothstep(-0.12, 0.05, uSun.y);
  vec3 skyAmb = mix(uSkyHor, uSkyZen, 0.5) * min(uAtmo, 1.0);
  vec3 col;
  if (sea){
    vec2 w = p.xz * 30.0 + vec2(uTime * 0.4, uTime * 0.25);
    vec3 nn = normalize(vec3((vnoise2(w) - 0.5) * 0.14 + (vnoise2(w * 3.1) - 0.5) * 0.05, 1.0, (vnoise2(w + 9.0) - 0.5) * 0.14));
    vec3 rf = reflect(rd, nn);
    float fr = 0.02 + 0.98 * pow(1.0 - clamp(dot(-rd, nn), 0.0, 1.0), 5.0);
    vec3 refl = sky(rf, 0.0);
    float sp = pow(clamp(dot(rf, uSun), 0.0, 1.0), 700.0) * 40.0 + pow(clamp(dot(rf, uSun), 0.0, 1.0), 60.0) * 0.6;
    col = uSeaCol * (0.05 + 0.3 * sunK) + refl * fr + uSunCol * sp * sunK * (1.0 - uFeat2.y * 0.97) * (1.0 - uVeil * smoothstep(5.0, 60.0, uAlt));
  } else {
    vec3 a = albedo(p.xz, h0, n, t);
    float dif = clamp(dot(n, uSun), 0.0, 1.0);
    // a cheap shadow from the terrain toward the sun
    float sh = 1.0;
    if (uSun.y > 0.0 && uSun.y < 0.5){
      float hp = groundH(p.xz);
      float s1 = groundH(p.xz + uSun.xz * 0.06) - (hp + uSun.y * 0.06);
      float s2 = groundH(p.xz + uSun.xz * 0.3) - (hp + uSun.y * 0.3);
      sh = 1.0 - 0.85 * smoothstep(-0.005, 0.04, max(s1, s2 * 0.5));
    }
    col = a * (uSunCol * dif * sh * 1.25 * sunK + skyAmb * (0.25 + 0.25 * n.y) + 0.004);
  }
  return col;
}
`;

// ---------------------------------------------------------------- C: through a sky to the ground
const C = HEAD + GROUND + /* glsl */`
vec4 clouds(vec3 ro, vec3 rd, float tEnd){
  if (uCloudCover <= 0.0) return vec4(0.0);
  float b = uCloudBase, tp = uCloudTop;
  float t0, t1;
  if (abs(rd.y) < 1e-4){ if (ro.y < b || ro.y > tp) return vec4(0.0); t0 = 0.0; t1 = 400.0; }
  else {
    float ta = (b - ro.y) / rd.y, tb = (tp - ro.y) / rd.y;
    t0 = max(0.0, min(ta, tb)); t1 = max(ta, tb);
  }
  t1 = min(t1, min(tEnd, t0 + 260.0));
  if (t1 <= t0) return vec4(0.0);
  vec3 acc = vec3(0.0); float T = 1.0;
  const int N = 18;
  float dt = (t1 - t0) / float(N);
  float jit = hash12(gl_FragCoord.xy + fract(uTime) * 13.0);
  float sunK = smoothstep(-0.15, 0.05, uSun.y);
  for (int i = 0; i < N; i++){
    float t = t0 + dt * (float(i) + jit);
    vec3 p = ro + rd * t;
    float hf = clamp((p.y - b) / (tp - b), 0.0, 1.0);
    vec3 q = p / uCloudScale + vec3(uTime * 0.01, 0.0, 0.0);
    float cov = fbm2(p.xz / (uCloudScale * 14.0) + vec2(uTime * 0.0004, 0.0));
    float near = (1.0 - smoothstep(uCloudScale * 6.0, uCloudScale * 60.0, t));
    float det = fbm3(q) - 0.5;
    float den = (cov - (1.0 - uCloudCover) * 0.75 - 0.12) * 2.4 + det * (0.4 + 0.9 * near) - (1.0 - hf) * 0.0;
    den -= abs(hf - 0.45) * 0.9;
    den = clamp(den * 2.2, 0.0, 1.0);
    if (den > 0.002){
      float k = den * dt * uFeat3.y;
      float a = 1.0 - exp(-k);
      vec3 lit = uCloudCol * (uSunCol * (0.35 + 0.75 * hf) * sunK + mix(uSkyHor, uSkyZen, 0.5) * 0.5 + 0.02);
      acc += T * a * lit;
      T *= 1.0 - a;
      if (T < 0.02) break;
    }
  }
  return vec4(acc, 1.0 - T);
}

float rainAt(vec2 uv, float speed, float scale, float seed){
  vec2 q = vec2(uv.x * scale, uv.y * scale * 0.08 + uTime * speed);
  vec2 c = floor(q); vec2 f = fract(q);
  float h = hash12(c + seed);
  float x = abs(f.x - (0.2 + 0.6 * h));
  return (1.0 - smoothstep(0.0, 0.03, x)) * smoothstep(0.0, 0.3, f.y) * (1.0 - smoothstep(0.6, 1.0, f.y)) * step(0.55, hash12(c + seed + 4.0));
}

void main(){
  vec3 fw; vec3 rd = camRay(fw);
  vec3 ro = vec3(0.0, uAlt + max(baseH(vec2(0.0)), 0.0), 0.0);
  float tFar; float tS = hitSphere(ro, rd, uR, tFar);
  float t = -1.0;
  if (uAlt < 70.0){
    float tmax = sqrt(max(0.0, 2.0 * uR * (uAlt + uAmp + 0.2))) * 1.3 + 2.0;
    t = marchGround(ro, rd, tmax);
    if (t < 0.0 && tS > 0.0 && uAlt > 20.0) t = tS;
  } else t = tS;
  vec3 col;
  float hgt = 0.0;
  float fogAlt = uAlt;
  if (t > 0.0){
    col = shadeGround(ro, rd, t, hgt);
    // aerial perspective: an exponential atmosphere along the path
    float hAvg = max(0.0, (ro.y + hgt) * 0.5);
    float den = uFogDen * exp(-hAvg / uHs);
    float fog = 1.0 - exp(-t * den);
    vec3 fc = mix(uFogCol, sky(normalize(vec3(rd.x, 0.02, rd.z)), 0.0), 0.5) * smoothstep(-0.2, 0.08, uSun.y);
    col = mix(col, fc + uFogCol * 0.01, fog);
    // a thick photochemical veil, seen from high up
    col = mix(col, fc * 1.1 + uFogCol * 0.05, uVeil * smoothstep(15.0, 200.0, uAlt));
  } else {
    col = sky(rd, uAlt);
    float vis = smoothstep(-0.02, 0.02, rd.y) + step(70.0, uAlt);
    vec4 pa = parent(rd);
    vec3 above = col;
    col = mix(col, pa.rgb + col * 0.3, pa.a * (1.0 - clamp(uAtmo * exp(-uAlt / uHs), 0.0, 0.92)));
    col += sunDisc(rd, 1.0) * (1.0 - clamp(uFeat2.y * exp(-uAlt / uHs), 0.0, 0.98)) * smoothstep(-0.02, 0.0, rd.y + 0.02 * step(10.0, uAlt));
    col = mix(above * 0.0 + col, col, vis);
  }
  // the cloud slab is flat, so only fly through it low down; from orbit, the real cloud map
  float vw = (1.0 - smoothstep(18.0, 45.0, uAlt));
  if (vw > 0.0){
    vec4 cl = clouds(ro, rd, t > 0.0 ? t : 1e5);
    col = col * (1.0 - cl.a * vw) + cl.rgb * vw;
  }
  if (vw < 1.0 && uCloudMapOn > 0.5 && t > 0.0){
    vec3 hp = ro + rd * t;
    float cm = texture2D(uCloudTex, mapUV(hp.xz)).r;
    cm = smoothstep(0.08, 0.85, cm);
    float sunK = smoothstep(-0.12, 0.08, uSun.y);
    vec3 lit = uCloudCol * (uSunCol * (0.25 + 0.6 * sunK) + uSkyHor * 0.25);
    float haze = 1.0 - exp(-t * uFogDen * exp(-3.0 / uHs));
    col = mix(col, mix(lit, uFogCol * sunK, haze * 0.5), cm * 0.92 * (1.0 - vw));
  }
  // inside a cloud deck or thick haze, everything greys out close by
  float inCloud = uCloudCover > 0.0 ? smoothstep(uCloudBase, uCloudBase + 0.6, uAlt) * (1.0 - smoothstep(uCloudTop - 0.6, uCloudTop, uAlt)) : 0.0;
  col = mix(col, uCloudCol * (uSunCol * 0.55 + uSkyHor * 0.4) * (0.8 + 0.2 * rd.y), inCloud * 0.85 * uFeat3.z);
  // methane rain, falling slowly
  if (uFeat2.w > 0.0){
    vec2 uv = vec2(atan(rd.x, -rd.z) * 3.0, rd.y);
    float r = rainAt(uv, 0.25, 60.0, 0.0) * 0.6 + rainAt(uv * 1.7, 0.18, 90.0, 5.0) * 0.4 + rainAt(uv * 2.6, 0.12, 140.0, 9.0) * 0.3;
    col += uFogCol * r * uFeat2.w * 0.5;
    col = mix(col, uFogCol * 0.6, uFeat2.w * 0.12);
  }
  col *= uExposure;
  gl_FragColor = vec4(mix(texture2D(tScene, vUv).rgb, col, uCover), 1.0);
}`;

// ---------------------------------------------------------------- D: straight down to the surface (and through the ice)
const D = HEAD + GROUND + /* glsl */`
float gAlt;
vec3 plumes(vec3 ro, vec3 rd, float tEnd){
  vec3 acc = vec3(0.0);
  // Io: a few great umbrella plumes. Triton: thin dark geysers with wind-blown tops.
  for (int i = 0; i < 4; i++){
    float fi = float(i);
    vec2 c = (vec2(hash11(fi * 3.7), hash11(fi * 9.1)) - 0.5) * vec2(uFeat2.y > 0.0 ? 900.0 : 70.0, uFeat2.y > 0.0 ? 900.0 : 30.0) + vec2(0.0, uFeat2.y > 0.0 ? -400.0 : -38.0);
    float H = uFeat2.y > 0.0 ? 300.0 * (0.6 + 0.4 * hash11(fi)) : 8.0;
    float base = -curv(c);
    // sample a few points along the ray near this column
    vec3 oc = ro - vec3(c.x, 0.0, c.y);
    vec2 d2 = rd.xz; float tc = -dot(oc.xz, d2) / max(dot(d2, d2), 1e-6);
    if (tc < 0.0 || tc > tEnd) continue;
    vec3 p = ro + rd * tc;
    float y = p.y - base;
    if (y < 0.0 || y > H * 1.3) continue;
    float r = length(p.xz - c);
    float hf = y / H;
    float den;
    if (uFeat2.y > 0.0){
      float width = H * (0.06 + 0.5 * smoothstep(0.4, 1.0, hf));
      den = exp(-r * r / (width * width)) * (1.0 - smoothstep(0.85, 1.15, hf)) * (0.6 + 0.6 * fbm(vec3(p.xz * 0.01, y * 0.01 - uTime * 0.02)));
      acc += vec3(0.85, 0.8, 0.62) * den * den * 0.22 * uFeat2.y;
    } else {
      // a dark column, then a long trail carried off by the wind at the top
      float top = smoothstep(0.75, 1.0, hf);
      vec2 drift = vec2(1.0, 0.25) * max(0.0, y - H * 0.7) * 2.5;
      float rr = length(p.xz - c - drift * top);
      float width = 0.45 + 0.6 * hf + 2.2 * top;
      den = exp(-rr * rr / (width * width)) * (1.0 - smoothstep(0.9, 1.05, hf)) * (0.35 + 0.8 * fbm(vec3(p.xz * 1.5, y * 0.4 - uTime * 0.15)));
      acc += vec3(0.2, 0.18, 0.18) * den * 0.3 * uFeat2.z;
    }
  }
  return acc;
}

vec3 surface(vec3 rd){
  vec3 ro = vec3(0.0, gAlt + baseH(vec2(0.0)), 0.0);
  float tFar; float tS = hitSphere(ro, rd, uR, tFar);
  float t;
  if (gAlt < 40.0){
    float tmax = sqrt(max(0.0, 2.0 * uR * (gAlt + uAmp + 0.3))) * 1.4 + 2.0;
    t = marchGround(ro, rd, tmax);
    if (t < 0.0 && tS > 0.0 && gAlt > 10.0) t = tS;
  } else t = tS;
  vec3 col;
  if (t > 0.0){
    float hgt;
    col = shadeGround(ro, rd, t, hgt);
    // light from the parent planet on the night side
    if (uParentOn > 0.5) col += albedo((ro + rd * t).xz, 0.0, vec3(0.0, 1.0, 0.0), t) * vec3(0.55, 0.7, 1.0) * 0.07 * (1.0 - smoothstep(-0.1, 0.1, uSun.y));
    // lava: cracks that glow from inside
    if (uFeat2.x > 0.0){
      vec3 p = ro + rd * t; vec2 q = p.xz + uOffset;
      vec2 v = voronoi2(q * 22.0);
      float crack = (1.0 - smoothstep(0.0, 0.06, v.y - v.x));
      float lake = (1.0 - smoothstep(0.26, 0.34, length(p.xz - vec2(0.05, -0.42))));
      float heat = (crack * (0.5 + 0.5 * vnoise2(q * 40.0 + uTime * 0.3)) + (1.0 - smoothstep(0.0, 0.5, v.x)) * 0.06) * lake;
      heat += smoothstep(0.32, 0.34, length(p.xz - vec2(0.05, -0.42))) * (1.0 - smoothstep(0.34, 0.35, length(p.xz - vec2(0.05, -0.42)))) * 0.5;
      col = mix(col, col * 0.25, lake);
      col += vec3(1.0, 0.32, 0.05) * heat * 6.0 * uFeat2.x;
    }
    // haze layers for Pluto, seen against the ground
    float fog = 1.0 - exp(-t * uFogDen * exp(-gAlt / uHs));
    col = mix(col, uFogCol * smoothstep(-0.15, 0.1, uSun.y), fog);
  } else {
    col = stars(rd) * (1.0 - 0.85 * smoothstep(-0.05, 0.25, uSun.y) * step(0.001, uAtmo));
    col += sunDisc(rd, 1.0);
    vec4 pa = parent(rd);
    col = mix(col, pa.rgb, pa.a);
    // thin blue haze in layers above the limb
    if (uFeat3.z > 0.0){
      float ma = minAlt(ro, rd, uR);
      float layers = 0.0;
      for (int i = 0; i < 6; i++){ float h = 8.0 + float(i) * 22.0; layers += exp(-pow((ma - h) / 3.0, 2.0)) * (1.0 - float(i) * 0.12); }
      float fwd = 0.4 + 0.8 * pow(clamp(dot(rd, uSun), 0.0, 1.0), 3.0);
      float hi = smoothstep(2.0, 40.0, gAlt);
      float hz = (layers * 0.25 + exp(-max(ma, 0.0) / 30.0) * 0.4) * hi + (1.0 - hi) * (0.35 * exp(-max(rd.y, 0.0) * 16.0) + 0.06 * exp(-max(rd.y, 0.0) * 3.0));
      col += uFogCol * hz * fwd * uFeat3.z * smoothstep(-0.2, 0.1, uSun.y);
    }
    // aurora: faint curtains over the horizon
    if (uFeat3.y > 0.0){
      float ma = minAlt(ro, rd, uR);
      float az = atan(rd.x, -rd.z);
      float curtain = exp(-max(ma - 60.0, 0.0) / 40.0) * smoothstep(20.0, 60.0, ma) * (0.5 + 0.5 * sin(az * 12.0 + fbm(vec3(az * 3.0, uTime * 0.1, 0.0)) * 6.0));
      col += vec3(0.25, 0.9, 0.55) * curtain * uFeat3.y * (0.6 + 0.4 * sin(uTime * 1.3 + az * 4.0));
    }
  }
  if (uFeat2.y > 0.0 || uFeat2.z > 0.0) col += plumes(ro, rd, t > 0.0 ? t : 4000.0);
  // ice crystals glinting as you fall through a plume (Enceladus)
  if (uHeat > 0.0 && gAlt > 1.0){
    float g = 0.0;
    for (int i = 0; i < 3; i++){
      vec2 sp = vUv * vec2(uAspect, 1.0) * (26.0 + float(i) * 18.0) + vec2(float(i) * 7.3, uTime * (0.25 + float(i) * 0.1) + gAlt * (0.08 + float(i) * 0.05));
      vec2 id = floor(sp); vec2 f = fract(sp); vec2 h = hash22(id + float(i) * 11.0);
      g += (1.0 - smoothstep(0.0, 0.06, length(f - h))) * step(0.7, hash12(id + 3.0)) * (0.6 + 0.4 * sin(uTime * 3.0 + h.x * 30.0));
    }
    col += vec3(0.8, 0.9, 1.0) * g * 0.9 * uHeat;
  }
  return col;
}

// inside the ice: blue light from above, then nothing
vec3 ice(vec3 rd, float depth){
  float up = rd.y * 0.5 + 0.5;
  float light = exp(-depth / (uIce * 0.18));
  vec3 c = mix(vec3(0.0, 0.03, 0.08), vec3(0.25, 0.75, 1.0), pow(up, 1.6)) * light * 1.4;
  // the walls of the crack you are falling down
  float w = 0.05;
  if (abs(rd.x) > 1e-3){
    float tw = (sign(rd.x) * w) / rd.x;
    vec3 p = vec3(0.0, -depth, 0.0) + rd * tw;
    float tex = fbm(vec3(p.y * 6.0, p.z * 6.0, 0.0)) * 0.6 + fbm(vec3(p.y * 40.0, p.z * 40.0, 3.0)) * 0.4;
    float l = exp((p.y) / (uIce * 0.18)) * 1.4;
    vec3 wc = mix(vec3(0.02, 0.15, 0.3), vec3(0.4, 0.85, 1.0), tex) * l * (0.4 + 0.6 * smoothstep(-1.0, 1.0, rd.y));
    float fade = exp(-tw * 2.0);
    c = mix(c, wc, fade);
  }
  // bubbles and frozen salt, drifting past
  for (int i = 0; i < 3; i++){
    float s = 20.0 + float(i) * 25.0;
    vec3 q = rd * s + vec3(0.0, depth * (1.5 + float(i)) * 3.0, 0.0);
    vec3 id = floor(q); vec3 f = fract(q); vec3 h = hash33(id + float(i) * 7.0);
    float b = (1.0 - smoothstep(0.0, 0.07, length(f - h))) * step(0.75, h.z);
    c += vec3(0.5, 0.85, 1.0) * b * 0.6 * light;
  }
  return c;
}

// the black ocean: drifting particles, then the sea floor and its vent
vec3 ocean(vec3 rd, float depth){
  vec3 c = vec3(0.0, 0.004, 0.01);
  float toFloor = uFloor - depth; // km above the sea floor
  for (int i = 0; i < 3; i++){
    float s = 6.0 + float(i) * 9.0;
    vec3 q = rd * s + vec3(uTime * 0.03, depth * 18.0 * (1.0 + float(i) * 0.5) + uTime * 0.05, 0.0);
    vec3 id = floor(q); vec3 f = fract(q); vec3 h = hash33(id + float(i) * 3.0);
    float b = (1.0 - smoothstep(0.0, 0.05, length(f - h))) * step(0.7, h.y);
    c += vec3(0.35, 0.55, 0.7) * b * 0.22;
  }
  // the floor, lit only by the vent
  float near = (1.0 - smoothstep(0.05, 4.0, toFloor));
  if (near > 0.0){
    vec3 ro = vec3(0.0, toFloor, 0.0);
    vec3 vent = vec3(0.0, 0.0, -0.32);
    float t = rd.y < 0.0 ? -ro.y / rd.y : -1.0;
    // a heightfield in metres: rough rock
    if (t > 0.0){
      vec3 p = ro + rd * t;
      float tt = t;
      for (int i = 0; i < 40; i++){
        p = ro + rd * tt;
        float h = (fbm2(p.xz * 30.0) - 0.5) * 0.02 + 0.03 * exp(-dot(p.xz - vent.xz, p.xz - vent.xz) * 400.0);
        float d = p.y - h;
        if (d < 0.0005) break;
        tt += d * 0.6;
      }
      vec2 e = vec2(0.001, 0.0);
      float h0 = (fbm2(p.xz * 30.0) - 0.5) * 0.02;
      vec3 n = normalize(vec3(h0 - (fbm2((p.xz + e.xy) * 30.0) - 0.5) * 0.02, 0.001, h0 - (fbm2((p.xz + e.yx) * 30.0) - 0.5) * 0.02));
      vec3 L = vent + vec3(0.0, 0.03, 0.0) - p;
      float dl = length(L);
      float lit = clamp(dot(n, L / max(dl, 1e-6)), 0.0, 1.0) / (1.0 + dl * dl * 160.0);
      vec3 rock = mix(vec3(0.06, 0.05, 0.045), vec3(0.16, 0.12, 0.09), fbm2(p.xz * 80.0));
      vec3 fc = rock * (vec3(1.0, 0.45, 0.15) * lit * 5.0 + 0.004);
      c = mix(c, fc, near * exp(-tt * 3.0));
    }
    // the glow and the shimmering plume above the vent
    vec3 oc = ro - vent;
    float tc = max(0.0, -dot(oc, rd));
    vec3 cp = ro + rd * tc - vent;
    float rr = length(cp.xz);
    float hy = cp.y;
    float plume = exp(-rr * rr / (0.0004 + hy * hy * 0.04)) * smoothstep(-0.005, 0.01, hy) * exp(-hy * 6.0);
    plume *= 0.6 + 0.6 * fbm(vec3(cp.x * 80.0, hy * 40.0 - uTime * 0.6, cp.z * 80.0));
    float glow = exp(-length(cp) * 30.0);
    c += (vec3(1.0, 0.42, 0.12) * (glow * 2.2 + plume * 0.5) + vec3(0.2, 0.5, 0.6) * plume * 0.1) * near;
  }
  return c;
}

void main(){
  vec3 fw; vec3 rd = camRay(fw);
  vec3 col;
  gAlt = max(uAlt, 0.0017);
  if (uIce <= 0.0 || uAlt >= 0.0017) col = surface(rd);
  else {
    float depth = max(0.0, -uAlt);
    vec3 a = ice(rd, depth);
    vec3 b = ocean(rd, depth);
    col = mix(a, b, smoothstep(uIce - 1.0, uIce + 0.5, depth));
    // the last of the daylight, closing over you
    col = mix(surface(rd), col, smoothstep(0.0, 0.35, depth));
  }
  col *= uExposure;
  gl_FragColor = vec4(mix(texture2D(tScene, vUv).rgb, col, uCover), 1.0);
}`;

// ---------------------------------------------------------------- B: clouds with no ground
const B = HEAD + /* glsl */`
float deckDensity(vec2 p, float k, float scale){
  // zonal bands sheared by the wind
  vec2 q = vec2(p.x / scale + uTime * uWind * 0.0004 * (1.0 + k * 0.3), p.y / (scale * 0.6));
  float band = sin(q.y * 1.3 + fbm2(q * 0.3) * 2.5);
  float n = fbm2(q * vec2(1.0, 2.2) + band * 0.6);
  float cell = fbm2(q * 3.0 + 7.0 + k);
  return clamp(n * 0.9 + cell * 0.35 + band * 0.12 - 0.15, 0.0, 1.0);
}

float lightAt(float alt){ return exp(min(alt, 40.0) / uLightScale); }

vec3 deckCol(int k){ return k == 0 ? uDeck0 : k == 1 ? uDeck1 : k == 2 ? uDeck2 : uDeck3; }
float deckAlt(int k){ return k == 0 ? uDeckAlt.x : k == 1 ? uDeckAlt.y : k == 2 ? uDeckAlt.z : uDeckAlt.w; }
float deckScale(int k){ return k == 0 ? uDeckScale.x : k == 1 ? uDeckScale.y : k == 2 ? uDeckScale.z : uDeckScale.w; }
float deckDen(int k){ return k == 0 ? uDeckDen.x : k == 1 ? uDeckDen.y : k == 2 ? uDeckDen.z : uDeckDen.w; }

vec3 lightning(vec2 p, float alt){
  if (uLightning <= 0.0) return vec3(0.0);
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 2; i++){
    float period = 2.7 + float(i) * 1.3;
    float t = uTime + float(i) * 1.1;
    float idx = floor(t / period);
    float ph = fract(t / period) * period;
    vec2 c = (vec2(hash11(idx * 1.7 + float(i)), hash11(idx * 5.3 + float(i) * 3.0)) - 0.5) * 900.0 + vec2(0.0, -500.0);
    float flick = exp(-ph * 7.0) + exp(-max(ph - 0.12, 0.0) * 9.0) * step(0.12, ph) * 0.7;
    float d = length(p - c);
    acc += vec3(0.75, 0.85, 1.0) * exp(-d * d / (2500.0)) * flick * 14.0;
  }
  return acc * uLightning;
}

void main(){
  vec3 fw; vec3 rd = camRay(fw);
  vec3 ro = vec3(0.0, uAlt, 0.0);
  float L = lightAt(uAlt);
  float sunK = smoothstep(-0.1, 0.1, uSun.y);
  // sky above the top deck
  vec3 col;
  {
    float up = max(rd.y, 0.0);
    vec3 s = mix(uSkyHor, uSkyZen, smoothstep(0.0, 0.3, up)) * sunK;
    s += sunDisc(rd, 1.0) * L * smoothstep(0.0, 1.0, L);
    s += uSunCol * uSkyHor * pow(clamp(dot(rd, uSun), 0.0, 1.0), 6.0) * 0.5 * sunK;
    // Saturn's rings, an arch across the sky
    if (uRing > 0.0 && rd.y > 0.0){
      vec3 c = vec3(0.0, -uR, 0.0);
      vec3 n = normalize(vec3(0.0, 0.6, 0.8));
      float tt = dot(c - ro, n) / nz(dot(rd, n));
      if (tt > 0.0){
        float r = length(ro + rd * tt - c) / uR;
        if (r > 1.239 && r < 2.27){
          vec4 ring = texture2D(uRingTex, vec2((r - 1.239) / (2.27 - 1.239), 0.5));
          s = mix(s, ring.rgb * 1.6 * sunK, ring.a * 0.9 * uRing);
        }
      }
    }
    col = s * (uAlt > uDeckAlt.x ? 1.0 : 0.0);
  }
  // cloud decks, front to back
  vec3 acc = vec3(0.0); float T = 1.0;
  float hazeT = 0.0;
  // order: if looking down, decks below in descending order; if up, decks above in ascending order
  for (int jj = 0; jj < 12; jj++){
    int j = jj / 3; int sl = jj - j * 3;
    int k = rd.y < 0.0 ? j : 3 - j;
    int sli = rd.y < 0.0 ? 2 - sl : sl;
    float thick = deckScale(k) * 0.035;
    float a = deckAlt(k) + float(sli) * thick;
    if (rd.y < 0.0 && a > uAlt) continue;
    if (rd.y >= 0.0 && a < uAlt) continue;
    float t = (a - uAlt) / nz(rd.y);
    if (t <= 0.0 || t > 6000.0) continue;
    vec3 p = ro + rd * t;
    float den = deckDensity(p.xz, float(k), deckScale(k)) * deckDen(k);
    // higher slices only where the cloud towers up
    den = smoothstep(0.25 + float(sli) * 0.17, 0.45 + float(sli) * 0.17, den) * (sli == 0 ? 1.0 : 0.9);
    float alpha = clamp(den, 0.0, 1.0) * (1.0 - smoothstep(1500.0, 6000.0, t));
    // the side you see: tops are lit, undersides dark
    float lt = lightAt(a + (rd.y < 0.0 ? 4.0 : -10.0));
    float topLit = rd.y < 0.0 ? 0.55 + 0.45 * float(sli) / 2.0 : 0.3;
    vec3 c = deckCol(k) * (uSunCol * lt * topLit * sunK + uGlow * uGlowAmt * (rd.y < 0.0 ? 0.6 : 0.2) + 0.002);
    float den2 = deckDensity(p.xz + uSun.xz * deckScale(k) * 0.05, float(k), deckScale(k)) * deckDen(k);
    c *= 0.55 + 0.9 * clamp(0.5 + (den - den2) * 2.5, 0.0, 1.0);
    c += lightning(p.xz, a) * deckCol(k) * step(1.5, float(k));
    // haze between here and the deck
    float hz = 1.0 - exp(-t * 0.0012 * (1.0 + float(k)));
    vec3 hc = mix(deckCol(k), uSkyHor, 0.4) * (uSunCol * L * 0.6 * sunK + uGlow * uGlowAmt * 0.3);
    c = mix(c, hc, hz);
    acc += T * alpha * c;
    T *= 1.0 - alpha;
  }
  // below everything: haze lit from above, then the deep glow
  float swirl = fbm(vec3(rd.xz / max(0.2, abs(rd.y) + 0.2) * 2.0, uTime * 0.03)) ;
  vec3 deep = mix(uDeck3 * uSunCol * L * 0.4, uGlow * uGlowAmt * (0.5 + 0.6 * (1.0 - smoothstep(-1.0, 0.2, rd.y))) * (0.6 + 0.8 * swirl), smoothstep(0.0, 1.0, uGlowAmt));
  vec3 bg = rd.y < 0.0 || uAlt < uDeckAlt.x ? deep : col;
  col = acc + T * bg;
  // close-range fog when deep inside the atmosphere
  float fogK = (1.0 - smoothstep(uDeckAlt.w - 200.0, uDeckAlt.x, uAlt));
  col = mix(col, uGlow * uGlowAmt * 0.7 + uDeck3 * uSunCol * L * 0.2, fogK * 0.6);
  if (uHeat > 0.0){
    float g = 0.0;
    for (int i = 0; i < 3; i++){
      vec2 sp = vUv * vec2(uAspect, 1.0) * (30.0 + float(i) * 22.0) + vec2(float(i) * 5.1, uTime * (0.6 + float(i) * 0.25));
      vec2 id = floor(sp); vec2 f = fract(sp); vec2 h = hash22(id + float(i) * 13.0);
      g += (1.0 - smoothstep(0.0, 0.05, length(f - h))) * step(0.82, hash12(id + 2.0)) * (0.5 + 0.5 * sin(uTime * 5.0 + h.y * 40.0));
    }
    col += vec3(0.85, 0.92, 1.0) * g * uHeat * 1.4;
  }
  col *= uDark * uExposure;
  gl_FragColor = vec4(mix(texture2D(tScene, vUv).rgb, col, uCover), 1.0);
}`;

// ---------------------------------------------------------------- A: into the Sun
const A = HEAD + /* glsl */`
vec3 heatCol(float t){
  // deep red to white-gold to white
  vec3 c = mix(vec3(0.8, 0.22, 0.03), vec3(1.0, 0.62, 0.22), smoothstep(0.0, 0.4, t));
  c = mix(c, vec3(1.0, 0.88, 0.62), smoothstep(0.35, 0.75, t));
  return mix(c, vec3(1.0, 0.97, 0.92), smoothstep(0.7, 1.0, t));
}

vec3 photosphere(vec2 p, float t){
  // granules about 1,500 km wide, with dark lanes between them
  vec2 q = p / 1500.0;
  vec2 v = voronoi2(q + vec2(uTime * 0.01, 0.0) + (vec2(vnoise2(q * 0.7 + uTime * 0.02), vnoise2(q * 0.7 + 5.0)) - 0.5) * 0.6);
  float lane = smoothstep(0.0, 0.32, v.y - v.x) * (1.0 - smoothstep(0.1, 0.9, v.x) * 0.5);
  float boil = 0.7 + 0.45 * vnoise2(q * 2.0 + uTime * 0.05);
  float sg = fbm2(p / 30000.0);
  float spot = smoothstep(0.78, 0.86, fbm2(p / 60000.0 + 3.0));
  float b = mix(0.55, 1.0, lane) * boil * (0.85 + 0.3 * sg) * (1.0 - spot * 0.85);
  return heatCol(0.3 + 0.25 * lane) * b * 1.1;
}

void main(){
  vec3 fw; vec3 rd = camRay(fw);
  vec3 col;
  if (uAlt > 0.0){
    // above the surface: the corona, then the boiling photosphere below
    vec3 ro = vec3(0.0, uAlt, 0.0);
    float tFar; float t = hitSphere(ro, rd, uR, tFar);
    float ma = minAlt(ro, rd, uR);
    // streamers rising off the limb
    float az = atan(rd.x, -rd.z);
    float streak = fbm(vec3(az * 6.0, ma / 40000.0 - uTime * 0.01, 0.0));
    vec3 corona = vec3(1.0, 0.86, 0.66) * exp(-max(ma, 0.0) / 120000.0) * (0.25 + 0.5 * streak) * 0.9;
    corona += vec3(1.0, 0.5, 0.25) * exp(-max(ma, 0.0) / 9000.0) * 1.4;
    col = stars(rd) * 0.3 + corona;
    if (t > 0.0){
      vec3 p = ro + rd * t;
      vec3 n = normalize(p - vec3(0.0, -uR, 0.0));
      float mu = clamp(dot(n, -rd), 0.0, 1.0);
      float limb = 0.35 + 0.65 * pow(mu, 0.45);
      vec3 ph = photosphere(p.xz, t) * limb;
      // prominences and spicules, glowing at grazing angles
      float spic = fbm(vec3(p.xz / 3000.0, uTime * 0.03)) * (1.0 - mu);
      ph += vec3(1.0, 0.35, 0.18) * spic * 0.6;
      col = mix(ph, corona + ph, 0.15);
      // haze of the chromosphere near the camera
      col = mix(col, vec3(1.0, 0.5, 0.25) * 1.2, (1.0 - smoothstep(0.0, 3000.0, uAlt)) * 0.15);
    }
  } else {
    // inside: rising and sinking gas, hotter and brighter with depth
    float depth = -uAlt / uR; // 0 at the surface, 1 at the centre
    vec3 acc = vec3(0.0); float T = 1.0;
    float scale = mix(2000.0, 40000.0, smoothstep(0.0, 0.6, depth));
    for (int i = 0; i < 10; i++){
      float t = scale * (0.15 + float(i) * 0.55);
      vec3 p = rd * t / scale + vec3(0.0, uAlt / scale, 0.0);
      float n = fbm(p * 1.3 + vec3(0.0, -uTime * 0.04, 0.0));
      float n2 = fbm(p * 3.7 + vec3(4.0, uTime * 0.07, 2.0));
      float rising = smoothstep(0.35, 0.75, n);
      float b = mix(0.6, 1.4, rising) * (0.85 + 0.3 * n2);
      vec3 c = heatCol(0.15 + depth * 0.8 + rising * 0.15) * b;
      float a = 0.3;
      acc += T * a * c * (0.12 + 2.0 * rising * rising);
      T *= 1.0 - a;
    }
    col = acc * mix(1.1, 2.2, depth) * (1.0 + uHeat * 3.0) * mix(vec3(1.0, 0.72, 0.42), vec3(1.0), smoothstep(0.3, 0.9, depth));
    // the core: blinding, almost featureless
    col = mix(col, vec3(1.0, 0.97, 0.9) * 9.0, smoothstep(0.8, 1.0, depth));
  }
  col *= uExposure;
  gl_FragColor = vec4(mix(texture2D(tScene, vUv).rgb, col, uCover), 1.0);
}`;

export const FRAGMENTS = { A, B, C, D };
