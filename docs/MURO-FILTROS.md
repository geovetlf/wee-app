# El muro del Home: fila de Weëls y «Sugerencias para ti»

> **Decisión del dueño del 2026-12-15** (revoca la del 2026-11-29): las pestañas «Para ti · ËContacts/ẄContacts · Comunidades» del Home **se retiran**. ËContacts/ẄContacts viven solo en el menú ☰ (y en la barra lateral de escritorio), como en cualquier red social. Vuelve la cabecera anterior con la banda de atajos «Ẅall · Weëls · Explorar · Comunidades» (`components/inicio/PestanasDeInicio.tsx`), que navega a pantallas que ya existen y en escritorio no se pinta porque la barra lateral ya los tiene.
>
> Con las pestañas se fueron su consulta por lotes (`utils/muroPorLotes.ts`, `postsService.getMuroDeListaPaginado`), su hook y su estado vacío; están en el historial (c190bc18) por si algún día vuelve un muro por lista. Se quedan, porque no dependían de las pestañas: la fila de Weëls y «Sugerencias para ti» intercaladas en el muro, y su regla de privacidad.

## Índices y reglas de las sugerencias

### Índices
- `users (profileType ASC, joinedCommunities CONTAINS)` y `users (profileType ASC, createdAt DESC)`: nuevos, para las candidatas de las sugerencias.

### Reglas
- **`econtacts`:** solo se lee si participa una de las caras de **tu** cuenta (`participo()`).
  - Nadie puede leer la agenda de la cara de otra persona.
  - Las reglas no saben qué cara tienes **puesta**: la sesión es de la cuenta. Por eso la separación entre tus dos caras la garantiza el cliente, y la vigila `functions/test/sugerencias-privacidad.test.mjs`: las consultas de las sugerencias se hacen siempre con la identidad activa y nunca con la cuenta.
- **`sugerenciasDescartadas/{cara}__{objetivo}`:**
  - solo lo lee y lo escribe una cara de tu cuenta;
  - el id es el par;
  - campos cerrados: `identidad`, `objetivo`, `hasta`, `creadoEn`.

## Fila de Weëls y «Sugerencias para ti» dentro del muro

`utils/intercalarMuro.ts`, en el muro del Home:

- **Fila de Weëls:** cada ~10 publicaciones.
  - Son portadas fijas (`components/inicio/FilaDeWeels.tsx`): no se monta ningún vídeo hasta abrir el visor, así que no gasta datos ni batería al pasar.
- **«Sugerencias para ti»:** cada ~15 publicaciones, como mucho 2 por sesión y nunca en el primer pantallazo (`components/inicio/CarruselDeSugerencias.tsx`).
- **Separación:** ningún bloque va pegado a un titular de los motores. Entre un bloque y un titular, y entre dos bloques, hay al menos 2 publicaciones.
- **«No me interesa»:** la ✕ de cada tarjeta. Esa sugerencia no vuelve en 90 días para esa cara.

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
