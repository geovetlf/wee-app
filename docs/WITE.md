# Weë Identity Transformation Engine (WITE) · Transform Your Identity en Weëls

Estado al 2026-11-26. Rama local `ui/rediseno-home-burger` (worktree `wt-rediseno-home-burger`), **sin commit ni despliegue**.

## 1. Qué es

Una persona se graba, sube el vídeo a Weëls, elige uno de **sus** personajes (un Perfil Weë de su cuenta) y Weë intenta
sustituir su apariencia completa —rostro, cuerpo, cabello, aspecto y, si lo pide, la ropa— conservando la escena, a las
demás personas y el audio original. El resultado se revisa y **solo se publica si la persona lo decide**, desde el
compositor de Weëls de siempre.

## 2. Arquitectura

```
App (TransformarIdentidadScreen)
  │ 1. sube el original → Storage  users/{cuenta}/identity-sources/   (reglas: solo mp4/mov ≤ 200 MB, de la cuenta)
  │ 2. generateVideo({ transformarIdentidad: { accion, … } })
  ▼
generateVideo  (la ÚNICA puerta del vídeo; ya tiene la clave de ModelArk)
  └─ atenderTransformacion  (functions/src/wite)
        · puerta aiSettings/identityTransform  (cerrada por defecto, lista de cuentas)
        · Character Identity Resolver → Perfil Weë de la cuenta + retrato en su Storage
        · consentimiento (dos afirmaciones) y permisos visual / voz, por separado
        · trabajo identityTransformJobs/{wite_<requestId>}  (QUEUED → ANALYZING → TRANSFORMING → QUALITY_CHECK → COMPLETED)
        · original → ficha en Content Core (assetId determinista)
        · porVideo(…) = vuelve a entrar en generateVideo con la misma sesión
              → interruptor del vídeo → ruta → tarifa oficial → cupo → reserva de Credits
              → Weë Video Engine → adaptador Seedance → ModelArk (omni_reference_task_type "edit")
              → resultado en Storage + ficha en Content Core → completeCredits / refundCredits
        · linaje: resultado.provenance.sourceAssetIds = [original], jobId, metadata.sintetico
  ▼
App: sigue el trabajo en vivo (onSnapshot), enseña antes/después, «Usar este video» → decidir('aceptado')
     → compositor de Weëls con el resultado puesto (videoAssetId) → la persona publica
```

### 2.1 Los dos modos y WaveSpeed (decisión del dueño, 2026-11-26: «Ambos modos»)

La persona elige en el paso de ajustes qué cambia. Por defecto se marca «Solo la cara», que es lo más barato:

| Modo | Qué hace | Proveedor y modelo | Tarifa publicada (2026-11-26) | Servicio de Credits |
|---|---|---|---|---|
| **cara** | Solo el rostro; pelo, cuerpo y ropa se quedan | WaveSpeed `wavespeed-ai/video-face-swap` | 0,01 USD/s (mínimo 3 s) → 10 s = 0,10 USD | `ai_identity_face` |
| **completo** | La persona entera, con movimiento, escena y luz | WaveSpeed `wavespeed-ai/wan-2.2/animate` (`mode: replace`, 480p) | 0,04 USD/s (mínimo 3 s) → 10 s = 0,40 USD | `ai_identity_full` |

- **Quién transforma** lo dice `aiSettings/identityTransform.proveedor`. Por defecto es `wavespeed`; `seedance` sigue
  disponible, pero solo sabe hacer «completo». Pedir un modo que el proveedor no sabe hacer devuelve `mode_unavailable`;
  nunca se cambia de modo a escondidas.
- **Por dónde pasa:**
  1. WITE reserva los Credits.
  2. Llama al WEË AI ENGINE con `video.reference` y `allowedProviders: ['wavespeed']`.
  3. El motor lo apunta en `aiGenerations` y respeta el interruptor del vídeo y los topes de `aiProviders/wavespeed`.
  4. El adaptador (`engine/providers/wavespeed.ts`) sube el original y el retrato desde el Storage de Weë a WaveSpeed:
     nunca pasa la URL con el testigo de descarga de la persona.
  5. Crea UNA tarea, sin reintentar el POST, y consulta su estado hasta el final.
  6. Copia el resultado al Storage de Weë, porque WaveSpeed lo borra a los 7 días.
  7. FFmpeg le devuelve el audio original.
  8. Se cobra el consumo real, nunca más de lo reservado, o se devuelve todo si algo falla.
- **Fuera de toda cadena:** WaveSpeed no es respaldo de nada. Solo lo alcanza WITE, porque lo pide por su nombre.
- **Clave:** `WAVESPEED_API_KEY`, en un llavero DORMIDO (`secrets.ts`, como `FAL_KEY`). Sin ella, WITE contesta
  `not_available` en cuanto Weë tiene vídeo real. Para activarla en get-wee, en el mismo cambio:
  1. Crear el secreto en Secret Manager.
  2. Declararlo con `defineSecret`.
  3. Montarlo en `generateVideo`.
  4. Añadirlo a `secretos-declarados.test.mjs`.
