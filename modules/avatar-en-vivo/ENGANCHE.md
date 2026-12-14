# Enganche del avatar en vivo en el compositor de Weëls (pieza 6)

Cuando esta rama se integre con el grabador del PR #50 (`components/crear/GrabadorDeWeel.tsx`, montado en
`screens/CreateScreen.tsx` bajo `{isWeel && <GrabadorDeWeel … />}`), el avatar se activa con un cambio de unas líneas
en `CreateScreen`. `GrabadorDeWeel` no se toca.

## Lo que aporta esta rama

- `components/crear/GrabadorConAvatar.tsx` — mismas props que `GrabadorDeWeelProps` más `avatar` e `imagenAvatar`; exporta
  también `puedeGrabarConAvatar()` (= `avatarEnVivoDisponible()`: módulo nativo + OpenGL ES 3 + cámara + H.264).
  Tope: `min(maxSegundos ?? 30, 30)`.
- `hooks/useAvatarPreparado.ts` — `useAvatarPreparado(url)` → `{ avatar, estado }`. Calcula el formato en el teléfono
  la primera vez y lo cachea (memoria + AsyncStorage `avatarPreparado:v1:<url>`). Nunca lanza.
- Textos: módulo `avatarLive` (`t('avatarLive.…')`), en los 16 idiomas.

## El diff mínimo en `CreateScreen`

La URL del avatar del Perfil Weë ya está a mano: `const { userProfile, activeProfileType } = useUserProfile();`
(`contexts/UserProfileContext`). Con el Perfil Weë activo, `userProfile` ES el perfil Weë (`weeProfile`), y su imagen es
`userProfile.aiAvatarPortraitUrl` (la misma que usa `AiAvatarScreen` y WITE; si no hay, `userProfile.photoURL`).
`caraWee` ya existe en `CreateScreen` (`isWeel && activeProfileType === 'hidi' && !!userProfile?.uid`).

```tsx
import GrabadorConAvatar, { puedeGrabarConAvatar } from '../components/crear/GrabadorConAvatar';
import { useAvatarPreparado } from '../hooks/useAvatarPreparado';

// junto a `caraWee`:
const imagenAvatarWee = caraWee ? (userProfile?.aiAvatarPortraitUrl ?? userProfile?.photoURL ?? null) : null;
const conAvatar = caraWee && !!imagenAvatarWee && puedeGrabarConAvatar() && topeDelGrabador === undefined;
const { avatar: avatarWee } = useAvatarPreparado(conAvatar ? imagenAvatarWee : null);

// donde hoy se monta <GrabadorDeWeel …>:
{isWeel && (conAvatar ? (
  <GrabadorConAvatar
    visible={grabadorAbierto}
    maxSegundos={30}
    avatar={avatarWee}
    imagenAvatar={imagenAvatarWee}
    {/* mismos onCerrar / onListo / onFallo que el GrabadorDeWeel de al lado */}
  />
) : (
  <GrabadorDeWeel … />   // sin cambios
))}
```

Reglas del enganche:

1. **Por defecto con el Perfil Weë**: `caraWee` + avatar + `puedeGrabarConAvatar()`. En la web, con el Perfil Real o
   sin módulo nativo se queda el `GrabadorDeWeel` de siempre.
2. **WITE sigue aparte** (IA + Credits, tope de 15 s): «Grabar uno de 15 s» del paso de WITE pone
   `topeDelGrabador = DURACION_SIN_MODELO_LARGO`; con `topeDelGrabador !== undefined` se monta el grabador normal
   (`conAvatar` es false), porque ahí la persona va a transformarse con WITE, no a llevar el avatar encima.
3. Los `onCerrar` / `onListo` / `onFallo` son los mismos: el vídeo vuelve como `uri` local MP4 + segundos y entra por
   `ponerVideoDelWeel(uri, segundos)`.
4. Sustituye el comentario «ENGANCHE · AVATAR EN VIVO» que hoy hay sobre `<GrabadorDeWeel>` en `CreateScreen`.
5. `useAvatarPreparado` es un hook: va junto a los demás de `CreateScreen`, no dentro del `&&`.

## Qué falta

- **Guardar el formato con el Perfil Weë.** Hoy `useAvatarPreparado` detecta y calcula la primera vez que se abre la
  cámara (provisional, con caché local por URL). La decisión pendiente es dónde se calcula y guarda al crear el Perfil
  Weë (PLANO § 3: ~40 KB de JSON junto al perfil, solo datos de la imagen). Cuando esté guardado, el hook se reduce a
  leerlo y valida con `validarAvatarPreparado`.
