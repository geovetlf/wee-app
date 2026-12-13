// Avatar en vivo / filtros del Weël — cámara con RETOQUE DE PIEL: filtro bilateral de 12 muestras sobre la textura OES,
// solo dentro de la máscara de la cara (MediaPipe: óvalo sin ojos, cejas ni boca) y más donde el color parece piel.
// Copia exacta en Shaders.kt (FRAG_OES_PIEL).
#extension GL_OES_EGL_image_external : require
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
