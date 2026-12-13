# Decisiones pendientes del dueño

Weë Agent Harness, FASE 13 (2026-10-01).

Orden del dueño: «NO decidir todavía: precio cuando no existe proveedor;
bienvenida de cuentas anónimas; cobro proporcional D9; staging A/B; cambios de
producto; nuevas experiencias. Solo documenta esas decisiones pendientes.»

Aquí solo se documentan. **Ninguna está tomada ni preparada como cambio.**

## De producto (no se tocan sin el dueño)

| Decisión | Qué hay hoy | Dónde está el análisis | Qué la hace urgente |
|---|---|---|---|
| **Precio cuando no hay proveedor** (A · 0, B · tarifa oficial, C · «No disponible») | A, fijado por `estimate-plan`. Producción cotiza en modo simulado, así que hoy no pasa | [PRECIO-SIN-PROVEEDOR.md](PRECIO-SIN-PROVEEDOR.md) | Activar `pricingMode: 'real'` |
| **Bienvenida de cuentas anónimas** | 240 Credits a cada cuenta nueva, también a las de invitado, con App Check apagado. Es el vector de abuso más barato: muchas cuentas, 240 cada una | Auditoría H0; [SECURITY.md](SECURITY.md) §7 (App Check) | Cualquier tráfico real de abuso. La alerta «Uso de IA anómalo» lo enseñaría |
| **Cobro proporcional (D9)** | Aplazado en S2-C.1 («la política de Credits») | Memoria de la fase S2 | Que un trabajo parcial deba cobrar lo entregado |
| **Staging A/B** | Todo corre en `get-wee` (decisión del 2026-09-13); `wee-dev-geovet` existe y no se usa | — | Antes de probar algo con riesgo que el emulador no cubra |
| **Lanzar Weë Filmmaker** («Varias escenas» → la pantalla de producción) | Integrado detrás de una puerta que deja «Varias escenas» como en `main` ([INTEGRACION-PRODUCCION.md](INTEGRACION-PRODUCCION.md) §7 B). Sus reglas e índices no están vivos | INTEGRACION-PRODUCCION.md | Que el dueño quiera enseñarlo |
| **Publicar la web (`wee.zone`)** | Vercel sirve `bfc622d`. `main` lleva identidad, Denunciar, Weë Studio B3 y 4 idiomas que la web no tiene | [INTEGRACION-PRODUCCION.md](INTEGRACION-PRODUCCION.md) §6 | Con el freno de Vercel, publicar es una acción deliberada desde el panel |
| **`elements`** | En el código de `main`, nunca desplegada | `ops/despliegue/grupos.json` → `no_se_despliegan` | Que Elements tenga que estar en producción |
| **Nuevas experiencias** | Las 11 de Weë AI; Weë Music sin conectar | CLAUDE.md | — |

## De operación (cifras y ajustes que son del dueño)

| Decisión | Por qué es suya | Dónde |
|---|---|---|
| La cifra del tope de gasto diario (global y por proveedor) | Es cuánto dinero acepta gastar en IA en un día | [COSTES.md](COSTES.md), método con datos de una semana |
| El umbral de «Uso de IA anómalo» | Depende del tráfico real | `UMBRAL_DE_USO_ANOMALO` (300 en 15 min) |
| Retirar otra vez el invocador público de `spendCredits` tras desplegarla | Es IAM | [PRIMER-DESPLIEGUE.md](PRIMER-DESPLIEGUE.md) |
| Activar los registros de auditoría del canje de WIF | Es la política del proyecto | `ops/iam/wif.mjs`, paso 5 |
| Protección de `main` en GitHub (PR + los 4 checks, solo merge commits, acciones fijadas por SHA, entorno `get-wee`) | Es configuración del repositorio | [DEPLOYMENT.md](DEPLOYMENT.md) §6, `node ops/github/proteccion.mjs` |
| Una identidad de GitHub propia para Claude (hoy usa la del dueño en el portátil) | Son credenciales del dueño | [SECURITY.md](SECURITY.md) §7 |
| *Deployment Protection* de las previews de Vercel | Las previews usan la configuración de Firebase de producción | [DEPLOYMENT.md](DEPLOYMENT.md) §2 |

