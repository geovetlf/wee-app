# PRIV-07A · Que nadie pueda unir un Perfil Weë con su Perfil Real

Decisión del dueño, 2026-11-27. Corrige el bloqueante P0-2 de la auditoría UX (QA-02, `_auditoria-ux-2026-11-27/12-qa/INFORME.md`).

La garantía de producto es esta: otras personas, con sesión o sin ella, no pueden descubrir ni reconstruir que un Perfil Weë y un Perfil Real son de la misma cuenta. La regla está en la memoria `wee-modelo-social-dos-identidades`. El dueño sí lo sabe, y el servidor también.

Lo que impide hoy esa garantía es estructural. El primer Perfil Weë de cada cuenta se llama `hidi_<uid de la cuenta>` (`utils/econtactModel.ts`, `identidadWeeDe`). Ese id aparece en `users`, `publicProfiles`, `posts.userId`, comentarios, votos, follows, ËContact, conversaciones, avisos y rutas de Storage. Basta quitarle el prefijo para llegar al Perfil Real. Los alter egos creados desde la F4 (`crearAlterEgo`) ya nacen opacos: `users/ent_…`, sin vínculo con la cuenta. Quién es su dueño lo dice `entities/{ent}.ownerAccountId`, y esa colección solo la lee el dueño.

## 1. Lo que ya está cerrado en código (sin migración; se publica con reglas y hosting)

| Camino | Cambio | Archivo |
|---|---|---|
| Votos legibles por cualquiera; el voto lo emite la cuenta también desde el alter ego | `get` solo del propio voto. Si el voto no existe, solo se puede pedir el id que escribiría esta sesión, así que nadie puede sondear si otra persona votó. `list` solo de las propias identidades | `firestore.rules` (`leoMiVoto`, `listoMisVotos`) |
| Votos de comentarios, ídem | Lo mismo, con el prefijo `comment_` | `firestore.rules` |
| `likes` legibles y pestaña «Me gusta» en el perfil ajeno | Mismas reglas. El perfil ajeno ya no los lee ni tiene esa pestaña | `firestore.rules`, `screens/UserProfileScreen.tsx` |
| Avatar y portada de un Perfil Weë subidos a `images/profile/<cuenta>/` | Ahora se suben a la carpeta de la cara activa | `screens/ProfileScreen.tsx` |
| Imagen de un comentario del alter ego en `images/comments/<cuenta>/` | Ahora va a la carpeta de la cara | `hooks/useComentarios.ts` |
| Resultado de Weë AI publicado por un alter ego con su URL `users/<cuenta>/ai-generations/…` | Se vuelve a subir a `images\|videos/posts/<cara>/`. Si no se puede, no se publica con esa cara | `hooks/useCrearPublicacion.ts`, `utils/medioDeLaCara.ts` |
| Material de «Mis creaciones» adjuntado en el compositor por un alter ego | Igual: se vuelve a subir a la carpeta de la cara | `screens/CreateScreen.tsx` |

La regla de un voto por persona no cambia: la escritura sigue siendo `votes/<cuenta>_<publicación>`.

Lo vigila `functions/test/privacidad-priv07a.test.mjs` (en la cadena). Las reglas se ejecutan contra el emulador en `functions/test/privacidad-priv07a-rules.emulator.mjs`.

## 2. Lo que exige la migración

Mientras exista `hidi_<cuenta>`, la cara heredada se puede unir con la cuenta en una sola lectura. Esto no lo arregla ninguna regla, porque el id es el dato.

**Diseño.** La cara heredada se convierte en un alter ego opaco y usa como id el de SU entidad, `ent_…`. Esa entidad ya existe, o se asegura con `asegurarCaraWeeEnWee`.

- `users/hidi_<c>` pasa a `users/ent_…`, con `uid` y `entityId` iguales al nuevo id y sin `linkedAccountId`, email, saldo ni nada de la cuenta (`perfilOpaco`).
- La entidad cambia `profileRef.uid` a `ent_…`. `accounts/{c}.identidadesWee` añade `ent_…`. El Perfil Real pierde `linkedAccountId`.
- Todo documento que nombraba `hidi_<c>` pasa a nombrar `ent_…`: ids, valores, claves de mapas y rutas codificadas. Esto incluye `posts`, `comments`, `follows`, `econtacts` (con la pareja reordenada), `conversations` (con `participants` y `participantsData`), `messages`, `notifications`, `members` de comunidades, `blockedUsers` de otras personas, `characterAutonomy`/`Memories`/`Encargos`, `reports`, `pageFollows` y `boostCampaigns`.
- Votos: el voto heredado de la cara pasa a la cuenta. Si la cuenta ya había votado esa publicación, el de la cara se descarta y se descuenta su contador.
- Storage: los objetos de las carpetas de la cara se copian a las de `ent_…`. La copia conserva el token, así que la URL reescrita sigue funcionando. Los medios de la carpeta de la CUENTA que firmaba la cara también se copian a su carpeta pública: fotos subidas antes del arreglo y resultados de Weë AI. Esa reubicación se hace igual para los alter egos que ya eran opacos.
- La correspondencia `hidi_<c>` ↔ `ent_…` queda solo en `identityMigrations/{c}`, que no lee ningún cliente (`firestore.rules`). Se guarda junto con el respaldo de cada documento original.

