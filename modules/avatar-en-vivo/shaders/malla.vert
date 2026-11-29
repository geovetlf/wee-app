// Avatar en vivo — vértice de la malla (GLSL ES 1.00). Portado de poc/avatar-en-vivo/js/render.js.
// Fuente canónica: Android (Shaders.kt) e iOS (Shaders.swift) copian este texto tal cual.
// a_pos en PÍXELES de la salida sin espejo (origen arriba-izquierda); u_espejo = -1 espeja en horizontal.
attribute vec2 a_pos;
attribute vec2 a_uv;
attribute float a_alfa;
uniform vec2 u_res;
uniform float u_espejo;
varying vec2 v_uv;
varying float v_alfa;
void main() {
  vec2 c = a_pos / u_res * 2.0 - 1.0;
  gl_Position = vec4(c.x * u_espejo, -c.y, 0.0, 1.0);
  v_uv = a_uv;
  v_alfa = a_alfa;
}