## Recursos externos heredados y lo nativo de iOS (cierre del legado, 2026-10-01)

Lo que queda del nombre antiguo está atado a cuentas del dueño o de terceros; el código no puede moverlo solo.

| Qué | Recurso externo | Dónde están los pasos |
|---|---|---|
| `slug` `hidetok-simple`, `owner`, `projectId` de EAS y Apple ID de `eas.json` | Cuenta de Expo (EAS) y de Apple del desarrollador anterior | [LEGADO-HIDETOK.md](LEGADO-HIDETOK.md) § 5.1 |
| Preset de subida `hidetok-simple` | Cuenta de Cloudinary `dnrj1guvs` | [LEGADO-HIDETOK.md](LEGADO-HIDETOK.md) § 5.2 |
| Huella SHA-256 de firma y Team ID de Apple en `/.well-known/` | Play Console y Apple Developer | [LEGADO-HIDETOK.md](LEGADO-HIDETOK.md) § 6 |
| ¿Existe todavía el proyecto de Firebase `hidetok-9a642`, y se cierra? | Consola de Firebase | [LEGADO-HIDETOK.md](LEGADO-HIDETOK.md) § 5.4 |
| «/» de `get-wee.web.app`: redirigir a `wee.zone` o mantener la landing con textos aprobados | Hosting `get-wee` | [LEGADO-HIDETOK.md](LEGADO-HIDETOK.md) § 7 |
| Las frases de permiso de iOS en los 13 idiomas listos que no las tienen | Proceso de idioma (traducción y revisión nativa) | [I18N.md](I18N.md) § 10 |

## Cancelación, idempotencia y reconciliación que esperan al dueño (harness/fase-2)

