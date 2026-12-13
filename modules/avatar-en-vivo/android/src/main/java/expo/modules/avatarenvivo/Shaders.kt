package expo.modules.avatarenvivo

/*
 * Avatar en vivo — shaders GLSL ES 1.00. Copia EXACTA del código de modules/avatar-en-vivo/shaders/
 * (malla.vert, malla.frag, camara_oes.frag; sin sus comentarios de cabecera). Si cambia un .vert/.frag, se cambia aquí.
 * Raw strings sin sangrado: `#extension` debe ir en su propia línea y antes de cualquier otra cosa.
 */
object Shaders {
  const val VERT = """attribute vec2 a_pos;
attribute vec2 a_uv;
attribute float a_alfa;
attribute float a_prof;
uniform vec2 u_res;
uniform float u_espejo;
varying vec2 v_uv;
varying float v_alfa;
void main() {
  vec2 c = a_pos / u_res * 2.0 - 1.0;
  gl_Position = vec4(c.x * u_espejo, -c.y, a_prof, 1.0);
  v_uv = a_uv;
  v_alfa = a_alfa;
}
"""

  const val FRAG_MALLA = """precision mediump float;
uniform sampler2D u_tex;
uniform float u_alfa;
uniform float u_ovalo;
uniform vec2 u_texPx;
uniform vec3 u_tinte;   // color/luz de la escena (Composicion.tinte); (1,1,1) = sin cambio
varying vec2 v_uv;
varying float v_alfa;
void main() {
  float a = v_alfa * u_alfa;
  if (u_ovalo > 0.5) {
    float m = min(u_texPx.x, u_texPx.y);
    float d = length((v_uv - 0.5) * u_texPx) / m;
    a *= 1.0 - smoothstep(0.32, 0.5, d);
  }
  vec4 c = texture2D(u_tex, v_uv);
  c.rgb *= u_tinte;
  gl_FragColor = c * a;
}
"""

  const val FRAG_OES = """#extension GL_OES_EGL_image_external : require
precision mediump float;
uniform samplerExternalOES u_tex;
uniform mat4 u_matTex;
varying vec2 v_uv;
varying float v_alfa;
void main() {
  vec2 uv = (u_matTex * vec4(v_uv, 0.0, 1.0)).xy;
  gl_FragColor = vec4(texture2D(u_tex, uv).rgb, 1.0);
}
"""

  const val FRAG_OES_PIEL = """#extension GL_OES_EGL_image_external : require
precision mediump float;
uniform samplerExternalOES u_tex;
uniform sampler2D u_mascara;
uniform mat4 u_matTex;
uniform float u_retoque;
uniform vec2 u_paso;
uniform float u_rango;
varying vec2 v_uv;
varying float v_alfa;
vec3 cam(vec2 p) {
  return texture2D(u_tex, (u_matTex * vec4(p, 0.0, 1.0)).xy).rgb;
}
void acumular(vec3 c, vec2 o, inout vec3 suma, inout float peso) {
  vec3 s = cam(v_uv + o * u_paso);
  vec3 d = s - c;
  float w = exp(-dot(d, d) * u_rango);
  suma += s * w;
  peso += w;
}
void main() {
  vec3 c = cam(v_uv);
  float m = texture2D(u_mascara, vec2(v_uv.x, 1.0 - v_uv.y)).r;
  float k = u_retoque * m;
  if (k > 0.004) {
    vec3 suma = c;
    float peso = 1.0;
    acumular(c, vec2(1.0, 0.0), suma, peso);
    acumular(c, vec2(-1.0, 0.0), suma, peso);
    acumular(c, vec2(0.0, 1.0), suma, peso);
    acumular(c, vec2(0.0, -1.0), suma, peso);
    acumular(c, vec2(1.414, 1.414), suma, peso);
    acumular(c, vec2(-1.414, 1.414), suma, peso);
    acumular(c, vec2(1.414, -1.414), suma, peso);
    acumular(c, vec2(-1.414, -1.414), suma, peso);
    acumular(c, vec2(2.0, 1.0), suma, peso);
    acumular(c, vec2(-2.0, -1.0), suma, peso);
    acumular(c, vec2(-1.0, 2.0), suma, peso);
    acumular(c, vec2(1.0, -2.0), suma, peso);
    vec3 liso = suma / peso;
    float cr = 0.5 + 0.5 * c.r - 0.4187 * c.g - 0.0813 * c.b;
    float cb = 0.5 - 0.1687 * c.r - 0.3313 * c.g + 0.5 * c.b;
    float piel = smoothstep(0.505, 0.54, cr) * (1.0 - smoothstep(0.52, 0.58, cb));
    c = mix(c, liso, k * mix(0.55, 1.0, piel));
  }
  gl_FragColor = vec4(c, 1.0);
}
"""

  const val FRAG_POST = """precision mediump float;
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
"""
}