- **Condiciones de WaveSpeed** (Términos §8.3 y §12.2, AUP): exigen el consentimiento de toda persona identificable y
  prohíben los deepfakes sin consentimiento o para engañar. WITE ya pide las dos afirmaciones, deja usar solo los Perfiles
  Weë de la propia cuenta y etiqueta el resultado como sintético.
- **Verificado en el emulador (2026-11-26):** «cara» y «completo» recorren el camino entero. Sin clave, el motor entregó
  una muestra; la reserva (10 y 40 Credits) se devolvió entera y la muestra no se puede publicar. Falta el canario con
  la clave real (gasto autorizado: hasta 2 USD).

### 2.2 «Transforma tu foto» (decisión del dueño, 2026-11-26)

Al publicar, la persona tiene dos entradas a mano: **Transforma tu foto** y **Transforma tu video**. Las dos están
tras el flag `TRANSFORMAR_IDENTIDAD_EN_WEELS` y la puerta del servidor.

- **Misma pantalla y mismo flujo.** `TransformarIdentidad` con `tipo: 'foto'` en la ruta.
  - Los pasos son foto, personaje, ajustes y confirmar.
  - En foto no hay audio ni segundos.
  - El resultado va al compositor como publicación con foto, reutilizando su material (`assetId`): no se vuelve a subir.
- **Mismo servidor.** `atenderTransformacion` con `tipo: 'foto'`:
  - el mismo trabajo `identityTransformJobs`;
  - el mismo consentimiento, el mismo personaje y la misma puerta;
  - el original en `identity-sources`: jpeg/png/webp/heic de hasta 20 MB, en las reglas y en el servidor.
- **Quién lo hace:** el WEË AI ENGINE con `image.edit`, que recibe la foto y el retrato del personaje, más una
  instrucción cerrada (`promptDeSustitucionEnFoto`). No hace falta ningún proveedor nuevo. El modelo lo dice
  `aiSettings/identityTransform.modeloDeFoto`:

  | Modelo | Coste por foto | Credits |
  |---|---|---|
  | `flux-2-klein-9b` | 0,019 USD | 3 |
  | `gemini-3.1-flash-image` (Nano Banana 2, por defecto) | 0,067 USD | 10 |
  | `gemini-3-pro-image` (Nano Banana Pro) | 0,134 USD | 18 |

- **Precio:** `priceImage` (la tarifa oficial de imagen de todo Weë), reservado antes y cobrado por lo que costó,
  nunca más. Si falla, se devuelve entero.
- **Verificado en el emulador (2026-11-26):** cotiza 10 Credits. Sin clave de Gemini, el motor entrega una muestra que
  no se cobra y no se puede publicar.
- **Lo antiguo:** el intercambio de cara de HideTok (`takePhotoWithFaceSwap` → `avatarReplacement`) sigue en el código,
  sin ningún botón. Llama a Gemini por fuera del motor y no tiene ni consentimiento ni revisión. No se reutiliza; su
  retirada queda pendiente de decisión.

### 2.3 «Entra en la escena» y «Animar» (decisión del dueño, 2026-11-26)

Una sola experiencia en dos pasos.
1. La persona pone **su selfie**: su cara, con su consentimiento.
2. Elige una **escena genérica de Weë** (Día de la Independencia del Perú, Machu Picchu inca, un rodaje de acción, un
   concierto en una azotea de los 60…) y, si quiere, una **figura histórica fallecida hace más de 100 años**
   (Pachacútec, Túpac Amaru II, Miguel Grau, San Martín, Bolívar, Lincoln, Napoleón, Julio César, Cleopatra, Leonardo,
   Juana de Arco, Shakespeare, Mozart).
3. Weë crea la foto; después, con **«Animar»**, la convierte en un clip de 5 s.

- **Catálogo cerrado.** Vive en el servidor (`functions/src/wite/escenas.ts`), con el año de muerte de cada figura.
  - `wite.test.mjs` rechaza cualquier figura con menos de 100 años, vivos y herederos conocidos (Einstein, Frida,
    Lennon, Cantinflas…), y cualquier escena con películas, marcas o famosos.
  - La app (`constants/entraEnLaEscena.ts`) solo pinta los mismos ids.
  - La instrucción (`promptDeEscena`) la escribe Weë: conserva la cara de la persona y prohíbe texto, marcas y
    contenido sexual, violento, político u ofensivo.
