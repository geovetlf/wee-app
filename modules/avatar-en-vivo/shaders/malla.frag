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
