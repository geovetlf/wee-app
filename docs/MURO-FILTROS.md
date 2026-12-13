# Las pestañas del Home y «Sugerencias para ti»

Decisión del dueño del 2026-11-29: **cabezal A con ËContacts/ẄContacts**. Revoca la decisión de las cuatro columnas del cabezal (2026-11-15/16).

## Qué se ve

### El cabezal (móvil)
- La fila mide 52 pt: tu cara a la izquierda (abre el ☰), el logo centrado, y a la derecha la lupa y la campana.
- Debajo van las pestañas, de 44 pt.
- Al bajar el muro, la fila sube y quedan solo las pestañas fijas (96 → 44 pt). Al subir, vuelve.
- El gesto es el mismo que aparta la barra inferior (`useScrollDeBarra` → `ScrollContext.isScrollingDown`).

### Las pestañas
Componente: `components/inicio/PestanasDeInicio.tsx`. Son tres pestañas de verdad: filtran **el mismo muro** y nunca sacan de la pantalla, así que la pestaña puesta se ve siempre.

| Pestaña | Perfil Real | Perfil Weë | Qué enseña |
|---|---|---|---|
| 1 | Para ti | Para ti | el muro general (`getMuroGeneralPaginado`) |
| 2 | **ËContacts** | **ẄContacts** | publicaciones de los contactos de la cara puesta |
| 3 | Comunidades | Comunidades | publicaciones de las comunidades de la cara puesta |

ËContacts y ẄContacts son marca y no se traducen. El nombre sale de `useIdentidadActiva().nombrePlural`.

### Escritorio
- No hay cabezal: la barra lateral ya es el menú y lleva el logo y tu cara.
- Las pestañas sí se pintan, con la campana al final de la banda.

### Lo que cambió de sitio
- **Weëls:** sale de las pestañas. Tiene la pestaña de la barra inferior y una fila de portadas intercalada en «Para ti».
- **Explorar:** sale de las pestañas, porque es la lupa.
- **Explorador de comunidades:** su puerta va arriba de la pestaña «Comunidades» y en su estado vacío.

## La consulta de contactos y comunidades, y por qué escala

El código está en `utils/muroPorLotes.ts` (puro) y en `postsService.getMuroDeListaPaginado` (`services/firestoreService.ts`).

1. **La lista sale de la cara puesta y de nadie más:**
   - contactos: `econtactService.misContactos(identidad)`, las relaciones aceptadas donde participa esa identidad (`econtacts.users array-contains`);
   - comunidades: `joinedCommunities` del perfil de esa cara.
2. **Partición en lotes.** La lista se parte en lotes de 30, el máximo de un `in` de Firestore. Cada lote es una consulta `posts where userId|communityId in lote orderBy createdAt desc limit 20`, con **su propio cursor**.
3. **Fusión.**
   - Las tandas se juntan de más nuevo a más viejo y se toman 20.
   - El cursor de cada lote avanza solo hasta lo consumido de ese lote: lo pedido y no enseñado vuelve en la página siguiente. Nada se pierde ni se repite.
4. **Coste acotado.** Cada página cuesta como mucho `lotes × 20` lecturas, con `LOTES_MAXIMOS = 10` (300 autores o comunidades por página), sea cual sea el tamaño de Weë.
   - No hay fan-out en la escritura (ninguna copia por seguidor) ni lecturas que crezcan con el número de usuarios.
   - Con 10 M de personas, el coste por página depende solo de la agenda de quien lee.
5. **Más de 300 contactos:**
   - la página usa los 300 primeros de la lista;
   - **línea siguiente prevista, no hecha:** una línea de tiempo materializada por identidad (`timelines/{identidad}/items`), escrita por una Cloud Function al publicar, solo para las identidades con agendas grandes. Hasta medir el uso real no se añade, porque multiplica las escrituras.

### Índices
- `posts (userId ASC, createdAt DESC)` y `posts (communityId ASC, createdAt DESC)`: ya estaban.
- `users (profileType ASC, joinedCommunities CONTAINS)` y `users (profileType ASC, createdAt DESC)`: nuevos, para las candidatas de las sugerencias.

### Reglas
- **`econtacts`:** solo se lee si participa una de las caras de **tu** cuenta (`participo()`).
  - Nadie puede leer la agenda de la cara de otra persona.
  - Las reglas no saben qué cara tienes **puesta**: la sesión es de la cuenta. Por eso la separación entre tus dos caras la garantiza el cliente, y la vigila `functions/test/sugerencias-privacidad.test.mjs`: las consultas del muro y de las sugerencias se hacen siempre con la identidad activa y nunca con la cuenta.
- **`sugerenciasDescartadas/{cara}__{objetivo}`:**
  - solo lo lee y lo escribe una cara de tu cuenta;
  - el id es el par;
  - campos cerrados: `identidad`, `objetivo`, `hasta`, `creadoEn`.

## Fila de Weëls y «Sugerencias para ti» dentro del muro

`utils/intercalarMuro.ts`, solo en «Para ti»:

- **Fila de Weëls:** cada ~10 publicaciones.
  - Son portadas fijas (`components/inicio/FilaDeWeels.tsx`): no se monta ningún vídeo hasta abrir el visor, así que no gasta datos ni batería al pasar.
- **«Sugerencias para ti»:** cada ~15 publicaciones, como mucho 2 por sesión y nunca en el primer pantallazo (`components/inicio/CarruselDeSugerencias.tsx`).
- **Separación:** ningún bloque va pegado a un titular de los motores. Entre un bloque y un titular, y entre dos bloques, hay al menos 2 publicaciones.
- **«No me interesa»:** la ✕ de cada tarjeta. Esa sugerencia no vuelve en 90 días para esa cara.
- **Contactos vacíos:** la pestaña de contactos vacía enseña las sugerencias de la misma cara.

## La regla de privacidad de las sugerencias (obligatoria)

Las reglas están en `utils/sugerencias.ts`, las candidatas salen de `services/sugerenciasService.ts` y la guarda es `functions/test/sugerencias-privacidad.test.mjs`.

1. **Solo la actividad de la cara puesta:** sus contactos, sus comunidades y sus descartes. El cálculo no lee la cuenta ni el vínculo entre caras.
2. **Nunca tus otras caras.** Tampoco se sugiere una Página que presente una de ellas.
3. **Nada cruzado al lanzar.**
   - Al Perfil Real solo se le sugieren Perfiles Reales; al Perfil Weë, solo Perfiles Weë.
   - Las Páginas (entidad del Account) valen para las dos.
   - Una cara Weë sin referencia de entidad no se sugiere, porque su `uid` lleva la cuenta dentro.
4. **Motivos solo temáticos:** «Popular en {comunidad}», «Nuevo en Weë», «Página». Nunca «porque sigues a…» ni contactos en común.
5. **«No me interesa» = 90 días**, apuntado por la cara que lo pidió.

**Sugerencias cruzadas** (Perfiles Reales a un Perfil Weë, y al revés): no se hacen al lanzar. Abrirlas exige otra decisión del dueño y, como mínimo, popularidad global en comunidades grandes, sin ninguna señal personal.