- **La foto:** `tipo: 'escena'` en WITE. Mismo motor (`image.edit`), mismo modelo de la puerta (`modeloDeFoto`) y
  mismo trabajo, cobro y revisión que «Transforma tu foto», por la función común `ejecutarImagen`.
- **«Animar»:** acciones `cotizarAnimacion` y `animar`. Es un trabajo nuevo (`tipo: 'animacion'`, con `fuenteJobId`).
  - Solo se anima una foto de WITE terminada, real (no muestra) y de la propia cuenta.
  - Va por el motor con `video.image_to_video`, pedido **por su nombre** a WaveSpeed (MiniMax H3, 480p, 5 s):
    0,02 USD/s cobrado hoy (0,04 de lista), servicio `ai_identity_animate` (10 Credits).
  - No usa Seedance porque la foto lleva la cara real de la persona y Seedance la rechazaría.
- **Pantalla:** `EntraEnLaEscenaScreen` (ruta `EntraEnLaEscena`, `/weeai/escena`).
  - **Vive en WeëAI → Herramientas, no en Weëls** (decisión del dueño, 2026-11-26): es creación, y el compositor de
    Weëls se queda limpio, con solo «Transforma tu foto / tu video».
  - Bandera propia `ENTRA_EN_LA_ESCENA_EN_WEEAI` (`constants/entraEnLaEscena.ts`, apagada).
  - Lo que crea se publica igual, por el compositor.
- **Verificado en el emulador (2026-11-26):** la foto cotiza 10 Credits y termina en muestra, sin cobro.
  «Animar» cotiza 10 Credits, rechaza otra cuenta y termina en muestra, sin cobro.
- **Pendiente:**
  - La prueba real con claves: si Gemini acepta las figuras y la calidad de la animación.
  - La revisión nativa de los 40 idiomas traducidos.
  - Con sesión iniciada en la web, abrir `/weels/escena` pegando la URL lleva al Home. Desde el botón del compositor
    abre bien.

Lo que **no** se creó: ningún secreto montado de más, ningún router ni cola paralelos, ninguna biblioteca de personajes,
ningún sistema de Credits ni Media Core paralelo, nada en el Core Runtime (regla 10). La app no habla con ningún
proveedor. La única Function nueva es `witeVerificacion` (§2.4), sin desplegar.

### 2.4 BytePlus empresarial: todo WITE con BytePlus (decisión del dueño, 2026-11-26)

El dueño trabaja con la cuenta de empresa de BytePlus, así que **el proveedor por defecto de WITE pasa a ser BytePlus**
(`aiSettings/identityTransform.proveedor`, por defecto `seedance`). WaveSpeed queda dormido como respaldo explícito.

| Paso | Con BytePlus | Llave |
|---|---|---|
| Transforma tu foto / Entra en la escena | Seedream 5.0 lite (`image.edit`, la foto + el retrato en `image` como LISTA) | `ARK_API_KEY` |
| Transforma tu vídeo, «cara» y «completo» | Seedance edición; el modo es la instrucción (`promptDeSustitucionDeIdentidad(…, modo)`) | `ARK_API_KEY` |
| Animar | Seedance imagen→vídeo, 5 s a 480p, la misma petición cotizada y enviada, solo Seedance | `ARK_API_KEY` |
| Verificar a la persona y subir su vídeo como `asset://` | Biblioteca de activos de ModelArk (Advanced Creation Rights) | **`BYTEPLUS_ACCESS_KEY_ID` + `BYTEPLUS_SECRET_ACCESS_KEY`** |

**Dos llaves distintas.** La biblioteca de activos no acepta la API Key: solo firma AK/SK (HMAC-SHA256, servicio `ark`,
región `ap-southeast-1`), por eso va en su propio llavero dormido (`BYTEPLUS_ASSETS_SECRET_NAMES`, secrets.ts).

**Verificación de persona real** (`wite/verificacion.ts`, adaptador `engine/providers/byteplusActivos.ts`):
1. Al cotizar un vídeo, si la biblioteca está configurada y la persona no está verificada, WITE contesta
   `face_not_verified` sin cobrar nada; la app enseña «Verifica tu cara (una sola vez)»
   (`components/crear/VerificarCaraBytePlus.tsx`) con su consentimiento expreso (casilla vacía por defecto).
2. `iniciarVerificacion` → `CreateVisualValidateSession` → la app abre la página de BytePlus (inglés o chino: BytePlus no
   tiene español). Del token se guarda solo su huella.
3. BytePlus devuelve el navegador a `witeVerificacion` (HTTP, página sin texto). El servidor llama a
   `GetVisualValidateResult` y guarda el grupo `LivenessFace` en `realPersonVerifications/{cuenta}` (la lee su dueño, no
   la escribe nadie desde la app). La app se entera escuchando ese documento.
