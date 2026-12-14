# Avatar en vivo

Módulo Expo local de Weë (`modules/avatar-en-vivo`, no se publica). Pone el avatar del Perfil Weë sobre la cara de la persona mientras graba un Weël: la cámara sigue la cara y el avatar gesticula con ella.

## Privacidad, coste y alcance

- **Nada sale del teléfono.** La cara se analiza en el dispositivo; no hay red, ni registros con puntos de la cara, ni analítica.
- **Sin IA generativa ni servicios en la nube.** La detección facial usa el modelo de MediaPipe en el propio teléfono. Las capas de ojo y boca son dibujo sin IA.
- **Gratis.** No consume Credits.
- Es lo que se usa por defecto al grabar un Weël con el Perfil Weë (hasta 30 s). Si el avatar no tiene cara detectable, se usa el modo simple.

## Arquitectura

```
CameraX Preview ──Surface──▶ MotorGL («avatar-gl»: OES + malla) ──▶ TextureView (vista previa)
                                                              └─▶ Surface del codificador (GrabadorMp4)
CameraX ImageAnalysis (RGBA) ─▶ DetectorMediaPipe (LIVE_STREAM) ─▶ Seguimiento ─▶ MotorGL.actualizarCara
AudioRecord ─▶ GrabadorMp4 (AAC) ─┘ mismo MediaMuxer
```

- `src/prepararAvatar.ts` convierte la detección de la imagen del avatar en el «avatar preparado» v1 (TypeScript puro) y lo valida.
- `src/geometria.ts` y `src/teselacion.ts` dan los índices de MediaPipe y la triangulación de la malla.
- Android (`android/src/main/java/expo/modules/avatarenvivo/`): `Seguimiento` suaviza los puntos, `Deformador` deforma la malla, `LectorDeAvatar` valida el avatar que llega del JSON y `Contratos.kt` fija las firmas entre piezas.
- El render de la PoC web (`poc/avatar-en-vivo/js/`) es la referencia: el nativo hace exactamente lo mismo, con las mismas constantes.
- iOS (`ios/`) sigue el mismo contrato en Swift, todavía sin compilar.

Detalle completo y reglas de cada pieza: [PLANO.md](PLANO.md).

## Pruebas

Pruebas de Node (avatar preparado, sin compilar nada nativo):

```
node --test modules/avatar-en-vivo/__tests__/prepararAvatar.test.mjs
```

Desde la raíz del worktree. Node 24 quita los tipos de los `.ts` por sí solo; `--experimental-strip-types` también funciona. Los `.ts` se copian a una carpeta temporal con los imports relativos completados, porque el ESM de Node no resuelve rutas sin extensión.

Pruebas de unidad JVM (Kotlin puro: `Deformador`, `Seguimiento`, `LectorDeAvatar`), tras el prebuild del proyecto, desde `android/` del proyecto:

```
gradlew :avatar-en-vivo:testDebugUnitTest
```

Los fixtures viven en `__tests__/fixtures/`: `avatar-preparado-caso1.json` (entrada y salida del avatar), `deformar-caso1.json` (deformación frente a la PoC, tolerancia 1e-3 px) y `seguimiento-caso1.json` (20 resultados sintéticos, algunos sin cara). Todos son datos sintéticos, sin imágenes de personas.

## Estado

- **Android:** código escrito; las pruebas JVM están escritas pero **pendientes de compilar y ejecutar**; falta probar en teléfono.
- **iOS:** escrito, **sin compilar** (sin Mac). Ver [ios/COMPROBAR-EN-XCODE.md](ios/COMPROBAR-EN-XCODE.md).
- **Integración en la app** (`GrabadorConAvatar`, `useAvatarPreparado`): descrita en [ENGANCHE.md](ENGANCHE.md); todavía no está activada en `CreateScreen`.

## Enlaces

- [PLANO.md](PLANO.md): contrato común, piezas, formato del avatar preparado y reglas.
- [ENGANCHE.md](ENGANCHE.md): cómo se conecta el módulo con la app.
- [ios/COMPROBAR-EN-XCODE.md](ios/COMPROBAR-EN-XCODE.md): comprobación de iOS en Xcode.
