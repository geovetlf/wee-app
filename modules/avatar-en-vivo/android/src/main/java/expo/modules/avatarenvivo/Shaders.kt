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

  /*
   * Fondo con la persona real borrada (revisión experta P0-3/P0-4; no está en modules/avatar-en-vivo/shaders: es solo
   * del motor nativo). u_tex = fotograma de cámara del MISMO instante que los puntos (anillo, guardado con la v hacia
   * arriba); u_masc = MascaraDeCabeza (L = tapar, fila 0 arriba); u_placa = placa del fondo premultiplicada con mipmaps
   * (alfa = cuánto se ha visto ese fondo). Lo tapado se rellena con la placa: el nivel fino donde se vio el fondo y,
   * donde nunca se vio, la media de alrededor de niveles más gruesos (push-pull).
   */
  const val FRAG_FONDO = """precision mediump float;
uniform sampler2D u_tex;
uniform sampler2D u_masc;
uniform sampler2D u_placa;
uniform float u_conMasc;
uniform mat3 u_matMasc;   // uv pintada -> uv de la máscara (la cabeza se movió desde la segmentación)
uniform sampler2D u_mascPiel; // piel real del cuerpo (cuello, escote): se recolorea al tono del avatar
uniform vec3 u_pielMedia;  // color medio de la piel real
uniform vec3 u_pielAvatar; // color medio de la piel del avatar
uniform vec2 u_pasoPiel;   // 4 px de pantalla en uv (paso bajo de la luminancia de la piel)
uniform vec4 u_cabeza;     // centro (uv), radio de la cabeza (en v) y proporción lw/lh: relleno sin placa
uniform vec4 u_hud;        // HUD de depuración (solo vista previa): rgb del contorno de la máscara, a = activo
uniform vec4 u_ovaloEm;    // grabando con máscara de > 150 ms: óvalo de ahora (centro uv, radio en v) unido a la máscara
varying vec2 v_uv;
varying float v_alfa;
void main() {
  vec2 f = vec2(v_uv.x, 1.0 - v_uv.y);
  vec3 c = texture2D(u_tex, f).rgb;
  if (u_conMasc > 0.5) {
    vec2 m = (u_matMasc * vec3(v_uv, 1.0)).xy;
    float k = texture2D(u_mascPiel, m).r;
    if (k > 0.004) {
      // la luz real (luminancia relativa a la media) con el tono del avatar: sin huecos, sin piel real identificable
      float lm = max(dot(u_pielMedia, vec3(0.299, 0.587, 0.114)), 0.05);
      // Paso bajo (revisión 25ccf21a-2; gemela en Composicion.luzDePiel): un tatuaje o una marca no deben seguir
      // viéndose con su forma. Caja de 4×4 muestras a ±1 y ±3 pasos de 4 px (≈ 32 px) y solo un 10 % de detalle.
      // (No mipmaps del anillo: es NPOT y GLES 2 no los garantiza.)
      vec3 Y = vec3(0.299, 0.587, 0.114);
      float l = dot(c, Y);
      // ponderada por la máscara de piel (revisión b1e69b3e): la camisa negra o el fondo vecinos no oscurecen ni
      // aclaran el borde de la piel (halo)
      float lb = 0.0;
      float wb = 0.0;
      for (int iy = 0; iy < 4; iy++) {
        for (int ix = 0; ix < 4; ix++) {
          vec2 o = vec2(float(ix) * 2.0 - 3.0, float(iy) * 2.0 - 3.0) * u_pasoPiel;
          float wk = texture2D(u_mascPiel, (u_matMasc * vec3(v_uv.x + o.x, v_uv.y - o.y, 1.0)).xy).r;
          lb += wk * dot(texture2D(u_tex, f + o).rgb, Y);
          wb += wk;
        }
      }
      // zona de piel pequeña (dedo, lóbulo; revisión 16e17268): la luz media de la piel real, con poco detalle
      float lr = wb > 1.5 ? mix(lb / wb, l, 0.1) : mix(lm, l, 0.3);
      c = mix(c, u_pielAvatar * clamp(lr / lm, 0.4, 1.6), k);
    }
    // borde suave (la máscara ya llega suavizada de la CPU): sin el umbral duro que la volvía escalonada
    float t = smoothstep(0.15, 0.85, texture2D(u_masc, m).r);
    if (u_ovaloEm.a > 0.5) {
      float dov = length((v_uv - u_ovaloEm.xy) * vec2(u_cabeza.w, 1.0));
      t = max(t, 1.0 - smoothstep(1.5 * u_ovaloEm.z, 1.7 * u_ovaloEm.z, dov));
    }
    if (u_hud.a > 0.5 && abs(texture2D(u_masc, m).r - 0.5) < 0.08) { gl_FragColor = vec4(u_hud.rgb, 1.0); return; }
    if (t > 0.0) {
      // el tercer argumento es un SESGO de nivel (GLES 2), no un nivel: la placa se muestrea casi 1:1.
      vec4 p0 = texture2D(u_placa, f, 0.0);
      vec4 pc = texture2D(u_placa, f, 2.0) * 4.0 + texture2D(u_placa, f, 4.0) * 2.0 + texture2D(u_placa, f, 6.0)
        + texture2D(u_placa, f, 8.0) * 0.5;
      // Sin placa (al empezar, tras mover la cámara): NUNCA un color plano (prueba real b1e69b3e). El fondo real de
      // justo fuera de la cabeza, llevado hacia dentro en la dirección radial y desenfocado.
      vec2 dd = (v_uv - u_cabeza.xy) * vec2(u_cabeza.w, 1.0);
      float dl = max(length(dd), 1e-4);
      vec2 q = u_cabeza.xy + dd / dl * max(dl, 1.9 * u_cabeza.z) /* = Composicion.RELLENO_RADIOS */ / vec2(u_cabeza.w, 1.0);
      vec2 fq = vec2(q.x, 1.0 - q.y);
      vec2 e = u_pasoPiel * 3.0;
      vec3 rad = (texture2D(u_tex, fq).rgb + texture2D(u_tex, fq + vec2(e.x, 0.0)).rgb + texture2D(u_tex, fq - vec2(e.x, 0.0)).rgb
        + texture2D(u_tex, fq + vec2(0.0, e.y)).rgb + texture2D(u_tex, fq - vec2(0.0, e.y)).rgb) * 0.2;
      vec3 gr = pc.a > 0.0005 ? pc.rgb / pc.a : rad;
      vec3 r = p0.a > 0.5 ? p0.rgb / p0.a : mix(rad, gr, clamp(pc.a * 20.0, 0.0, 1.0));
      c = mix(c, r, t);
    }
  }
  gl_FragColor = vec4(c, 1.0);
}
"""

  /* Placa del fondo: suma (mezcla ONE, ONE_MINUS_SRC_ALPHA) la cámara donde MascaraDeCabeza dice «fondo seguro». */
  const val FRAG_PLACA = """precision mediump float;
uniform sampler2D u_tex;
uniform sampler2D u_masc;
uniform float u_alfa;
varying vec2 v_uv;
varying float v_alfa;
void main() {
  vec3 c = texture2D(u_tex, vec2(v_uv.x, 1.0 - v_uv.y)).rgb;
  float w = texture2D(u_masc, v_uv).a * u_alfa;
  gl_FragColor = vec4(c * w, w);
}
"""
}
