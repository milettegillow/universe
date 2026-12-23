// Shared GLSL snippets
export const NOISE = /* glsl */`
float hash11(float p){ p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float hash13(vec3 p3){ p3 = fract(p3 * 0.1031); p3 += dot(p3, p3.zyx + 31.32); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
vec3 hash33(vec3 p3){ p3 = fract(p3 * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yxz + 33.33); return fract((p3.xxy + p3.yxx) * p3.zyx); }
float vnoise(vec3 x){
  vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash13(i), hash13(i + vec3(1,0,0)), f.x), mix(hash13(i + vec3(0,1,0)), hash13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash13(i + vec3(0,0,1)), hash13(i + vec3(1,0,1)), f.x), mix(hash13(i + vec3(0,1,1)), hash13(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float vnoise2(vec2 x){
  vec2 i = floor(x); vec2 f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1,0)), f.x), mix(hash12(i + vec2(0,1)), hash12(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
float fbm3(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 3; i++){ s += a * vnoise(p); p = p * 2.03 + vec3(1.7, 9.2, 3.1); a *= 0.5; } return s; }
float fbm2(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++){ s += a * vnoise2(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(3.1, 1.7); a *= 0.5; } return s; }
float ridged2(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ float n = 1.0 - abs(vnoise2(p) * 2.0 - 1.0); s += a * n * n; p = mat2(1.6, 1.2, -1.2, 1.6) * p + vec2(5.1, 2.3); a *= 0.5; } return s; }
// cellular noise: x = distance to nearest, y = second nearest
vec2 voronoi2(vec2 x){
  vec2 n = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec2 g = vec2(float(i), float(j)); vec2 o = hash22(n + g); vec2 r = g + o - f; float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; } else if (d < d2){ d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}
vec2 voronoi3(vec3 x){
  vec3 n = floor(x), f = fract(x); float d1 = 8.0, d2 = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++){
    vec3 g = vec3(float(i), float(j), float(k)); vec3 o = hash33(n + g); vec3 r = g + o - f; float d = dot(r, r);
    if (d < d1){ d2 = d1; d1 = d; } else if (d < d2){ d2 = d; }
  }
  return sqrt(vec2(d1, d2));
}
`;

// Procedural star field in a direction: crisp points with colour, cheap enough for full-screen passes
export const STARFIELD = /* glsl */`
vec3 starLayer(vec3 d, float scale, float density, float bright){
  vec3 p = d * scale; vec3 cell = floor(p); vec3 f = fract(p) - 0.5;
  float h = hash13(cell);
  if (h > density) return vec3(0.0);
  vec3 o = (hash33(cell + 7.1) - 0.5) * 0.7;
  float r = length(f - o);
  float h2 = hash13(cell + 3.3);
  float mag = pow(h2, 8.0) * 6.0 + 0.25;
  float core = exp(-r * r * 2200.0 / max(0.4, mag)) * mag;
  vec3 tint = mix(vec3(1.0, 0.78, 0.55), vec3(0.72, 0.82, 1.0), hash13(cell + 11.0));
  return tint * core * bright;
}
vec3 starfield(vec3 d){
  return starLayer(d, 90.0, 0.30, 1.0) + starLayer(d, 190.0, 0.22, 0.55) + starLayer(d, 400.0, 0.16, 0.32);
}
`;

export const TONEMAP = /* glsl */`
vec3 aces(vec3 x){ const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14; return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0); }
`;
