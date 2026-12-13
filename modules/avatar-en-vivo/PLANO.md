# Avatar en vivo nativo — PLANO COMÚN (contrato)

Rama `feat/avatar-en-vivo-nativo` (desde `poc/avatar-en-vivo`). Diseño: `wee-trabajo/_avatar-en-vivo-2026-11-28/INFORME.md`.
Referencia que YA funciona: la PoC web `poc/avatar-en-vivo/` (`js/malla.js`, `js/capas.js`, `js/render.js`, `js/app.js`).
**La regla de oro: el nativo hace EXACTAMENTE lo mismo que la PoC.** Misma matemática, mismas constantes, mismo orden de pintado. Si algo de la PoC parece mejorable, se anota en el informe de la pieza; no se cambia por iniciativa propia.

Decisiones del dueño que no se discuten: es lo POR DEFECTO al grabar un Weël con el Perfil Weë, hasta 30 s; modo simple si el avatar no tiene cara detectable; capas de ojo y boca sin IA; todo en el dispositivo, gratis, nada de la cara sale del teléfono (ni red, ni registros con puntos de la cara, ni analítica).

## 1. Piezas y archivos (cada pieza toca SOLO sus archivos)

| # | Pieza | Archivos |
|---|---|---|
| 0 | Plano (coordinador) | `PLANO.md`, `src/AvatarEnVivo.types.ts`, `index.ts`, `src/AvatarEnVivoModule.ts`, `src/AvatarEnVivoView*.tsx`, `shaders/*`, `android/build.gradle`, `android/src/main/AndroidManifest.xml`, `android/.../Contratos.kt`, `android/.../AvatarEnVivoModule.kt`, `android/.../AvatarEnVivoView.kt`, `android/.../CargadorDeImagen.kt`, `expo-module.config.json` |
| 1 | Cámara Android | `android/.../CamaraCameraX.kt` |
| 2 | Detección Android | `android/.../DetectorMediaPipe.kt`, `android/.../Seguimiento.kt`, `android/.../DeteccionDeImagen.kt` |
| 3 | Render Android | `android/.../MotorGL.kt`, `android/.../Deformador.kt`, `android/.../Geometria.kt`, `android/.../CapasSinIA.kt`, `android/.../Shaders.kt`, `android/.../LectorDeAvatar.kt` |
| 4 | Grabación Android | `android/.../GrabadorMp4.kt` |
| 5 | Avatar preparado (TS) | `src/geometria.ts`, `src/teselacion.ts`, `src/prepararAvatar.ts` |
| 6 | Integración RN | `components/crear/GrabadorConAvatar.tsx`, `hooks/useAvatarPreparado.ts`, claves i18n `avatarLive.*` |
| 7 | Pruebas y docs | `modules/avatar-en-vivo/__tests__/`, `android/src/test/...`, `modules/avatar-en-vivo/README.md` |
| 8 | iOS (sin Mac) | `ios/*` |

`android/...` = `android/src/main/java/expo/modules/avatarenvivo/`. Paquete Kotlin: `expo.modules.avatarenvivo`.

## 2. API JS (definitiva en `src/AvatarEnVivo.types.ts`)

- `avatarEnVivoDisponible(): boolean` y `detectarAvatar(uri): Promise<DeteccionDeAvatar>` (módulo `AvatarEnVivo`).
- `construirAvatarPreparado(deteccion, { bocaY? }): AvatarPreparado` (TS puro, pieza 5) → se guarda con el Perfil Weë.
- `<AvatarEnVivoView activa camara modo avatar imagenAvatar intensidad escala onEstado onError ref>` con `ref.grabar({maxSegundos, espejarGrabacion}) → {uri, duracionMs, ancho, alto, conAudio, porTope}`, `ref.pararGrabacion()`, `ref.recalibrar()`.
- Permisos: los pide la pantalla con `expo-camera` (`useCameraPermissions`, `useMicrophonePermissions`), como hoy `GrabadorDeWeel`. La vista solo comprueba y, si faltan, emite `onError({codigo:'sin-permiso-camara'})`. Sin micrófono graba sin audio.
- Errores: `CodigoDeError`; la interfaz los traduce con i18n. Los `detalle` son técnicos y en inglés, y NUNCA llevan puntos de la cara.

## 3. Formato «avatar preparado» v1

Definido en `AvatarPreparado` (TS). Lo produce SOLO `construirAvatarPreparado` (pieza 5) a partir de `DeteccionDeAvatar`; Android (`LectorDeAvatar.kt`) e iOS lo LEEN y validan (versión 1; longitudes: `vertices.length == uv.length == 2V`, `alfa*.length == V`, índices < V, `triX.length % 3 == 0`); si no valida → `avatar-invalido` y se pinta la cámara sin filtro.

