# NO COMPILADO NI PROBADO: escrito sin Mac el 2026-11-29

Todo lo de `modules/avatar-en-vivo/ios/` se escribió sin poder compilar ni ejecutar nada. Esta lista es el trabajo que queda cuando haya un Mac con Xcode. Orden recomendado: 1 → 8 (compilar), luego 9 → 20 (comportamiento en un iPhone real).

Archivos: `AvatarEnVivo.podspec`, `AvatarEnVivoModule.swift`, `AvatarEnVivoView.swift`, `Contratos.swift`, `Geometria.swift`, `Deformador.swift`, `Seguimiento.swift`, `CapasSinIA.swift`, `LectorDeAvatar.swift`, `Shaders.swift`, `CamaraAV.swift`, `DetectorMediaPipeIOS.swift`, `MotorGLES.swift`, `GrabadorAV.swift`, `Modelo/` (el modelo, no versionado).

## A. Compilación

1. **`pod install` y el modelo.** El podspec descarga `face_landmarker.task` al EVALUARSE (en `pod install`; los pods locales `:path` no ejecutan `prepare_command`) y comprueba el SHA-256 `64184e22…0bc9ff`. Comprobar: que `ios/Modelo/face_landmarker.task` aparece, que el pod lo lista en `resources` y que el `.app` final lo lleva en la raíz (`Bundle.main.path(forResource:"face_landmarker", ofType:"task")`). Si el entorno de CI no tiene red, usar `AVATAR_MODELO=/ruta/al/archivo`. Si `pod install` se ejecuta con el modelo ausente y sin red, falla a propósito.
2. **Versión del pod `MediaPipeTasksVision`: VERIFICAR.** Quedó fijada en `0.10.21` (no se pudo consultar CocoaPods trunk sin red). Mirar la última estable publicada hace más de 2 semanas (`pod trunk info MediaPipeTasksVision`) y alinearla con la serie de `android/build.gradle` (`tasks-vision:1.2.3`, que parece una numeración distinta). Subir las dos a la vez.
3. **Integración con Expo/CocoaPods.** `pod_target_xcconfig` pide `DEFINES_MODULE` y `SWIFT_COMPILATION_MODE = wholemodule`; el pod es `static_framework`. Comprobar que no choca con `use_frameworks!` / `use_modular_headers!` del `Podfile` de la app (MediaPipeTasksVision viene como xcframework estático) y que `expo-module.config.json` (`apple.modules: ["AvatarEnVivoModule"]`) registra el módulo (`autolinking`/`ExpoModulesProvider`).
4. **Firmas de MediaPipe Tasks iOS marcadas `VERIFICAR` en `DetectorMediaPipeIOS.swift`.** Escritas de memoria; comprobar cada una contra la versión elegida: `BaseOptions.delegate` (`.GPU`/`.CPU`), `FaceLandmarkerOptions.faceLandmarkerLiveStreamDelegate`, `MPImage(sampleBuffer:orientation:)`, `MPImage(uiImage:)`, `FaceLandmarker.detectAsync(image:timestampInMilliseconds:)`, `FaceLandmarker.detect(image:)`, la firma EXACTA de `FaceLandmarkerLiveStreamDelegate.faceLandmarker(_:didFinishDetection:timestampInMilliseconds:error:)`, `FaceLandmarkerResult.faceLandmarks / faceBlendshapes / facialTransformationMatrixes`, `Classifications.categories`, `ResultCategory.categoryName/score` y `TransformMatrix.data`.
5. **Firmas de Expo Modules API marcadas `VERIFICAR` en `AvatarEnVivoModule.swift`.** `OnViewDidUpdateProps`, props `Dictionary` opcional, `AsyncFunction` de vista con `Promise` y argumento opcional (`[String: Any]?` cuando JS no pasa nada), `Promise.reject(_ code:, _ description:)` y `Promise.resolve()`, y la subclase `Exception` (`reason`/`code` sobrescribibles, init designado).
6. **OpenGL ES obsoleto.** Los símbolos `GL*`/`EAGL*` generan avisos de obsolescencia (silenciados con `GLES_SILENCE_DEPRECATION` solo para C; en Swift salen como warnings). No deben ser errores. Mirar los avisos de conversión `GLenum`/`GLint` en `MotorGLES.swift` (los literales `GL_RGBA`, `GL_CLAMP_TO_EDGE`, `GL_LINEAR` pasan como `GLint`; el resto se envuelve en `GLenum(...)`).
7. **Swift 5.9 / concurrencia.** Los cierres que cruzan colas capturan `self` de clases no `Sendable`; en modo Swift 5 solo avisa. Si el proyecto compila con `SWIFT_STRICT_CONCURRENCY=complete`, habrá avisos/errores que resolver.
8. **Compilar el Debug para dispositivo (arm64)** y comprobar que no se añadió ninguna arquitectura que MediaPipe no trae (el simulador en Mac Intel puede no tener slice).