4. En cada vídeo, ANTES de la puerta del vídeo: el original va a SU grupo (`CreateAsset` → `Active`, BytePlus comprueba
   que la cara coincide) y el retrato del personaje a un grupo virtual `AIGC` (una vez por retrato). Si BytePlus no los
   acepta: `face_not_accepted`, sin reservar Credits.
5. `retirarVerificacion` borra sus grupos en BytePlus y su verificación en Weë.

**Para encenderlo (falta solo poner las llaves):**
- En el emulador: el dueño pone `ARK_API_KEY`, `BYTEPLUS_ACCESS_KEY_ID` y `BYTEPLUS_SECRET_ACCESS_KEY` en
  `integrada/functions/.env.local`; se reinician los emuladores. Foto, escena y animar se pueden probar de verdad ahí
  (las imágenes viajan incrustadas). El vídeo con activos NO: BytePlus necesita descargar el vídeo por una URL pública, y
  la del emulador es local.
- En get-wee: crear los dos secretos AK/SK, declararlos con `defineSecret`, montarlos en `generateVideo` y
  `witeVerificacion`, añadirlos a `secretos-declarados.test.mjs` y desplegar por el workflow, con autorización.
- La cuenta necesita Advanced Creation Rights (Entry gratis: 50 activos, 3 por minuto; Advanced 1.400 USD/mes).

**Pendiente de comprobar con las llaves reales:** que la firma coincida (la documentación remite al SDK para el orden de
los HMAC), que Seedance edite un vídeo-activo como fuente, y que el retrato del Perfil Weë pase como personaje virtual.

### 2.5 «Ponerte como <tu Perfil Weë>»: WITE como opción en el Weël del Perfil Weë (decisión del dueño, 2026-11-28)

Esta decisión sustituye a otra del mismo día, «WITE por defecto». Al filmar con el Perfil Weë irá **por defecto** el
filtro gratuito de **avatar en vivo**. Funciona con MediaPipe en el dispositivo, se construye aparte en
`poc/avatar-en-vivo` y aún no está en la app. WITE pasa a ser una **opción**. El Weël del Perfil Weë dura lo normal
(30 s, `MAX_WEEL_SEC`); los 15 s solo cuentan si la persona elige transformar.

- **Dónde:** tras elegir el vídeo se va a la descripción, como en cualquier Weël. Bajo el vídeo hay una opción
  discreta: «Ponerte como Jay Reeds · Con IA · cuesta Credits». Al tocarla se abre el paso `components/crear/PonerteComoPerfilWee.tsx`, montado por
  `screens/CreateScreen.tsx`; mientras está abierto no hay botón Publicar.
- **Avatar en vivo:** el enganche está comentado («ENGANCHE · AVATAR EN VIVO») en el `<GrabadorDeWeel>` de
  `CreateScreen`. Ahí se activará por defecto con el Perfil Weë, sin Credits ni IA de pago.
- **Es WITE tal cual:** `witeService.personajes → subirOriginal → cotizar → ejecutar → seguir → decidir`. El personaje
  es el id del Perfil Weë activo, y el servidor tiene que reconocerlo como personaje de la cuenta con referencia visual.
  Ni motor, ni callable, ni Credits nuevos. Etapas y motivos se comparten con la pantalla de WITE (`utils/witeTextos.ts`).
- **Salida:** «Publicar sin transformar», a un toque en todas las fases. Avisa de que se verá la cara real y vuelve a la
  descripción.
- **Modo:** «Solo la cara» por defecto (lo más barato) o «Sustitución completa». El sujeto es `primer_plano`.
- **Precio antes de gastar:** con las dos casillas de consentimiento marcadas (nacen vacías), el servidor cotiza:
  «Hasta N Credits».
  - Sin precio, sin consentimiento o sin saldo no se puede transformar.
  - Sin saldo, lo dice y ofrece «Comprar Credits».
  - La verificación facial de BytePlus aparece si el servidor la pide.
- **Duración:** WITE admite hasta 30 s (ver §2.6). Las salidas de 15 s solo vuelven si el servidor contesta
  `price_pending`, es decir, si Seedance 2.5 se quedara sin tarifa:
  - «Recortar a 15 s»: el recortador del sistema, solo en iOS.
  - «Grabar uno de 15 s»: esa toma baja el tope de la cámara y, al volver, reabre el paso.
  - «Publicar sin transformar».
- **Si falla:** el motor devuelve los Credits. El paso lo dice solo si hubo reserva, y ofrece reintentar o publicar sin
  transformar.
- **Sin WITE en el entorno:** puerta cerrada, sin claves o sin Functions. El paso dice que no está disponible.
- **Una muestra del modo de pruebas** se ve, pero no se puede usar.
- **El resultado aceptado** entra en el Weël con su `assetId`, y se lee «Transformado como Jay Reeds».
- **Textos:** 11 claves `weels.ponerte*` en los 42 idiomas, sin revisión nativa salvo es y en.
- **Pruebas:** `composer.test.mjs` W13–W23 (con W14b y W15b) y `wite.test.mjs` M1–M9.

