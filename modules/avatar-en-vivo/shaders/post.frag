// Filtros del Weël — PASE FINAL: tabla de color (LUT en tira N²×N, FiltrosDeColor.kt), viñeta y grano.
// Copia exacta en Shaders.kt (FRAG_POST).
precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#endif
uniform sampler2D u_tex;
uniform sampler2D u_lut;
uniform float u_lutN;
uniform float u_grano;
uniform float u_vineta;
uniform float u_tiempo;
varying vec2 v_uv;
varying float v_alfa;
vec3 lut(vec3 c) {
  float n = u_lutN;
  float b = c.b * (n - 1.0);
  float b0 = floor(b);
  float b1 = min(b0 + 1.0, n - 1.0);
  vec2 rg = (c.rg * (n - 1.0) + 0.5) / vec2(n * n, n);
  vec3 c0 = texture2D(u_lut, vec2(rg.x + b0 / n, rg.y)).rgb;
  vec3 c1 = texture2D(u_lut, vec2(rg.x + b1 / n, rg.y)).rgb;
  return mix(c0, c1, b - b0);
}
void main() {
  vec3 c = texture2D(u_tex, v_uv).rgb;
  if (u_lutN > 0.5) c = lut(c);
  if (u_vineta > 0.0) {
    vec2 d = v_uv - 0.5;
    c *= 1.0 - u_vineta * smoothstep(0.12, 0.5, dot(d, d));
  }
  if (u_grano > 0.0) {
    float r = fract(sin(dot(gl_FragCoord.xy + vec2(u_tiempo * 61.0, u_tiempo * 37.0), vec2(12.9898, 78.233))) * 43758.5453);
    c += (r - 0.5) * u_grano * 0.14;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