## B. Permisos y arranque

9. **`NSCameraUsageDescription` y `NSMicrophoneUsageDescription`** ya los pone el plugin de `expo-camera` en el `Info.plist`. Comprobar que están en el `.app` final. El módulo NO pide permisos: `useCameraPermissions`/`useMicrophonePermissions` de la pantalla. Sin cámara → `onError({codigo:'sin-permiso-camara'})`; sin micrófono → graba sin audio (`conAudio = false`).
10. **`estaDisponible()`** devuelve `true` en un iPhone real y `false` si falta el modelo (comprobar con el archivo borrado).

## C. Cámara y orientación

11. **Fotograma ya vertical y SIN espejo.** `CamaraAV.configurarConexion()` pone `videoRotationAngle = 90` (iOS 17+) o `videoOrientation = .portrait`, y `isVideoMirrored = false`. Comprobar con la frontal y la trasera: que `CVPixelBufferGetWidth/Height` salen 720×1280, que el avatar cae encima de la cara (si sale girado o desplazado, es aquí o en el center-crop de `cubrir()`), y que el espejo de la frontal solo ocurre al pintar (`u_espejo = -1`). Probar girar el teléfono.
12. **Cámara ocupada / interrupciones.** `AVCaptureSessionWasInterrupted` solo emite `camara-ocupada` con la razón `videoDeviceInUseByAnotherClient`; llamadas, Siri o segundo plano deben reanudar solos. Comprobar que no se emite un error espurio al pasar a segundo plano y volver.
13. **30 fps.** `activeVideoMin/MaxFrameDuration = 1/30` solo si el formato lo soporta (fijar un valor no soportado lanza una excepción de Objective-C que Swift no captura).

## D. Detección y seguimiento

14. **Pose.** `DetectorMediaPipeIOS.pose` usa los índices `m[0], m[1], m[2], m[6], m[10]` de la PoC web. Confirmar que `TransformMatrix.data` de iOS conserva el MISMO orden que `facialTransformationMatrixes[0].data` de la web (si fuera fila-mayor, los índices cambian). Prueba: girar la cabeza a izquierda/derecha y comprobar el signo de la guiñada; con mucho giro el gesto debe amortiguarse.
15. **GPU vs CPU.** Se crea con GPU y, si falla, con CPU. El delegado de la detección de la IMAGEN del avatar es el mismo que el del vídeo (`DetectorMediaPipeIOS.delegadoElegido`). Comprobar que `detectarAvatar` funciona sola (sin vista activa) y que no cuelga con GPU.
16. **Calibración y sin cara.** 15 fotogramas con cara → neutros; más de 8 resultados sin cara seguidos → no se pinta; `recalibrar()` borra la postura y el motor recalcula T0 (el motor lo recalcula también cada vez que `neutros` vuelve a ser nulo). Comparar números con la PoC web (mismos puntos suavizados) si se puede.

## E. Render (OpenGL ES 2)

17. **Vista previa.** `CAEAGLLayer` + `renderbufferStorage(_:from:)` se llama desde la cola GL, no desde main (`fijarVistaPrevia`): si da pantalla negra, moverlo a main. Comprobar: rotación, cambio de tamaño de la vista (se rehace el renderbuffer en `layoutSubviews`), center-crop si la vista no es 9:16, pausa al pasar a segundo plano (`willResignActive` → `pausar(true)`; tocar la GPU en segundo plano mata la app) y reanudación.
18. **Orden y fidelidad del pintado.** Interior de boca → malla (`triCara`/`alfaCara` en modo `cara`, `triCabeza`/`alfaCabeza` en `avatar`) → párpados con su alfa. Probar con los avatares de muestra de la PoC (Ana, Leo, robot) y comparar fotograma a fotograma con la PoC en el navegador: parpadeo, boca abierta, cejas, ±20° de giro. Modo simple (`recorteOvalo`) con una imagen sin cara.
19. **Texturas.** Alfa premultiplicado + `glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA)`. Revisar bordes de la imagen del avatar (halo claro/oscuro) y que las capas de boca y párpado (`CapasSinIA`, CoreGraphics) se ven iguales a las de capas.js (colores, dientes, línea de pestañas); la fila 0 de los bitmaps debe ser v = 0 (arriba).
20. **Fondo BGRA.** `CVOpenGLESTextureCacheCreateTextureFromImage` con `GL_RGBA`/`GL_BGRA`. Comprobar que no hay colores rojo↔azul cambiados ni imagen volteada en vertical, y que no se filtran texturas (la caché se vacía cada fotograma).

