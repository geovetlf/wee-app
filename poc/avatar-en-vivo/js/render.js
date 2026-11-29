// Pintor WebGL: fondo de cámara + mallas texturizadas con alfa por vértice.
// Un solo programa sirve para todo (cámara, avatar, boca, párpados).
// v2: a_prof = profundidad normalizada (−1 cerca .. 1 lejos) para el test de profundidad del giro pseudo-3D;
// los triángulos vienen orientados (malla.js orientarTriangulos) y los que se dan la vuelta se descartan.

const VS = `
attribute vec2 a_pos; attribute vec2 a_uv; attribute float a_alfa; attribute float a_prof;
uniform vec2 u_res; uniform float u_espejo;
varying vec2 v_uv; varying float v_alfa;
void main() {
  vec2 c = a_pos / u_res * 2.0 - 1.0;
  gl_Position = vec4(c.x * u_espejo, -c.y, a_prof, 1.0);
  v_uv = a_uv; v_alfa = a_alfa;
}`;
const FS = `
precision mediump float;
uniform sampler2D u_tex; uniform float u_alfa;
varying vec2 v_uv; varying float v_alfa;
void main() { gl_FragColor = texture2D(u_tex, v_uv) * (v_alfa * u_alfa); }`;

export class Pintor {
  constructor(lienzo) {
    const gl = lienzo.getContext('webgl', { alpha: false, antialias: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error('Este navegador no tiene WebGL.');
    this.gl = gl;
    this.lienzo = lienzo;
    const prog = gl.createProgram();
    for (const [tipo, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
      const s = gl.createShader(tipo);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(prog, s);
    }
    gl.linkProgram(prog);
    gl.useProgram(prog);
    this.loc = {
      pos: gl.getAttribLocation(prog, 'a_pos'), uv: gl.getAttribLocation(prog, 'a_uv'), alfa: gl.getAttribLocation(prog, 'a_alfa'), prof: gl.getAttribLocation(prog, 'a_prof'),
      res: gl.getUniformLocation(prog, 'u_res'), espejo: gl.getUniformLocation(prog, 'u_espejo'),
      tex: gl.getUniformLocation(prog, 'u_tex'), ualfa: gl.getUniformLocation(prog, 'u_alfa'),
    };
    this.bPos = gl.createBuffer(); this.bUv = gl.createBuffer(); this.bAlfa = gl.createBuffer(); this.bIdx = gl.createBuffer(); this.bProf = gl.createBuffer();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.uniform1i(this.loc.tex, 0);
    this.espejo = 1;
    this.unos = new Float32Array(4096).fill(1);
    this.quadUv = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    this.quadIdx = new Uint16Array([0, 1, 2, 2, 1, 3]);
  }

  textura(fuente) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    if (fuente) this.subir(t, fuente);
    return t;
  }

  subir(t, fuente) {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, fuente);
  }

  borrarTextura(t) { if (t) this.gl.deleteTexture(t); }

  empezar(W, H, espejo) {
    const gl = this.gl;
    if (this.lienzo.width !== W || this.lienzo.height !== H) { this.lienzo.width = W; this.lienzo.height = H; }
    gl.viewport(0, 0, W, H);
    gl.uniform2f(this.loc.res, W, H);
    gl.uniform1f(this.loc.espejo, espejo ? -1 : 1);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    this.W = W; this.H = H; this.espejo = espejo;
    this.tresD(false);
  }

  /**
   * Activa o no el modo 3D (test de profundidad + descarte de triángulos dados la vuelta).
   * Los triángulos tienen producto cruzado ≥ 0 en imagen (y hacia abajo); tras invertir y en el vértice son CW,
   * y el espejo los vuelve CCW.
   */
  tresD(on, descartar = true) {
    const gl = this.gl;
    if (on) {
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      if (descartar) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(this.espejo ? gl.CCW : gl.CW); } else gl.disable(gl.CULL_FACE);
    } else {
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
    }
  }

  /** Pinta una malla: pos en px, uv 0..1, alfa por vértice (o null = 1), prof por vértice (o null = 0). */
  malla(tex, pos, uv, alfa, idx, alfaGlobal = 1, prof = null) {
    const gl = this.gl, L = this.loc;
    const n = pos.length / 2;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bPos);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(L.pos);
    gl.vertexAttribPointer(L.pos, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bUv);
    gl.bufferData(gl.ARRAY_BUFFER, uv, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(L.uv);
    gl.vertexAttribPointer(L.uv, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bAlfa);
    gl.bufferData(gl.ARRAY_BUFFER, alfa || this.unos.subarray(0, n), gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(L.alfa);
    gl.vertexAttribPointer(L.alfa, 1, gl.FLOAT, false, 0, 0);
    if (prof) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bProf);
      gl.bufferData(gl.ARRAY_BUFFER, prof, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(L.prof);
      gl.vertexAttribPointer(L.prof, 1, gl.FLOAT, false, 0, 0);
    } else {
      gl.disableVertexAttribArray(L.prof);
      gl.vertexAttrib1f(L.prof, 0);
    }
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bIdx);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.DYNAMIC_DRAW);
    gl.uniform1f(L.ualfa, alfaGlobal);
    gl.drawElements(gl.TRIANGLES, idx.length, gl.UNSIGNED_SHORT, 0);
  }

  /** Cuadrilátero con 4 esquinas en px (arriba-izq, arriba-der, abajo-izq, abajo-der). */
  cuadro(tex, esquinas, uv = this.quadUv, alfaGlobal = 1) {
    this.malla(tex, esquinas, uv, null, this.quadIdx, alfaGlobal);
  }

  fondo(tex) {
    const { W, H } = this;
    this.cuadro(tex, new Float32Array([0, 0, W, 0, 0, H, W, H]));
  }
}

