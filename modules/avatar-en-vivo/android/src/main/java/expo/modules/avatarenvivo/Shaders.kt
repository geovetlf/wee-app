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
}