### 2.6 WITE hasta 30 s: Seedance 2.0 o 2.5 según la duración (aprobado por el dueño, 2026-11-28)

- **Duración:** WITE admite originales de 4 a 30 s (`DURACION_MAXIMA_SEC = 30` en `functions/src/wite/modelo.ts`; en la
  app, `DURACION_MAXIMA_DE_WITE = 30`).
- **Qué modelo, y quién lo decide:** el servidor, con la duración MEDIDA por FFmpeg (`modeloDeEdicionPara`). La app
  nunca lo pide.
  - Hasta 15 s, con el medio segundo de margen: el modelo de `aiSettings/identityTransform.modelo` (Seedance 2.0, el
    más barato por defecto).
  - De más de 15 s a 30 s: **Seedance 2.5**, `dreamina-seedance-2-5-260628`.
- **Lo verificado en la documentación oficial** (ai.byteplus.com/ark/…/docs/seedance-2-5, 2026-11-28):
  - el vídeo de referencia dura de 4 a 30 s y la salida tiene la misma duración (hasta 0,4 s menos);
  - `duration: -1`, `ratio: "adaptive"` y `omni_reference_task_type: "edit"`;
  - mp4/mov de hasta 200 MB, de 24 a 60 fps.
- **Precio:** la tarifa de lista que ya estaba en el catálogo (`SEEDANCE_SPECS`): con vídeo de entrada, 6,4 USD por
  millón de tokens a 480p/720p y 7,0 a 1080p. Pasa por `priceVideoRequest`, sobre la misma petición normalizada que se
  ejecuta. La persona ve «Hasta N Credits» antes de aceptar; se reserva, se cobra lo real y se devuelve si falla.
- **Sin tarifa, falla cerrada:** si el modelo no tuviera tarifa con vídeo de entrada (`tieneTarifaDeEdicion`), WITE
  contesta `price_pending` y no cotiza. Nunca inventa un precio.
- **Solo familia Seedance:** WaveSpeed (dormido) se queda en 15 s, y ni Kling, ni Runway, ni Veo.
- **En el compositor:** con más de 15 s, el paso ya no pide recortar: cotiza el servidor con 2.5.
- **Pendiente:** el canario real de 2.5 en modo edición con un vídeo de más de 15 s, porque el registro del modelo sigue
  en `verified: false`.
- **Pruebas:** `wite.test.mjs` A16, M4 y N1–N5.

## 3. Archivos

Creados:
- `functions/src/wite/modelo.ts`: estados, transiciones, puerta, validación, las 16 etapas con su estado real y la calidad automática.
- `functions/src/wite/personajes.ts`: Character Identity Resolver, con los permisos visual y de voz por separado.
- `functions/src/wite/index.ts`: el orquestador (acciones `personajes`, `cotizar`, `ejecutar`, `cancelar`, `decidir`).
- `functions/test/wite.test.mjs`: 68 comprobaciones, añadidas a `npm test`.
- `services/witeService.ts`, `screens/TransformarIdentidadScreen.tsx`, `constants/transformarIdentidad.ts`.
- `docs/WITE.md` (este archivo).

Modificados:
- `functions/src/creator/video.ts`: rama `data.transformarIdentidad`, como la del lote.
- `functions/src/creator/prompts.ts`: `promptDeSustitucionDeIdentidad`. Solo admite valores cerrados.
- `functions/src/engine/providers/seedance.ts`: **corrección** del modo edit. La documentación de ModelArk exige `ratio: adaptive`; antes se enviaba `16:9` y BytePlus habría rechazado la tarea.
- `functions/src/content/index.ts`: `anotarOrigenDelDerivado`. Solo enlaza material de la misma cuenta.
- `functions/src/cuenta/borrado.ts`: eliminar la cuenta borra también `identityTransformJobs`.
- `firestore.rules`: `identityTransformJobs` se lee solo desde la cuenta dueña y nunca se escribe desde la app.
- `storage.rules`: carpeta `identity-sources`.
- `navigation/MainStackNavigator.tsx` y `App.tsx`: ruta `TransformarIdentidad`, en la web `/weels/transformar`.
- `screens/CreateScreen.tsx`: entrada en el compositor de Weëls, oculta por el flag.
- `i18n/textos/*/weels.ts` (42 idiomas, 67 claves `wite*`, sin revisión nativa salvo es y en) e `i18n/huella.json`.
- `functions/package.json`: la suite nueva dentro de `npm test`.

## 4. BytePlus: lo verificado documentalmente