/**
 * Pintor de respaldo en Canvas 2D (si no hay WebGL o el navegador lo ha
 * desactivado). Misma interfaz: cada triángulo se pinta con una transformación
 * afín y un recorte. Más lento y con bordes difuminados más toscos.
 */
export class Pintor2D {
  constructor(lienzo) {
    this.lienzo = lienzo;
    this.ctx = lienzo.getContext('2d');
    this.tipo = 'Canvas 2D';
    this.quadUv = new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]);
    this.quadIdx = new Uint16Array([0, 1, 2, 2, 1, 3]);
  }
  textura(fuente) { return { img: fuente }; }
  subir(t, fuente) { t.img = fuente; }
  borrarTextura() {}
  empezar(W, H, espejo) {
    if (this.lienzo.width !== W || this.lienzo.height !== H) { this.lienzo.width = W; this.lienzo.height = H; }
    this.W = W; this.H = H; this.espejo = espejo; this.cull = false;
    const c = this.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.fillStyle = '#000'; c.fillRect(0, 0, W, H);
  }
  base() { // transformación de pantalla (espejo)
    return this.espejo ? [-1, 0, 0, 1, this.W, 0] : [1, 0, 0, 1, 0, 0];
  }
  tresD(on, descartar = true) { this.cull = on && descartar; }
  malla(tex, pos, uv, alfa, idx, alfaGlobal = 1) {
    const img = tex.img;
    if (!img) return;
    const tw = img.videoWidth || img.naturalWidth || img.width, th = img.videoHeight || img.naturalHeight || img.height;
    const c = this.ctx;
    const [ba, bb, bc, bd, be, bf] = this.base();
    for (let i = 0; i < idx.length; i += 3) {
      const i0 = idx[i], i1 = idx[i + 1], i2 = idx[i + 2];
      const a = alfa ? (alfa[i0] + alfa[i1] + alfa[i2]) / 3 : 1;
      if (a * alfaGlobal < 0.02) continue;
      const x0 = pos[2 * i0], y0 = pos[2 * i0 + 1], x1 = pos[2 * i1], y1 = pos[2 * i1 + 1], x2 = pos[2 * i2], y2 = pos[2 * i2 + 1];
      const u0 = uv[2 * i0] * tw, v0 = uv[2 * i0 + 1] * th, u1 = uv[2 * i1] * tw, v1 = uv[2 * i1 + 1] * th, u2 = uv[2 * i2] * tw, v2 = uv[2 * i2 + 1] * th;
      if (this.cull && (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0) < 0) continue;
      const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(det) < 1e-6) continue;
      // matriz que lleva (u,v) → (x,y)
      const m11 = ((x1 - x0) * (v2 - v0) - (x2 - x0) * (v1 - v0)) / det;
      const m12 = ((y1 - y0) * (v2 - v0) - (y2 - y0) * (v1 - v0)) / det;
      const m21 = ((x2 - x0) * (u1 - u0) - (x1 - x0) * (u2 - u0)) / det;
      const m22 = ((y2 - y0) * (u1 - u0) - (y1 - y0) * (u2 - u0)) / det;
      const dx = x0 - m11 * u0 - m21 * v0, dy = y0 - m12 * u0 - m22 * v0;
      // triángulo un poco agrandado para que no se vean las costuras
      const cx = (x0 + x1 + x2) / 3, cy = (y0 + y1 + y2) / 3, k = 1.04;
      c.save();
      c.setTransform(ba, bb, bc, bd, be, bf);
      c.beginPath();
      c.moveTo(cx + (x0 - cx) * k, cy + (y0 - cy) * k);
      c.lineTo(cx + (x1 - cx) * k, cy + (y1 - cy) * k);
      c.lineTo(cx + (x2 - cx) * k, cy + (y2 - cy) * k);
      c.closePath();
      c.clip();
      c.transform(m11, m12, m21, m22, dx, dy);
      c.globalAlpha = a * alfaGlobal;
      c.drawImage(img, 0, 0);
      c.restore();
    }
  }
  cuadro(tex, esquinas, uv = this.quadUv, alfaGlobal = 1) { this.malla(tex, esquinas, uv, null, this.quadIdx, alfaGlobal); }
  fondo(tex) {
    const c = this.ctx;
    c.setTransform(...this.base());
    c.globalAlpha = 1;
    c.drawImage(tex.img, 0, 0, this.W, this.H);
  }
}
