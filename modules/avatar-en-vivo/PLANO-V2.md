# Avatar en vivo — PLANO v2: realismo sin IA (2026-11-29)

Amplía `PLANO.md`. **La fuente de verdad es el código de la PoC**: `poc/avatar-en-vivo/js/malla.js` (todo),
`js/capas.js` (`texturaSombraParpado`, `texturaBoca`), `js/render.js` (`a_prof`, `tresD`) y el pintado de
`js/app.js` (`pintarAvatar`, `detectar`). Hay que portarlo línea a línea, con las mismas constantes. Antes y
después medidos en `wee-trabajo/_avatar-en-vivo-2026-11-28/REALISMO.md`.

## 1. Las tres mejoras
1. **Giro pseudo-3D.**
   - Cada vértice del avatar tiene profundidad: la `z` de MediaPipe en px (`z × ancho`). Los anillos van detrás (`PROF_ANILLO × radio del óvalo`) y los centros de ojo llevan la media de su contorno.
   - `estimarPose(Nu, NuZ, U, previa)` saca la guiñada y el cabeceo de la persona respecto a su neutra. Usa solo sus puntos (Gauss-Newton de 3 pasos, sin depender de la matriz de MediaPipe), y se suaviza con la anterior (0,4 / 0,6).
   - El avatar se gira con `limiteSuave` (tanh, 35° / 25°) alrededor de su `centroRigido` y se proyecta en ortográfica (`girar`).
   - El gesto residual se mide contra la neutra de la persona girada a su pose (`NuP`).
   - Se pinta con test de profundidad (`Zn`, normalizada −1..1). **Sin descarte de caras traseras**: los triángulos doblados rellenan huecos y la profundidad decide qué tapa a qué.
2. **Boca.**
   - La cavidad ya no lleva dientes dibujados: es un fondo oscuro degradado con lengua (`texturaBoca` v2). Se pinta con el abanico de siempre y además con `triBoca` (los triángulos del hueco, con índices locales a `BOCA_INT`), para que no queden huecos cuando el contorno se dobla.
   - Encima van las **bandas de dientes de la propia foto**: cada mitad de la boca en reposo va pegada a su labio sin estirarse (`dientesSup` / `dientesInf`, con `uvDientesSup` / `uvDientesInf` y `tiraDeFilas(11)`).
   - Después, la malla con su hueco.
3. **Párpado.**
   - Primero se pinta la piel de la foto: la banda entre el párpado y la ceja (`uvParpadoDer` / `uvParpadoIzq`, `PARPADO_BANDA_ALTA = 0.62`, `PARPADO_BANDA_BAJA = 0.18`), estirada sobre el ojo y con la textura del avatar.
   - Encima, `texturaSombraParpado(piel, pestana)`: sombra del pliegue, sombra junto a las pestañas y línea de pestañas. Usa `UV_PARPADO` y el mismo alfa.

## 2. Formato «avatar preparado» v2 (`version: 2`)
Malla:
- **Igual que v1:** `vertices`, `uv`, `triCara`, `triCabeza`, `alfaCara`, `alfaCabeza`, `cDer`, `cIzq`, `piel`, `pestana`.
- **Cambia:** los triángulos van ORIENTADOS (`orientarTriangulos`).
- **Nuevo:** `z` (V números, px), `radio` (radio medio del óvalo, px), `nTriCara` (los primeros `nTriCara` índices de `triCara`/`triCabeza` son la cara; el resto, las tiras de anillos), `triBoca` (índices locales 0..19), `uvParpadoDer` y `uvParpadoIzq` (34 números: 16 del contorno + centro), `uvDientesSup` y `uvDientesInf` (44 números: 2 filas × 11).

El modo simple no cambia. Los lectores aceptan **solo** la versión 2: un v1 guardado se vuelve a preparar (la clave de caché pasa a `v2`).

`DeteccionDeAvatar` (tipo `'cara'`) añade `profundidad: number[]` (468 números, `z × ancho` en px).

## 3. En vivo
- `ResultadoDeCara` añade `profundidad` (468 floats, `z × ancho` del fotograma derecho, en px).
- `Seguimiento` calibra también `NuZ` (media de la `z` cruda de los 15 fotogramas). Una vez calibrado, calcula `pose = estimarPose(Nu, NuZ, U, pose)` con el suavizado 0,4 / 0,6 de `app.js`.
- `EstadoDeCara` añade `neutrosZ`, `poseGuinada` y `poseCabeceo` (en radianes). Se mantiene `guinada` (grados, de la matriz), que solo usa el modo simple.
- `deformar(m, U, Nu, NuZ, T0, gestos, intensidad, pose, out, giroAvatar = null)` devuelve `P`, `Zn`, `boca` (20 + centro), `dientesSup`, `dientesInf`, `parpados` y `Tcur`. `giroAvatar` es solo para pruebas; en la app es null.
- **Shader:** `attribute float a_prof;` y `gl_Position = vec4(c.x * u_espejo, -c.y, a_prof, 1.0);`. Cuando no hay profundidad, el atributo va desactivado con valor constante 0.
- **Profundidad en GL:** búfer de profundidad de 16 bits en las superficies EGL (Android) y en el framebuffer (iOS). Se borra en cada fotograma.
- **Orden de pintado:**
  1. Fondo (sin profundidad).
  2. Cavidad: abanico y `triBoca`.
  3. Dientes `Sup`, luego dientes `Inf`.
  4. Anillos: `idx[nTriCara..]`, con profundidad, `LEQUAL`.
  5. Cara: `idx[0..nTriCara]`, con profundidad.
  6. Se quita la profundidad.
  7. Por cada ojo: piel de la foto y luego sombra.

## 3b. Ajustes tras la verificación visual (2026-11-29, ya en la PoC y en los ports)
- **Orden de la malla:** PRIMERO la cara (`idx[0..nTriCara]`) y DESPUÉS los anillos. Así, los bordes transparentes de los anillos no escriben profundidad antes que la cara.
- **Profundidad:** `Zn = clamp((zGirada − cA.z) / (8 · radio), −0,95, 0,95)`. Nunca vale ±1, porque GL recortaría el triángulo.
- **Cavidad:** además del abanico se pinta `out.cavidad`, una tira entre `LABIO_INT_SUP[j]` y `LABIO_INT_INF[j]` hecha con `UV_CAVIDAD` y `tiraDeFilas(11)`. Cubre el hueco cuando el contorno se dobla al girar.
- **`triBoca`:** con la teselación actual sale **vacío**. Se conserva en el formato, pero no aporta nada.
- **Artefacto conocido:** con giros forzados de 30° o más sobre una cara de prueba que no gira, la comisura del lado cercano se estira. En uso real la pose de la persona y la del avatar coinciden; hay que confirmarlo en el teléfono.

## 4. Pruebas
Fixtures v2 generados desde `malla.js`:
- **Preparación:** `construirMalla` con z.
- **`estimarPose`:** casos con pose conocida, en los que la persona sintética se gira con `girar` y debe recuperarse ±0,5°.
- **`deformar`:** con pose.
- **Seguimiento:** con z.

Kotlin, Swift y TS deben dar lo mismo dentro de la tolerancia: 1e-3 px y 1e-4 rad.
