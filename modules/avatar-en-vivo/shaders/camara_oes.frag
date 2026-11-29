// Avatar en vivo — fondo de cámara en ANDROID (GLSL ES 1.00, textura externa OES de SurfaceTexture).
// Se usa con malla.vert (cuadro de pantalla completa, a_alfa = 1). u_matTex = SurfaceTexture.getTransformMatrix()
// compuesta con la rotación que pide CameraX (ver PLANO.md § 5.3), aplicada a v_uv.
// En iOS el fondo es un CVPixelBuffer BGRA → textura 2D normal y se usa malla.frag con u_ovalo = 0.
#extension GL_OES_EGL_image_external : require
precision mediump float;
uniform samplerExternalOES u_tex;
uniform mat4 u_matTex;
varying vec2 v_uv;
varying float v_alfa;
void main() {
  vec2 uv = (u_matTex * vec4(v_uv, 0.0, 1.0)).xy;
  gl_FragColor = vec4(texture2D(u_tex, uv).rgb, 1.0);
}
