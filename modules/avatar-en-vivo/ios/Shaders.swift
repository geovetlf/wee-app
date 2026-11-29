// NO COMPILADO NI PROBADO (sin Mac, 2026-11-29). Ver COMPROBAR-EN-XCODE.md.
//
// Shaders (GLSL ES 1.00). Texto EXACTO de modules/avatar-en-vivo/shaders/malla.vert y malla.frag (fuente canónica).
// Si cambian allí, se copian aquí tal cual (y en Shaders.kt). El fondo de cámara usa malla.frag (textura 2D BGRA).

import Foundation

enum Shaders {
  static let mallaVert = """
// Avatar en vivo — vértice de la malla (GLSL ES 1.00). Portado de poc/avatar-en-vivo/js/render.js.
// v2: a_prof = profundidad normalizada (−1 cerca .. 1 lejos) para el test de profundidad del giro pseudo-3D.
// Sin profundidad, el atributo va desactivado con valor constante 0.
// Fuente canónica: Android (Shaders.kt) e iOS (Shaders.swift) copian este texto tal cual.
// a_pos en PÍXELES de la salida sin espejo (origen arriba-izquierda); u_espejo = -1 espeja en horizontal.
attribute vec2 a_pos;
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

  static let mallaFrag = """
// Avatar en vivo — fragmento de la malla (GLSL ES 1.00). Portado de poc/avatar-en-vivo/js/render.js.
// Texturas con ALFA PREMULTIPLICADO; mezcla glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA).
// u_ovalo = 1 solo en el modo simple con imagen opaca (AvatarPreparadoSimple.recorteOvalo): recorta un óvalo
// difuminado igual que la PoC (gradiente radial de 0,32 a 0,5 del lado menor, centrado), sin tocar la imagen.
precision mediump float;
uniform sampler2D u_tex;
uniform float u_alfa;
uniform float u_ovalo;
uniform vec2 u_texPx;   // tamaño de la textura en px (para el óvalo)
varying vec2 v_uv;
varying float v_alfa;
void main() {
  float a = v_alfa * u_alfa;
  if (u_ovalo > 0.5) {
    float m = min(u_texPx.x, u_texPx.y);
    float d = length((v_uv - 0.5) * u_texPx) / m;
    a *= 1.0 - smoothstep(0.32, 0.5, d);
  }
  gl_FragColor = texture2D(u_tex, v_uv) * a;
}

"""
}