**Código preparado, NO ejecutado:**

- `scripts/alter-ego-opaco-plan.mjs`: lo que decide. Es puro y está probado.
- `scripts/migrar-alter-ego-opaco.mjs`: el ejecutor. Por defecto solo simula. Para escribir pide `--ejecutar --confirmo-autorizacion`, y fuera de `demo-*` además `--confirmo-produccion`. No tiene proyecto por defecto y solo muestra recuentos.

## 3. Orden de despliegue

Cada paso necesita la autorización del dueño. Nada se publica desde el portátil: va por el workflow.

0. **Reglas y web de la sección 1.** Esto ya cierra votos y «me gusta» y deja de crear URLs con la cuenta. No depende de nada.
1. **Cerrar la creación de `hidi_` desde el cliente** (recomendado). En `firestore.rules`, `match /users`, `allow create`, se quita la segunda rama, la que permite `uid == "hidi_" + request.auth.uid`. El cliente actual ya no la usa: el Perfil Weë lo crea `crearAlterEgo` (opaco). Las apps nativas nunca se publicaron. Hay que adaptar las suites de emulador que la siembran por el cliente (`alter-egos-rules` 29, `fronteras-rules` F20, `integridad-11x4a` 22) para que siembren con Admin. Sin este paso, cada cara heredada nueva alarga la migración.
2. **Simulación en el emulador.** Se siembran caras heredadas, votos, ËContact, conversaciones y medios. Luego `node scripts/migrar-alter-ego-opaco.mjs --project demo-… --todas`, después lo mismo con `--ejecutar --confirmo-autorizacion`, y por último `--revertir`. Todo dentro de `firebase emulators:exec --only firestore,storage --project demo-…`.
3. **Simulación en producción**, sin escribir: `--project get-wee --todas`. Da los recuentos por cuenta, sin ids.
4. **Canario:** una cuenta de prueba del dueño, con las tres banderas. Después se comprueban en la web su selector de caras, su perfil, sus publicaciones, su WeeTalk y su ËContact.
5. **Todas** (`--todas`), en una ventana de baja actividad. Si alguna cuenta sale con `verificacion-fallida`, se revierte esa cuenta y se mira.
6. **A los 14 días, si todo sigue bien:** `--retirar-antiguos --cuenta <c>` borra los objetos viejos de Storage.
7. **Limpieza de reglas**, cuando no quede ninguna cara heredada: retirar `identidadWeeHeredadaDe` y las ramas `hidi_` de votos, `likes`, `follows` y Storage. Es otra revisión y necesita otra autorización.
8. **Cierre de `users`** (fase 2, `ops/despliegue/cierre-users.mjs`, condiciones en `ops/produccion.json` → `cierreDeUsers`). Es independiente y complementario. Lo que cierra es el resto de campos de cuenta (email, saldo, país) en el documento público.

## 4. Vuelta atrás

- **Por cuenta**, en cualquier momento antes del paso 6: `node scripts/migrar-alter-ego-opaco.mjs --project <p> --revertir --cuenta <c> --confirmo-autorizacion [--confirmo-produccion]`. Restaura cada documento original desde `identityMigrations/{c}/respaldo`, borra los destinos nuevos, devuelve los contadores de los votos descartados y quita `ent_…` de `identidadesWee`. Los objetos viejos de Storage siguen en su sitio hasta el paso 6. Las copias nuevas quedan sin referencias y no hacen daño.
- **Después del paso 6**, la vuelta atrás de Storage ya no es posible: por eso se esperan 14 días.
- **Reglas y web (paso 0):** se vuelve a publicar la versión anterior por el workflow. Los datos no cambian.

## 5. Lo que queda abierto (no lo cierra esta migración)

- **Encargos del personaje autónomo** (`functions/src/personajes/encargos.ts`). El medio se genera en `users/<cuenta>/ai-generations` y se publica tal cual como el alter ego. La puerta `aiSettings/autonomia.abierta` está CERRADA, así que hoy no está activo. Antes de abrirla, `publicarComoPersonaje` tiene que copiar el medio a `images|videos/posts/<perfilId>/`. Es un cambio en el servidor y necesita despliegue.
- **Comunidades heredadas.** Llevan `createdBy` con la cuenta en el documento público. Hay que moverlo a `communities/{id}/private/propiedad`, que ya lee `reclamarComunidad`.
- **Miembros de una cuenta** (`accounts/{c}`, `entities` con `esMiembroActivoDe`). Un futuro coadministrador de una Página podría leer `identidadesWee`. Hoy no hay miembros ajenos, pero antes de abrir equipos hay que cambiarlo.
- **Correlación por comportamiento** (horas, estilo, grafo de follows). No es un fallo de datos y queda fuera del alcance técnico.