Fuentes: [Create a video generation task](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/create-video-generation-task-api),
[Portrait assets guide](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/seedance-portrait-asset-guide),
[Upload real-person portrait assets](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/upload-real-person-portrait-assets),
[Model pricing](https://ai.byteplus.com/ark/region:ap-southeast-1/docs/model-pricing).

| Pregunta | Seedance 2.5 (`dreamina-seedance-2-5-260628`) | Seedance 2.0 / fast / mini |
|---|---|---|
| ¿Acepta vídeo original? | Sí, `reference_video` hasta 10 clips de 2–30 s cada uno (4–30 s para editar), 30 s en total, mp4/mov, ≤ 200 MB, 24–60 fps | Sí, hasta 3 clips de 2–15 s, 15 s en total |
| ¿Imagen de referencia del personaje? | Sí, hasta 30 `reference_image` | Sí, hasta 9 |
| ¿Editar un vídeo dado? | Sí, `omni_reference_task_type: "edit"`: «edita lo visual o el audio de un vídeo original»; exige `ratio: adaptive` y `duration: -1` | Documentado para la serie; en Weë figura como «no verificado» |
| ¿Sustituye el cuerpo entero por el de una imagen? | **No documentado.** Los ejemplos oficiales son cambios locales (colores, quitar personas, proporción) | Igual |
| ¿Conserva actuación, escenario y a los demás? | **No documentado** como garantía; «lo no mencionado no cambia» aparece en la guía de prompts | Igual |
| ¿Identidad estable entre fotogramas? | No documentado | No documentado |
| ¿Varias personas? | No documentado; un ejemplo pide quitar a todos menos al protagonista | Igual |
| ¿Audio? | `generate_audio` (genera sonido sincronizado); admite `reference_audio`. **No dice** si conserva el audio original al editar | Igual |
| ¿Lip sync / voz? | No se nombra ninguna función | No |
| ¿API oficial? | Sí, ModelArk, solo con API Key; tarea asíncrona; `callback_url` con 3 reintentos | Sí |
| ¿Habilitado en nuestra cuenta? | **No comprobado desde aquí**: las claves no se leen desde Claude y no hay autorización de gasto | Igual |
| **Rostros reales** | **Rechaza** imágenes y vídeos de referencia con caras reales, salvo que sean activos de persona real autorizados (`asset://<id>`) | Igual |

**El bloqueo principal.** Una grabación de una persona real contiene una cara real, y ModelArk la rechaza como
referencia. La única vía documentada es el **activo de persona real autorizado**:

1. La cuenta de Weë hace la verificación de empresa.
2. Crea un grupo de activos y genera un código QR.
3. La persona **escanea el código con su propia cuenta de BytePlus** y pasa la verificación de persona real.
4. Se suben sus materiales; se comprueba que la cara coincide.
5. Weë acepta el activo en la consola y el activo queda `Active`.

La documentación no ofrece ninguna API para hacer este trámite en nombre de los usuarios de una plataforma. Mientras eso
no cambie, la transformación de grabaciones reales queda **BLOCKED** en el proveedor. La única salida es tramitarlo con
BytePlus como empresa (ver el expediente de proveedores).

La imagen del personaje también puede activar la moderación de caras si es fotorrealista. Solo se confía en las salidas
del propio ModelArk de la misma cuenta durante 30 días, por ejemplo una cara hecha con Seedream 5.0. Los retratos de Weë
salen de Gemini.

**Costes.** Precio por millón de tokens con vídeo de entrada, 480p/720p:

| Modelo | USD por millón de tokens |
|---|---|
| Seedance 2.5 | 6,40 |
| Seedance 2.0 | 4,30 |
| 2.0 fast | 3,30 |
| 2.0 mini | 2,10 |

Los tokens se calculan como (s de entrada + s de salida) × ancho × alto × fps / 1024. Hay un mínimo de tokens cuando se
manda vídeo (el valor está en hojas externas) y solo se cobran las tareas que terminan bien.

Weë cotiza con su tarifa oficial ya existente (`aiPricing.ts`) y la regla R22: con vídeo de entrada se cobra el techo del
modelo, que en 2.5 son 30 s de entrada y 30 s de salida. Para un Weël de 8 s esto **sobreestima**, y hoy se liquida el
importe reservado, no el consumo real (`usage.completion_tokens`). Ajustarlo es una decisión del dueño (C-05 / DX-04).

**No se hizo ninguna llamada real a BytePlus.** No se leen claves, no hay autorización de gasto y existe la restricción
de caras reales. No hay costes observados.

## 5. Las 16 etapas: qué hace cada una hoy

Fuente única: `ETAPAS_DE_WITE` en `functions/src/wite/modelo.ts`.

| Etapa | Estado | Qué la hace o qué le falta |
|---|---|---|
| Media Ingestion | operativa | Original en Storage y su ficha en Content Core |
| Video Analysis | operativa | Tipo y tamaño reales del archivo; la duración la declara el cliente y se acota |
| Subject Detection | **bloqueada** | Sin modelo integrado: la persona elige la posición del protagonista |
| Subject Tracking | en proveedor | Dentro de la edición de Seedance, sin medida propia |
| Video Segmentation | **bloqueada** | Sin modelo integrado |
| Motion Extraction | en proveedor | Implícita en la edición |
| Character Identity Resolver | operativa | Perfil Weë de la cuenta y su retrato |
| Character Renderer | en proveedor | Seedance 2.5 edit con @imagen1 |
| Environmental Integration | en proveedor | Según la instrucción; sin verificar |
| Temporal Consistency | en proveedor | Sin medida propia |
| Audio Identity Engine | **bloqueada** | No hay voz por personaje; ElevenLabs en Weë solo hace TTS |
| Lip Sync | **bloqueada** | Ningún adaptador lo ofrece |
| Compositing | en proveedor | La edición devuelve el vídeo compuesto |
| Quality Engine | operativa (mínima) | Hay vídeo, hay ficha, no es muestra, la duración coincide; además revisión humana obligatoria |
| Rendering | en proveedor | ModelArk; Weë lo guarda en su Storage |
| Asset Registration | operativa | `sourceAssetIds = [original]`, `jobId`, `metadata.sintetico` |

Los estados TRACKING, AUDIO_PROCESSING, COMPOSITING y RENDERING existen en el contrato, pero **no se pintan**: no hay
ningún trabajo separado que corresponda a ellos. Así no se simula progreso.

## 6. Seguridad, consentimiento y procedencia

- **Personajes:** solo los Perfiles Weë de la propia cuenta, comprobados con `cuentaDeIdentidadLeida`. Weë no tiene modelo de cesión o licencia de personajes, así que los personajes de otros creadores **no se listan ni se aceptan**.
- **Permisos:** el visual exige un retrato en el Storage de la cuenta. La voz es `no_disponible` para todos y la petición con «voz del personaje» se rechaza con su motivo.
- **Consentimiento:** dos afirmaciones obligatorias, registradas en el trabajo con su fecha: «soy la persona transformada» y «los demás no deben cambiar». No sustituyen la verificación de persona real que exige BytePlus.
- **Original:** se conserva intacto. El resultado es otro material, enlazado al original.
- **Publicación:** nunca automática. Sigue este orden:
  1. La persona acepta el resultado (`decidir`).
  2. Se abre el compositor de Weëls con el vídeo puesto.
  3. La persona publica desde ahí.
- **Muestras del modo demo:** se ven, pero no se pueden aceptar.
- **Pendiente:** no hay etiqueta de contenido sintético en la publicación que el servidor obligue a poner. `aiTools` lo escribe el cliente y las reglas no lo protegen; el material sí queda marcado. Hace falta decidir una etiqueta visible obligatoria como la de «Personaje Weë».

## 7. Asíncrono, reintentos y dinero

- **Asíncrono para la persona:** el progreso llega por el trabajo y la app no espera una respuesta para pintarlo.
- **No asíncrono en el servidor:** la edición corre dentro de `generateVideo` (25 min), con el sondeo de siempre. El único camino de aceptación asíncrona de Weë es el Core Runtime, y llevar allí una tercera capacidad exige autorización explícita (regla 10).
- **Idempotencia:**
  - `requestId` → `wite_<requestId>` (trabajo).
  - `wite-<requestId>` (Credit Engine y proveedor).
  - `asset_wite_src_<…>` (original).
  - Repetir una petición nunca crea un segundo trabajo ni un segundo cobro.
- **Fallos:** la puerta del vídeo devuelve la reserva si falla el proveedor o el motor (`refundCredits`). Un trabajo sin desenlace pasado el plazo de la puerta se cierra como `abandoned` cuando se vuelve a pedir; el dinero lo resuelve la regla existente de reservas colgadas.
- **Cancelar:** solo antes de llegar al proveedor (QUEUED o ANALYZING). Después se dice que no se puede.
- **Límites:** el cupo diario de vídeo de siempre (`limits.video`).

## 8. Activación (nada está activado)

1. Desplegar las reglas de Firestore y de Storage y `generateVideo`. Producción solo con confirmación explícita del dueño.
2. Resolver con BytePlus el acceso a activos de persona real para usuarios de la plataforma. **Sin esto, la transformación de grabaciones reales no funciona.**
3. `aiSettings/global.videoHabilitado = true` (interruptor del vídeo existente).
4. `aiSettings/identityTransform = { abierto: true, cuentas: ['<uid de prueba>'] }`.
5. `TRANSFORMAR_IDENTIDAD_EN_WEELS = true`, para que se vea la entrada en el compositor.
6. Una tarea real canario con un vídeo propio autorizado, midiendo `providerCost` en `aiGenerations`.

### 8.1 Caras reales: el activo de persona real autorizado (preparado 2026-11-26)

El dueño autorizó usar su cara real (2026-11-26). Eso no desbloquea BytePlus: el filtro lo aplica ModelArk y solo lo
levanta su propio trámite. Pasos:

1. **En la cuenta de empresa de BytePlus.** Requiere verificación de empresa o de persona real. Ruta: Model Playground → *My assets* → *Real-human* → *Add real-human assets* → crear un grupo, fijar la validez de la autorización y aceptar las reglas → generar el QR.
2. **La persona (el dueño)** escanea el QR con **su** cuenta de BytePlus, acepta las reglas de datos faciales y pasa la verificación de persona real.
3. **Se sube a ese grupo el MISMO vídeo** que se subió a Weëls. BytePlus comprueba que la cara coincide. La cuenta de empresa acepta el activo y queda `Active`; se anota su `asset://<id>`.
4. **En Firestore**, `aiSettings/identityTransform`:
   ```
   { abierto: true, cuentas: ['<uid>'], modelo: 'SEEDANCE_2_0_MINI',
     activosDePersonaReal: { '<uid>': { '<nombre del archivo en users/<uid>/identity-sources/>': 'asset://<id>' } } }
   ```
5. **WITE manda ese `asset://` como @video1** en lugar de la URL de Weë.
   - La puerta del vídeo solo lo acepta si se lo pasa WITE por dentro, para esa cuenta y ese archivo. La app no puede.
   - El original de Weë se sigue conservando, y el audio se restaura desde él.
   - El activo usado queda registrado en `consentimiento.activoDePersonaReal` del trabajo.

**Límite:** cada vídeo nuevo exige subirlo otra vez al grupo de activos, a mano, en la consola. Sirve para el canario del
dueño, no para usuarios. Para ellos hace falta que BytePlus ofrezca una vía empresarial o una API. La imagen del personaje
puede activar también la moderación si es fotorrealista: si pasa, se genera con Seedream en la misma cuenta, cuyas salidas
son de confianza durante 30 días.

## 9. Estado final

| Funcionalidad | Estado |
|---|---|
| Interfaz en Weëls (subir, personaje, sujeto, ajustes, audio, precio, consentimiento, progreso, revisión, publicar a mano) | IMPLEMENTED BUT NOT VERIFIED (maqueta vista a 320, 390 y 1440 px sin sesión; flujo con datos no recorrido porque los emuladores siguen en la IP antigua) |
| Subida del original y conservación | IMPLEMENTED BUT NOT VERIFIED (reglas sin desplegar) |
| Character Identity Resolver (propios) y permisos visual/voz separados | IMPLEMENTED AND VERIFIED (pruebas) |
| Personajes compartidos o de otros creadores | NOT IMPLEMENTED (no existe modelo de cesión en Weë) |
| Selección del protagonista | PARTIALLY IMPLEMENTED (elección manual por posición; sin detección) |
| Trabajo, estados, idempotencia, cancelación, decisión | IMPLEMENTED AND VERIFIED (pruebas con Firestore de mentira) |
| Cotización y reserva/liquidación de Credits | IMPLEMENTED BUT NOT VERIFIED (reutiliza el Credit Engine y la tarifa oficial; se liquida lo reservado, no el consumo real) |
| Transformación real con Seedance edit | BLOCKED (rostros reales: hace falta el activo autorizado; sin llamada real ni gasto autorizado) |
| Corrección `ratio: adaptive` en Seedance edit | IMPLEMENTED AND VERIFIED (pruebas) |
| Audio original | IMPLEMENTED BUT NOT VERIFIED (la documentación no dice si la edición lo conserva) |
| Voz del personaje y lip sync | BLOCKED (sin perfiles de voz, sin conversión de voz, sin lip sync) |
| Detección, tracking y segmentación propios | BLOCKED (sin modelos integrados) |
| Calidad automática | PARTIALLY IMPLEMENTED (comprobaciones básicas y revisión humana) |
| Linaje y procedencia en Content Core | IMPLEMENTED BUT NOT VERIFIED |
| Etiqueta sintética obligatoria en la publicación | NOT IMPLEMENTED (decisión pendiente) |
| Notificación al terminar | NOT IMPLEMENTED (no existe aviso de trabajos en Weë) |
| Webhook asíncrono | NOT IMPLEMENTED (regla 10) |
| Vídeos de referencia de prueba (15 escenarios) | NOT IMPLEMENTED (necesitan tareas reales y personas que consientan) |

**No está listo para producción.** Las dependencias críticas son el acceso a activos de persona real en BytePlus, el gasto
autorizado para el canario, el despliegue de reglas y función, y la decisión sobre la etiqueta sintética.