`construirAvatarPreparado` es el port de `construirMalla` (malla.js) con `triangulosDeTeselacion(FACE_LANDMARKS_TESSELATION)`:
- V = 468 + 4×36 + 2 = 614. Orden: 468 puntos; anillos r=0..3 (factores 1,1 · 1,45 · 1,9 · 2,4) × 36 puntos de OVALO, recortados a [0,W]×[0,H]; centro de ojo derecho (`cDer` = 612) e izquierdo (`cIzq` = 613).
- `triCara` = teselación (sin el hueco de la boca) + abanicos de ojo + tira OVALO→anillo0. `triCabeza` = lo mismo + tiras anillo r→r+1.
- `alfaCara`: 0 en anillo 0. `alfaCabeza`: 0 en anillo 3. Resto 1.
- Modo simple (`tipo:'sin-cara'`): `{tipo:'simple', bocaY: opciones.bocaY ?? 0.7, recorteOvalo: !transparente}`.

Se guarda como JSON (~40 KB) junto al Perfil Weë (dónde exactamente se decide al integrar; no es parte de este trabajo). Solo contiene datos de la IMAGEN del avatar, nunca de la cara de la persona.

## 4. Constantes (copiar TAL CUAL de `poc/avatar-en-vivo/js/malla.js`)

`N_CARA=468`, `OJO_DER`, `OJO_IZQ`, `LABIO_INT_SUP`, `LABIO_INT_INF`, `LABIO_EXT`, `OVALO`(36), `CEJAS`, `RIGIDOS`(18), `CONTORNO_DER/IZQ`, `BOCA_INT`, `ANILLOS=[1.1,1.45,1.9,2.4]`, `PESO_GESTO_ANILLO=[0.6,0.3,0.1,0]`, ganancias (cejas 1,5; labios 1,15), `PUNTOS_PIEL=[27,257,223,443,50,280,101,330]`, `PUNTOS_PESTANA=[159,160,158,386,385,387]`, `FOTOGRAMAS_CALIBRACION=15`, `sinCara > 8` deja de pintar, suavizado por defecto 0,45, intensidad 1,1, escala 1.

## 5. Android

### 5.1 Hilos y flujo
```
CameraX Preview ──Surface──▶ MotorGL (hilo «avatar-gl»: OES + malla) ──▶ TextureView (vista previa)
                                                                     └─▶ Surface del codificador (GrabadorMp4) con pts
CameraX ImageAnalysis (RGBA, KEEP_ONLY_LATEST) ─▶ DetectorMediaPipe (LIVE_STREAM, detectAsync) ─▶ Seguimiento ─▶ MotorGL.actualizarCara
AudioRecord ─▶ GrabadorMp4 (AAC) ─┘ mismo MediaMuxer
```
La vista (`AvatarEnVivoView.kt`, coordinador) crea y une las piezas por los contratos de `Contratos.kt`; nadie más las une.

### 5.2 Detección (pieza 2)
- `FaceLandmarker` LIVE_STREAM, `numFaces 1`, `outputFaceBlendshapes true`, `outputFacialTransformationMatrixes true`, confianzas 0,4 (las tres). Delegado GPU; si la creación falla, CPU. Modelo: asset `face_landmarker.task` (lo descarga `build.gradle`).
- El ImageProxy (RGBA_8888) se convierte a Bitmap y se ROTA a derecho (`imageInfo.rotationDegrees`) antes de `BitmapImageBuilder`; así los puntos normalizados ×(ancho, alto) del fotograma derecho dan píxeles directamente. Sin espejo. Marca de tiempo monótona creciente en ms para `detectAsync`.
- Pose, mismas fórmulas que app.js con `m = facialTransformationMatrixes[0]` (16 floats, orden de MediaPipe): `n = hypot(m0,m1,m2)`; `guinada = asin(clamp(−m2/n))·180/π`; `cabeceo = atan2(m6, m10)·180/π`; `alabeo = atan2(m1, m0)·180/π`.
- `Seguimiento` = port exacto de `detectar()`: primer resultado U = raw; después `ancho = |p234 − p454|`, `mov = Σ_RIGIDOS |raw−U| / (18·ancho)`, `alfa = min(1, (1−suavizado) + mov·12)`, `U += (raw−U)·alfa`. Blendshapes `s = s·0,4 + nuevo·0,6` (el primero = nuevo). Calibración: media de `raw` (no de U) de los 15 primeros fotogramas con cara. `sinCara` cuenta resultados sin cara seguidos. `recalibrar()` borra Nu, acumulado y n, y sube `generacion`.
- `DeteccionDeImagen.detectar(context, bitmap)`: reduce a 768 px de lado mayor, compone sobre gris #9a9a9a para detectar, landmarker IMAGE (MISMO delegado que el de vídeo: en la web, mezclar GPU y CPU colgaba), y muestrea piel/pestaña/transparencia sobre la imagen SIN el gris, como `capas.js`. Crea y cierra su landmarker en cada llamada (se usa una vez al crear el Perfil Weë).