Lo que la auditoría H0 dejó abierto en este frente y **no** se ha tocado, con su
porqué. Lo que sí se hizo: el barrido, una pasada a la vez (#18); el coste de lo
que falla después de llegar al proveedor (#22); y un informe de SOLO LECTURA de
las reservas colgadas (#15): `node ops/reconciliacion/reservas-colgadas.mjs`, que
lee datos reales y por eso lo ejecuta el dueño.

| H0 | Qué falta | Por qué espera |
|---|---|---|
| #6 | Cancelación real: que el tiempo agotado PARE al proveedor (bucles de propuestas, sondeos) en vez de dejarlo seguir | Cambia los diez adaptadores; la orden fue no reescribir los Provider Adapters. Preparable con su sí, adaptador a adaptador |
| #5 | Reintentar la descarga de un resultado ya pagado (hoy, 1 intento de 180 s) | Toca `persistRemoteFile` y, para refrescar el enlace, cada adaptador |
| #4 | Mandar a Seedance la caducidad de la tarea y cancelar las que siguen en cola | Llama al proveedor (DELETE) y el rango oficial está sin verificar |
| #10, #13 | Weë Brain: un mensaje repetido a la vez llama dos veces al proveedor; con búsqueda, un duplicado regenera gratis | Toca el Brain |
| #14 | Tras un tiempo agotado SIN respuesta, no probar otro proveedor en imagen, vídeo o voz (podría cobrar dos) | Toca el Core Runtime y la semántica de las puertas |
| #15b | Que el barrido devuelva solo las reservas legacy vencidas | Toca el Core Runtime (el barrido) y pide un índice nuevo. El informe de arriba las enseña mientras tanto |
| #17 | Reembolsar lo «desconocido sin referencia» pasadas 2 h | Es una regla de dinero del Core Runtime |
| #7, #8 | Cobrar solo lo entregado cuando un plan falla a medias | Es D9 (la política de Credits) |

## Hallazgos del inventario de IA que también esperan al dueño

([INVENTARIO-IA.md](INVENTARIO-IA.md))

- ~~La puerta `aiSettings/runtime` sin `cuentas` abre el conductor a todo el
  mundo, y CLAUDE.md dice «por cuenta».~~ **Cerrado en el código (2026-10-06):** una
  lista por capacidad, obligatoria (RUNTIME §25c); en producción, cuando se desplieguen
  `brainChat`, `generateVideo` y el barrido con esta versión.
- La sombra abierta sin `caminos` llama a DeepSeek de verdad, a 0 Credits.
- El cortacircuitos de proveedores vive en la memoria de cada instancia.
- El cupo de texto de `creatorChat` (H0 #12): cortar en seco interrumpe la
  conversación.

## fal.ai, 3D World y la elegibilidad por jurisdicción (misión fal, 2026-10-05)

Construido, probado y **apagado**: nada de esto está desplegado ni activo. Detalle en [FAL.md](FAL.md).

| Decisión | Qué hay hoy | Por qué es del dueño |
|---|---|---|
| **La revisión legal de Hunyuan World** | Bloqueado en la UE, el Reino Unido y Corea del Sur (licencia de Tencent); en el resto el TERRITORIO no lo excluye (`resto: 'APPROVED'`, política del dueño del 2026-10-06), y su revisión GLOBAL sigue `REVIEW_REQUIRED`; `DISABLED`. Abiertas: si que Weë esté establecido en España impide usarlo en operaciones de fuera de la UE; cómo se cumple que el resultado no se muestre en territorio excluido; los términos de fal §2 (edad mínima) y §6(e) («service bureau»); el umbral de 1 M MAU; el etiquetado del punto 12 de su política de uso; la copia del acuerdo a terceros | Es una decisión legal; aprobar una jurisdicción se escribe con evidencia en `fal-modelos.ts` (la configuración no puede) |
| ~~**Si una jurisdicción DECLARADA basta para aprobar**~~ **DECIDIDO (dueño, 2026-10-06)** | El país del Perfil Real es la fuente: sin restricción territorial explícita para ese país, el territorio no excluye el modelo («puede usarse según la política de Weë»); con ella, queda fuera y el Router busca otro. Solo cuenta un país del catálogo de Weë (`PAISES_DEL_CATALOGO`); si no se puede determinar, no elegible. Nunca IP, dispositivo, idioma ni lo que mande el cliente | Resuelto. Sigue abierto, aparte, si un día se exige una fuente verificada o se fija el país (las reglas dejan cambiarlo) |
| **Dónde se cumple lo que un material no puede mostrar** | `Asset.derechos.jurisdiccionesBloqueadas` viaja con el material y, desde la misión mundo3d, la app se lo DICE a su dueño (Mis creaciones, la tarjeta 3D); nadie lo hace cumplir todavía (muro, compartir, página pública) | Es producto: qué ve cada persona según dónde está |
| **Encender lo asíncrono de fal** | `world.generate` es la tercera puerta del conductor (`generateWorld`, CONFIRMADA y en CLAUDE.md §10), detrás de `aiSettings/runtime` cerrada —con la lista de `world.generate`, obligatoria— y en `no_se_despliegan`; el barrido conoce el resolutor de fal. Falta, en el orden del runbook ([3D-EXPERIENCIA.md](3D-EXPERIENCIA.md) §20): aprobación legal, `FAL_KEY` en la puerta y en el barrido (`RECONCILIATION_SECRETS`), la configuración del canary, el despliegue, el humo, la observación y la apertura controlada (`MUNDO_3D_EN_LA_APP`) | Desplegar, secretos y abrir puertas son del dueño |
| **Crear `FAL_KEY` y montarla** | Llavero dormido en `secrets.ts`; ninguna Function lo monta | Es un secreto de producción |
| **El precio real de `ai_world`** | 39 Credits de prueba (`usdToCredits(0,30)`) | Se confirma con el coste medido, como el resto |
| **El visor 3D de la app y dónde se guardan las escenas** | El núcleo (`core/escena3d.ts`) no sabe de pantallas ni de almacenamiento | Elegir la biblioteca de render y la colección es una decisión de producto y de cliente |
| **Revisión nativa del danés de «Generación de mundo 3D»** | `servicioAiWorld: '3D-verdensgenerering'` sin revisar por una persona nativa | El proceso de idiomas exige revisión nativa (I18N-REVISION.md) |
| **Cómo se cumple lo que pide una licencia ajena al difundir** | DECIDIDO lo que se enseña (dueño, 2026-10-06): un resumen —de dónde viene («Hecho con IA en Weë, con un modelo de terceros que tiene su propia licencia»), uso comercial, atribución y dónde no— sin nombrar proveedor ni modelo. Abierto: «Su licencia pide atribución» no dice a quién, y el etiquetado como IA del punto 12 del AUP al difundir en público | Legal, antes de activar el modelo (paso 1 del runbook) |
| **La vista previa de un mundo en la app** | Se guarda como variante del material, pero una variante no tiene dirección de entrega propia: la app no la puede enseñar | Abrir la entrega de variantes es una decisión de la capa de entrega |
| **El horizonte de reconciliación del proveedor de mundos** | 24 h en `PLAZOS_DE_MUNDO`, **NO VERIFICADO** con el proveedor | Verificar con la primera generación autorizada |
| ~~**Licencias y procedencia en la capa de datos**~~ **DECIDIDO (dueño, 2026-10-06)** | Completas en el servidor y en el documento del material (su dueño las lee); la app enseña el resumen. Sobreviven al linaje (versión, reutilización, Design, Filmmaker), endureciéndose | Resuelto |
| ~~**Confirmar la tercera puerta del conductor**~~ **CONFIRMADA (dueño, 2026-10-06)** | CLAUDE.md §10, las rúbricas de `ops/revision`, DD-08 y el mapa de fronteras dicen «tres», con la lista de cuentas obligatoria del mundo | Resuelto. Una cuarta, solo con autorización explícita |
| ~~**¿Un intento que no llega a generar gasta uno de los 5 mundos?**~~ **DECIDIDO (dueño, 2026-10-06)** | No: «5 mundos = 5 que salen». El hueco vuelve con el dinero; solo se queda gastado si la persona cancela con el proveedor ya trabajando ([3D-EXPERIENCIA.md](3D-EXPERIENCIA.md) §11b) | Resuelto (el vídeo sigue como estaba) |
| ~~**El coste de un mundo aceptado no se anota**~~ **CERRADO EN EL CÓDIGO (dueño, 2026-10-06)** | La fila de un intento aceptado queda en curso con la tarea del proveedor y la cierra la liquidación UNA vez: un mundo que sale, con su tarifa por petición (exacta); uno que falla o se cancela con el proveedor trabajando, «en riesgo» (`usdEnRiesgo`). RUNTIME §25c, `mundo3d-costes` | Resuelto. Sigue abierto, aparte: convertir el uso MEDIDO de un vídeo aceptado (tokens del aviso) en dinero —hoy, la estimación marcada `estimado`— |
| ~~**Una lista de cuentas para las tres puertas**~~ **DECIDIDO Y HECHO EN EL CÓDIGO (dueño, 2026-10-06)** | Una lista por capacidad dentro del mismo documento (`porCapacidad`), obligatoria para las tres puertas, sin lista global ni comodín, y `habilitado: false` por capacidad; la forma de antes cierra (RUNTIME §25c, `listas-por-capacidad`) | En producción, con el despliegue del paso 4 del runbook (las tres puertas y el barrido en la misma versión) |
| **Sanciones, controles de exportación y territorios del Reino Unido** (revisión de seguridad) | Con `resto: 'APPROVED'` en Hunyuan, el día que legal apruebe su revisión global quedaría aprobado por territorio en cualquier país no bloqueado del catálogo (también KP, IR, SY, CU, RU, BY), con un país DECLARADO y editable. Los territorios ligados al Reino Unido (GI, JE, GG, IM…) no están en el catálogo y no se pueden declarar | Legal, en el paso 1 del runbook: sanciones y exportación, si basta un país declarado para una licencia que prohíbe MOSTRAR el resultado, y qué cuenta como «Reino Unido» |
| **Lo legal que falta antes de activar un modelo de mundos** (cierre final, 2026-10-06) | Pendiente de APROBACIÓN, nada implementado para la persona: (1) sanciones y (2) controles de exportación —con `resto: 'APPROVED'`, un país no bloqueado del catálogo (también KP, IR, SY, CU, RU, BY) quedaría aprobado por territorio—; (3) los territorios ligados al Reino Unido (GI, JE, GG, IM…), que no están en el catálogo; (4) si basta un país DECLARADO y editable; (5) el etiquetado como IA del AUP de Hunyuan al difundir; (6) las licencias (Tencent, términos de fal: edad, «service bureau», 1 M MAU, copia del acuerdo); (7) las restricciones territoriales (UE, Reino Unido, Corea del Sur; el resultado no se muestra allí). La regla de producto NO cambia: país declarado y bloqueado → fuera ese modelo; no bloqueado → elegibilidad normal; el Router busca otro; sin otro, `NOT_AVAILABLE`. La persona nunca elige proveedor ni modelo ni contesta preguntas legales, y `REVIEW_REQUIRED` no es fricción en la app | Legal y dueño, en el paso 1 del runbook ([3D-EXPERIENCIA.md](3D-EXPERIENCIA.md) §20). Hunyuan sigue `DISABLED` y `REVIEW_REQUIRED` (no `BLOCKED_GLOBAL`) |
| **Las filas del libro que se quedan en curso** (revisión de calidad, 2026-10-06) | Un intento aceptado cuyo desenlace no se sabe deja su fila de `aiGenerations` en `PROCESSING`: no suma al día ni a los topes, y se reconcilia a mano. Tampoco cuenta mientras el proveedor trabaja (como en el camino de siempre, que anota al terminar). No hay informe ni alarma que las mire | Decidir si se vigilan (y desde cuándo cuentan como riesgo) es del dueño; el runbook las pone en la observación (paso 6) |
| **El cupo `3d` es de todo lo 3D** | `DEFAULT_LIMITS.perUserPerDay['3d']` es por MODALIDAD; hoy la única capacidad 3D es `world.generate` | Si llega otra capacidad 3D, decidir si comparte los 5 o tiene su cupo |
| **Las 29 claves de 3D World en 14 idiomas** (+ `creaciones.rightsProvenance` y el texto de `errNotAvailableRegion`/`noDisponibleRegion` con «actualmente», misión de gobernanza) | Traducidas siguiendo las convenciones de cada diccionario, sin revisión nativa | El proceso de idiomas exige revisión nativa (I18N-REVISION.md) |

## Edad, país y `users` (integración `integracion/p0-edad-fase1`, 2026-10-07)

PENDIENTES, sin resolver. Auditoría de solo lectura de las fechas: `scripts/auditoria-edades.mjs` (solo conteos).

- **Destino de las fechas de nacimiento históricas** (las de `private/account` anteriores a la regla de 18+ y los `birthDate` heredados en `users/{id}`): sin decidir si se conservan, se anonimizan o se borran.
- **Cuentas sin país**: no pasan «cuenta Weë válida» (`ACCOUNT_REQUIRED`); sin decidir cómo se les pide.
- **Flujo UX para completar el enrolamiento** de una cuenta autenticada que no lo terminó (fecha o país): hoy solo ve `ACCOUNT_REQUIRED`.
- **Transición de las apps nativas antiguas** que aún leen perfiles ajenos de `users`.
- **Segundo proveedor de vídeo** (hoy solo la familia Seedance).
- **Cierre definitivo de `users`** (retirar la caída de transición del cliente y lo heredado del documento).
- **Limpieza de datos legacy** de `users` (`scripts/limpiar-cuenta-en-users.mjs`, preparado, no ejecutado).

### Despliegue de la seguridad de `users` por fases (correcciones 1–5, 2026-10-07)

> **Actualización 2026-12-12 (rama `cierre/users-privado`, hallazgo C1 de la auditoría correctiva):** el cierre ya está
> EN `firestore.rules` —el bloque marcado ahora se llama `<lectura-de-users>` y lleva `users-cierre.fase2.rules`—, y la
> fase 1 es solo la VUELTA ATRÁS (`ops/despliegue/reglas/users-lectura.fase1.rules`, `componerFase1`). La puerta no
> cambia: `ops/permitido.mjs` sigue bloqueando cualquier `firestore:rules` desde ese commit hasta que `cierreDeUsers`
> demuestre espejo, relleno y cliente. El cliente ya no cae a `users` para lo ajeno, «Sugerencias para ti» lee
> `publicProfiles` y el espejo no publica cuentas desactivadas. Lo de abajo describe el estado anterior.

- **Fase 1** (lo que hay en `firestore.rules`): `publicProfiles`, `private/account` con fecha 18+ fija y `country` fijo. La lectura de `users` se queda **como está en producción** (`allow read: if true`, ruleset de c3515b3), entre las marcas `<fase-1:lectura-de-users>`. Conserva la exposición actual —ni la empeora ni la arregla— y no rompe a nadie: ni la web, ni las apps nativas publicadas.
- **Fase 2** (el cierre): `ops/despliegue/reglas/users-cierre.fase2.rules`, que sustituye ese bloque (`componerFase2`, `ops/despliegue/cierre-users.mjs`). `ops/permitido.mjs` (y con él `despliegue.yml` y el Guardian) **bloquea** publicar unas reglas que cierren `users` hasta que `ops/produccion.json` demuestre: `espejoDelPerfilPublico` desplegada; `cierreDeUsers.relleno` verificado (`users == publicProfiles > 0`); `cierreDeUsers.cliente` (commit del cliente web, ya contenido en el `hosting:wee-app` vivo, y versión nativa mínima). Las tres son decisiones del dueño; escribirlas en el mapa es una afirmación de quien lo comprobó.
- **Secuencia de la fase 2, preparada y sin ejecutar** (`ops/despliegue/grupos.json` → `primeros_despliegues` → `f2-1-espejo`): 1 desplegar el espejo SOLO; 2 verificarlo; 3 relleno con autorización explícita; 4 verificar `users == publicProfiles > 0`; 5 publicar clientes; 6 comprobar las tres condiciones por código (`permitido.mjs` en el workflow y el Guardian); 7 solo entonces el cierre. `permitido.mjs` bloquea el primer despliegue del espejo mezclado con cualquier otro objetivo.
- La alternativa (cerrar `users` en este mismo commit) arreglaba antes la exposición pero dejaba la integridad del orden en un texto: un `firestore:rules` desplegado antes del espejo vacía el muro, los perfiles ajenos y el buscador para todos, y rompe las apps instaladas hasta que se actualicen.

## Deudas técnicas declaradas (correcciones 1–5, 2026-10-07) — documentadas, sin cambio de arquitectura

| Deuda | Qué hay hoy | Qué haría falta |
|---|---|---|
| **El vínculo `hidi_<cuenta>` es público** | `publicProfiles` no copia `linkedAccountId`, pero el id y el `uid` de un Perfil Weë son `hidi_` + el uid de la cuenta (que es el del Perfil Real). Quien lea las dos copias públicas (o los `posts`) une las dos caras. Preexistente; el comentario de `identity/perfilPublico.ts` ya no promete seudonimato | Migrar los identificadores `hidi_` (no se renombran sin migración, CLAUDE.md); decisión del dueño |
| **El vídeo está acoplado a Seedance** | `engine/video.ts`: `VIDEO_PROVIDERS = ['seedance']`, normalización con `chooseSeedanceModel`/`specOf` y `modelId` de Seedance; `creator/video.ts`: `TARIFA_PROPIA_DE_VIDEO = ['seedance', 'mock']`, otra lista de proveedores en código. La rama de `precioPorRuta` para «otro proveedor» es inalcanzable en producción. Es la **restricción actual** de CLAUDE.md §6 (solo la familia Seedance), no un defecto | Un segundo proveedor de vídeo exigirá tocar la normalización de `engine/video.ts` y derivar la tarifa propia de `VIDEO_PROVIDERS`, no solo un adaptador + una línea en `ADAPTERS` |
| **Tokens `custom` en el Guest Gate** | `identity/sesion.ts` (`esCuentaAutenticada`) rechaza solo `anonymous` (lista negra): un token `custom` pasa como cuenta. Hoy no hay `createCustomToken` en `functions/src`, así que no es explotable; las callables que cobran además exigen enrolamiento (`exigirCuentaWeeValida`), las cotizaciones no | Lista blanca de proveedores de acceso (google.com, password, apple.com, phone) el día que se acuñen tokens propios |
| **Aristas `identity → engine` y `credits → identity`** | `identity/sesion.ts` importa `engine/errors` y `engine/jurisdiccion`; `identity/perfilPublico.ts` importa `engine/sanitize` (registro saneado del espejo); `credits/index.ts` importa `identity/sesion`. Sin ciclo (engine no importa identity), pero la identidad, capa base, depende del motor | Llevar la lectura del país declarado a identity, un error propio de identity que core/engine traduzcan, y el saneador a una capa común |

## Algorithm Engine (misión de cierre y maduración, 2026-10-07)

PREPARED, en sombra y sin autoridad (DD-26): nada de esto cambia lo que corre. Lo dejó la revisión de la fase ([informe](../ops/revision/informes/2026-10-07-algoritmo.md)).

| Decisión | Qué hay hoy | Por qué es del dueño |
|---|---|---|
| **¿Contrato 1.13?** | El número se queda en 1.12 por decisión del dueño, aunque la misión cambia lo que se decide en cinco sitios (FRONTERA, SEÑAL, REQUISITOS, PARADA, CORTE) y la regla del contrato y el precedente de 1.10 justificarían 1.13; solo `motor-de-verificacion` sube (a 3). Producción sigue en 1.9 (`creatorChat`, `05ab31b`), y `algoritmo-produccion` compara también el código para que dos «1.12» no pasen por iguales | Es su instrucción («no cambiar la versión salvo necesidad real»); el revisor de arquitectura sostiene que esa necesidad existe y que A1, A3, A5 y A7 deberían subir también por FRONTERA |
| **La frontera por responsabilidad: ¿del motor o del Core?** | Vive en `core/algorithm/authority.ts`, DESPUÉS de la lista del Planner: el motor rechaza planes que el Planner da por buenos (`hints.engine`, `input.vendor`) y el Planner deja llegar a la ejecución claves que el motor ve de otro dueño (`algorithm-foundation` K2.4 fija esa diferencia). `core/skill.ts` tiene además su propia lista (`claveDeImplementacionDeSkill`) | Subirla al Core como el predicado de todos (Planner, Workflow, Skills) cambia lo que aceptan fases CERRADAS |
| **La frontera sobre lo que se DESCRIBE** | Se aplica también al resultado observado de A6 y a la metadata de A7 y de las capacidades: un `storagePath`, un `creditsCharged` o un `pricingModel` legítimos son un `fail` duro o un rechazo, y A7 aprendería esa verificación suspendida. Hoy no rompe nada: nadie llama a `cerrar`, A7 no guarda nada y no hay descriptores registrados (`algorithm-verification` CM25, BLOCKED — HUMAN DECISION) | Decide qué puede DESCRIBIR la evidencia sin ser autoridad; hay que decidirlo antes de conectar el cierre |
| **El corte por tiempo: ¿un dato propio?** | Con el cronómetro, el ciclo puede parar ENTRE etapas con `budget_exceeded`, sin `decision` y sin marca en ningún motor; solo el porqué lo distingue («Se acabó el tiempo de pensar … antes de …») | Un motivo de parada propio o un campo estructurado son otra forma del contrato |