## F. Grabación

21. **Escritura MP4.** H.264 High 720×1280 6 Mbit/s + AAC 48 kHz mono 128 kbit/s en `Caches/avatar-en-vivo/weel-<ms>.mp4`. Comprobar: se reproduce en el iPhone y en otro reproductor, el `moov` está al final con la duración correcta, sin metadato de rotación, `porTope` a los 30 s, y el archivo a medias se borra si algo falla.
22. **Sincronía A/V.** El primer pts de vídeo es el cero (`startSession(atSourceTime:)`), el audio anterior se descarta y ambos salen del reloj del host de la MISMA sesión. Grabar un aplauso frente al espejo y medir el desfase (objetivo: < 40 ms). Si hay deriva, mirar `AVCaptureSession.synchronizationClock` (iOS 15.4+).
23. **Piscina de buffers.** `GrabadorAV.crearBuffer()` usa `adaptor.pixelBufferPool` (existe tras `startWriting`) y, si no, crea buffers sueltos. Comprobar que no hay fugas ni «buffers pool exhausted» y que `glFlush()` (en vez de `glFinish()`) basta para que el codificador vea el fotograma completo (si hay fotogramas a medio pintar, cambiar a `glFinish`).
24. **Inicio/fin.** Parar antes del primer fotograma devuelve `grabacion-fallida` (sin archivo). `ya-grabando` y `no-grabando` salen como en Android. Cerrar la vista (`activa = false`) durante una grabación cierra el archivo y resuelve la promesa.

## G. Rendimiento y plan de futuro

25. **iPhone real, no simulador.** Medir fps de pintado y `msDeteccion` en un iPhone de gama baja que aún soporte iOS 15.1 (p. ej. iPhone 8/XR) y en uno reciente, en 30 s seguidos grabando (temperatura, memoria estable, sin caída de fps). Objetivo de la PoC: ≥ 24 fps con grabación.
26. **Latencia de detección.** `detectAsync` descarta fotogramas si va ocupado; el avatar usa el último estado. Comprobar que el movimiento no se ve «a saltos» y que `alwaysDiscardsLateVideoFrames` no deja la cámara sin fotogramas.
27. **OpenGL ES obsoleto en iOS → plan Metal.** Hoy funciona, pero Apple lo tiene obsoleto desde iOS 12 y podría retirarlo. Plan: portar `MotorGLES` a Metal (`CAMetalLayer` + `CVMetalTextureCache`, shaders `malla.vert/frag` traducidos a MSL, mismo orden de pintado, salida al mismo `CVPixelBuffer` del codificador). Solo el motor cambia: `Contratos.swift` (`MotorDeAvatar`) y el resto de piezas se quedan.
28. **Privacidad.** Confirmar con el proxy de red del Mac que NO hay tráfico durante el uso (la única red posible es bajar la imagen del avatar del Storage de Weë, nunca nada de la cara), que no hay `print`/`NSLog` con puntos y que ninguna librería añade analítica.

## H. Diferencias deliberadas respecto a Android (anotadas, no cambiar sin avisar)

- `ResultadoDeCara` lleva `tienePose` (iOS conserva la pose anterior si MediaPipe no devuelve matriz, como app.js; en Android la pose llega siempre).
- `SeguimientoIOS.reiniciar()` (cambio de cámara) además de `recalibrar()`; el motor recalcula T0 también cuando `neutros` pasa de nulo a presente, no solo cuando cambia `generacion`.
- Modelo: en el bundle de la app (raíz), descargado en `pod install`, en vez de un asset de Gradle.
- La imagen del avatar se decodifica a 1024 px de lado mayor como mucho para la textura (la detección sigue usando 768 px, como la PoC); `uv` hace independiente la resolución.