### 5.3 Render (pieza 3)
- EGL14 con `EGL_RECORDABLE_ANDROID`, GLES 2.0 (shaders GLSL ES 1.00 de `shaders/`, copiados en `Shaders.kt`). Una superficie EGL de ventana para la vista previa y otra para el codificador; mismo contexto.
- Fondo: cuadro a pantalla completa con `camara_oes.frag`. La matriz `u_matTex` = `SurfaceTexture.getTransformMatrix()` × rotación de `fijarOrientacion` (alrededor de 0,5). Recorte «center-crop» si la proporción del buffer derecho no es la de la salida (debería ser 9:16 = 16:9 girado).
- Tamaño lógico de pintado = fotograma derecho (W×H de `EstadoDeCara`, p. ej. 720×1280). Se pinta con `u_res = (W,H)` y el viewport de cada superficie; la vista previa hace center-crop en la vista si su proporción es otra.
- Avatar: port de `pintarAvatar()` y `pintarSimple()` de app.js con `Deformador` = port exacto de `deformar()`, `ajustar()`, `escalarAlrededor()`, `cierreDeOjo()`. T0 = `ajustar(avatar.vertices, Nu, RIGIDOS)` recalculado cuando cambia `generacion` o el avatar. Orden: interior de boca → malla del avatar (triCara/alfaCara si modo `cara`, triCabeza/alfaCabeza si `avatar`) → párpados con su alfa. Nada si `modo == off`, si no hay U, si `sinCara > 8`, o (malla) si no hay Nu.
- Capas sin IA (`CapasSinIA.kt`): bitmaps con `android.graphics.Canvas` idénticos a `texturaParpado(piel, pestana)` (64×64) y `texturaBoca()` (128×64) de capas.js; `uvBoca(11,10)`, `uvParpado(9,7)`, `abanico(n)`.
- Texturas con alfa premultiplicado (los Bitmap de Android ya lo son) y `glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)`. `u_espejo = -1` en la frontal (vista previa siempre; grabación si `espejar`).
- Modo simple con `recorteOvalo`: `u_ovalo = 1` y `u_texPx` = tamaño de la textura.
- Se pinta al ritmo de la cámara (`onFrameAvailable` → `updateTexImage` → pintar). Sin asignaciones por fotograma (búferes reutilizados).

### 5.4 Grabación (pieza 4)
Ver `GrabadorDeVideo` en `Contratos.kt`. MP4 no fragmentado, moov con duración, vídeo 720×1280 sin metadato de rotación (los píxeles ya van derechos). Tope: cuando `pts − pts0 ≥ maxSegundos` se para solo (`porTope = true`). Archivo en `cacheDir/avatar-en-vivo/weel-<epochMs>.mp4`; `uri = "file://" + ruta`. Si algo falla, borrar el archivo a medias y `alTerminar(Result.failure(ErrorAvatar(GRABACION_FALLIDA, …)))`.

## 6. iOS (pieza 8, sin Mac: NO compilado)
Mismo contrato, en Swift: `AVCaptureSession` (frontal, 1280×720, BGRA, `AVCaptureVideoDataOutput` + audio), MediaPipe `MediaPipeTasksVision` (CocoaPods) en `.liveStream`, pintor OpenGL ES 2 (`GLKView`/`EAGLContext`; Metal queda para después) con los MISMOS shaders y `malla.frag` para el fondo (BGRA → textura 2D vía `CVOpenGLESTextureCache`), `AVAssetWriter` (H.264 + AAC) con `AVAssetWriterInputPixelBufferAdaptor`. Modelo en el bundle del pod por `script_phase` que lo descarga y comprueba el mismo SHA-256.

## 7. Reglas para todas las piezas
- No se compila en paralelo: **ninguna pieza ejecuta Gradle, tsc, npm, npx ni Metro**; el coordinador serializa las compilaciones. Escribir código que compile a la primera con Kotlin 2.x / AGP 8.x / compileSdk 36 / minSdk 24.
- No tocar archivos de otra pieza; si hace falta algo de otra, se anota en el informe final.
- Textos visibles: ninguno en el código nativo (solo códigos de error). Los textos van en la integración RN por i18n (`t('avatarLive.…')`).
- Nada de red salvo la descarga del modelo en compilación. Ningún registro con coordenadas de la cara.
- Comentarios en español, como la PoC.