- **Web**: `AvatarEnVivoView.web.tsx` devuelve `null` y `puedeGrabarConAvatar()` es false; la web sigue con su grabador.
- **iOS**: lado Swift sin compilar ni probar (sin Mac).
- Si el avatar no está listo o no valida, el grabador abre la cámara sin filtro (la vista lo hace sola); el selector
  «Avatar / Solo cara / Sin filtro» sigue disponible.

## Aplicado en la rama de prueba

En `feat/avatar-en-vivo-nativo` NO existe el PR #50 (`GrabadorDeWeel`, WITE ni `topeDelGrabador`), así que el enganche se
aplicó sobre lo que sí hay: el botón «Cámara» del compositor (`screens/CreateScreen.tsx`).

- **Cuándo**: `presetKind === 'weel'` + `activeProfileType === 'hidi'` + `puedeGrabarConAvatar()` + imagen de avatar
  (`aiAvatarPortraitUrl ?? photoURL`). Entonces `abrirCamara` abre `GrabadorConAvatar`; en cualquier otro caso (web, Perfil
  Real, sin módulo, sin imagen) llama a `takePhoto`, la cámara de siempre. `useAvatarPreparado` va con los demás hooks.
- **Vídeo**: `onListo(uri, segundos)` → `adjuntarVideoGrabado`, que aplica las mismas reglas que un vídeo de la galería
  (sin encuesta, sin otros adjuntos, tope `maxVideoDurationSeconds`) y lo adjunta como `type: 'video'`; `handlePublish` lo
  marca `isWeel`. El grabador recibe `maxSegundos={maxVideoDurationSeconds}` (15 s hoy) para que nada se grabe y luego se
  rechace; el módulo admite hasta 30 s.
- **Salida secundaria**: `GrabadorConAvatar` tiene la prop opcional `onCamaraNormal` («Usar la cámara normal», solo se pinta
  si viene); en `CreateScreen` cierra el grabador y lanza `takePhoto`.
- **Pantalla de prueba**: `PruebaAvatarEnVivoScreen` guarda el vídeo en la galería (`expo-media-library`) y lo comparte
  (`expo-sharing`).

Diferencias con el PR #50: allí el grabador es un modal propio (`GrabadorDeWeel`) que se monta bajo `{isWeel && …}` y hay un
`topeDelGrabador` para WITE; aquí la «Cámara» del compositor solo hacía fotos con `launchCameraAsync`, así que el grabador con
avatar es el primer camino de vídeo con cámara y la salida «cámara normal» abre esa cámara de fotos. Al integrar con el
PR #50, la prop `onCamaraNormal` debe abrir `GrabadorDeWeel` y WITE debe seguir con su tope aparte.

## Decisión del dueño (2026-11-29): el avatar es SOLO el del propio Perfil Weë

- La fuente la decide `fuenteDelAvatar` (`utils/avatarEnVivoFuente.ts`, función pura con pruebas en
  `__tests__/fuente-avatar.test.mjs`): solo hay avatar en un Weël, con el Perfil Weë activo, con el módulo disponible y
  con imagen de ESE perfil (`aiAvatarPortraitUrl`, si no `photoURL`). Nada de galería ni del Perfil Real.
- Perfil Weë sin imagen: al tocar Cámara en un Weël, aviso (`avatarLive.noPhotoTitle/noPhotoBody`) y cámara normal.
  En cualquier otro caso, cámara normal como siempre.
- «Elegir foto de la galería» vive solo en `PruebaAvatarEnVivoScreen` (existe únicamente con PRUEBA_AVATAR);
  `GrabadorConAvatar` no ofrece galería. Una prueba estática lo vigila.
- Marca: el Weël grabado con el avatar se publica con `conAvatar: true` (campo opcional de `Post`, puesto solo por
  `handlePublish` cuando el vídeo vino del grabador con avatar). `PostCard` muestra el chip discreto `avatarLive.withAvatar`.
- `firestore.rules` (posts): en create, `conAvatar` debe ser bool si viene; en update, el autor no puede tocarlo
  (se añadió a las claves vetadas) y los demás solo actualizan contadores. NO desplegadas: pendientes de desplegar.
