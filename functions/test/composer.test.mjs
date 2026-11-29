/*
 * El compositor global de Weë (commit cc7e8c8).
 *
 * Existe aparte de `travel.test.mjs` por una razón concreta: allí las
 * comprobaciones del compositor están entrelazadas con las del muro general y
 * las de la previsualización, que miran archivos que todavía no están
 * commiteados. Este archivo no mira ninguno de esos: solo `CreateScreen.tsx`,
 * `utils/sectionFeed.ts` y `services/firestoreService.ts`, que son los tres que
 * viajaron en cc7e8c8. Así se puede ejecutar contra ese commit tal cual.
 *
 * Las aserciones son las mismas que ya existían, no versiones nuevas: si una
 * cambia aquí y allí no, una de las dos miente.
 *
 * Donde no se puede ejecutar —una pantalla de React Native— se lee el código.
 * `soloCodigo` quita los comentarios antes de mirar, para que una explicación
 * escrita al lado no pueda aprobar una prueba por su cuenta. Ojo: se atraganta
 * con `CreateScreen.tsx` —un falso `/*` le hace tragarse bloques enteros—, así
 * que para construcciones inequívocas se mira el fuente crudo.
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { comoSeLee, textosDe } from './i18n-ayuda.mjs';
const ES = textosDe('es');

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
/*
 * El fuente se lee ya RESUELTO: cada `t('modulo.clave')` sale como la frase que
 * le pone el diccionario español. Lo que se comprueba aquí sigue siendo lo que
 * se comprobaba —las palabras que ve la persona—, y de paso queda comprobado
 * que la clave existe y que dice lo que tiene que decir.
 */
const leer = (p) => comoSeLee(fs.readFileSync(path.resolve(here, '../../' + p), 'utf8'));
/* Para EJECUTAR se compila el fuente original: el traductor va dentro. */
const leerCrudo = (p) => (fs.readFileSync(path.resolve(here, '../../' + p), 'utf8'));

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

/** El código sin comentarios: lo que se prueba es lo que se ejecuta. */
const soloCodigo = (texto) => texto.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');

// ════════════════════════════════════════════════════════════════════════════
// A · Una sola pantalla para publicar en todo Weë
// ════════════════════════════════════════════════════════════════════════════
console.log('\n── A · El compositor social, el mismo para todo Weë ──');
{
  const crear = soloCodigo(leer('screens/CreateScreen.tsx'));

  /*
   * UN solo compositor. Todo Weë publica por la misma pantalla —el Wäll, el
   * botón +, la comunidad, la ayuda, el resultado de una generación— así que
   * arreglarla ahí lo arregla en todas partes. Lo que se vigila es que no
   * aparezca un segundo compositor por su cuenta.
   */
  /* Rediseño del 2026-11-15: el Home ya no trae puerta de publicar; desde él se publica con el + de la barra global. */
  const pantallasQueCrean = ['components/Sidebar.tsx', 'screens/HomeScreen.tsx', 'screens/CommunityScreen.tsx'];
  check('108) todas las superficies publican por la misma pantalla (y el Home, por el + de la barra global)', pantallasQueCrean.every((f) => /navigate\('Create'/.test(soloCodigo(leer(f))))
    && /irARaiz\('Create', \{ kind \}\)/.test(soloCodigo(leer('navigation/NavegacionGlobal.tsx'))) && !/navigate\('Create'/.test(soloCodigo(leer('screens/LandingScreen.tsx'))));
  check('108) y ninguna trae compositor propio', pantallasQueCrean.every((f) => !/<TextInput/.test(soloCodigo(leer(f)))));

  /*
   * A nadie se le pregunta cómo lo hizo. El bloque de herramientas, prompt y
   * proceso desapareció del compositor: publicar es contar algo, no rellenar una
   * ficha técnica. Los campos siguen existiendo, pero solo los escribe Weë cuando
   * la publicación nace de una generación suya.
   */
  check('109) no se pregunta "Cómo lo hice" al publicar', !/renderHowIMadeIt|showHowIMadeIt/.test(crear), 'el bloque sigue en el compositor');
  check('109) ni hay campos que rellenar de IA', !/setAiToolsText|setAiPrompt|setAiProcess/.test(crear));
  check('109) pero lo que generó Weë se sigue apuntando solo', /routeParams\.prefill\?\.aiTools/.test(crear) && /routeParams\.prefill\?\.aiProcess/.test(crear));
  /* El buscador de lugar ya no vive en el compositor: vive en su pantalla, y el
     botón lleva allí. Lo que se vigila es que el compositor no lo recupere. */
  check('109) el lugar se elige en su pantalla, no dentro del compositor', /navigate\('AgregarUbicacion'/.test(crear) && !/buscarLugares|placeQuery/.test(crear));

  /*
   * Lo que se puede añadir vive en mosaicos pegados al texto. Antes eran iconos
   * sueltos en una barra anclada al fondo de la pantalla —a media pantalla del
   * texto en un móvil alto— y dos cajas grandes flotando en medio.
   */
  check('110) las acciones van en mosaicos, no en una barra al fondo', /const renderAcciones = \(\) => \(/.test(crear) && !/renderToolbar/.test(crear));
  check('110) y cada una dice lo que hace, no solo un icono', ['Cámara', 'Galería', 'ËContact', 'Lugar', 'Encuesta', 'Proyectos'].every((t) => crear.includes(`texto="${t}"`)));

  /*
   * ËContact es el nombre de la red de conexiones de Weë en todos los idiomas.
   * Su botón estuvo apagado mientras no hubo nada detrás; ahora abre la agenda
   * del perfil activo, así que lo que se vigila es justo lo contrario: que NO
   * vuelva a quedarse apagado y que siga llevando a algún sitio.
   */
  const bloqueEContact = crear.slice(crear.indexOf('texto="ËContact"'), crear.indexOf('texto="ËContact"') + 280);
  check('110) ËContact ya no está apagado', !/apagada/.test(bloqueEContact), bloqueEContact.slice(0, 80));
  check('110) y abre la agenda del perfil activo', /setShowEContacts/.test(bloqueEContact));
  check('110) y ya no se llama Amigos', !/texto="Amigos"/.test(crear));
  // La encuesta no está en la maqueta pero existe en Weë: quitarla la dejaría sin puerta.
  check('110) y la encuesta conserva su única puerta', /onPress=\{handlePollPress\}/.test(crear));

  /*
   * EL ORDEN QUE MANDÓ EL USUARIO, y no el que quede: Cámara, Foto o vídeo,
   * ËContact, Ubicación, Encuesta. Se comprueba sobre el sitio donde se dibujan,
   * no sobre el archivo entero, porque los nombres aparecen también en estilos.
   */
  const bloqueAcciones = crear.slice(crear.indexOf('const renderAcciones'), crear.indexOf('const renderDestinos'));
  const ordenAcciones = [...bloqueAcciones.matchAll(/texto="([^"]+)"/g)].map((m) => m[1]);
  check('110) las seis acciones van en el orden aprobado', ordenAcciones.join(' · ') === 'Cámara · Galería · ËContact · Lugar · Encuesta · Proyectos', ordenAcciones.join(' · '));

  /*
   * `MediaTypeOptions.All` está obsoleto y en el teléfono llegaba al selector de
   * Google SIN tipos MIME: solo enseñaba fotos, con el botón diciendo "Foto o
   * vídeo". La lista moderna sí pide las dos cosas. Comprobado en el aparato.
   */
  check('110) foto y vídeo son la misma puerta, y se dice: Galería', /mediaTypes: \['images', 'videos'\]/.test(leer('screens/CreateScreen.tsx')) && /texto="Galería"/.test(crear) && !/Foto o vídeo|Multimedia/.test(crear));
  // Sobre el USO, no sobre la palabra: el comentario que explica el cambio la nombra.
  check('110) y no queda ningún enum obsoleto pidiendo medios', !/ImagePicker\.MediaTypeOptions/.test(leer('screens/CreateScreen.tsx')));

  /*
   * El orden de la maqueta aprobada: quién publica, qué cuenta, con qué, y dónde.
   * Las acciones van DEBAJO del texto —arriba parecían una barra técnica— y la
   * identidad abre la pantalla.
   */
  check('110) primero quién publica', crear.indexOf('styles.identidad') < crear.indexOf('{renderTextInput()}'));
  check('110) luego lo que cuenta, y después con qué', crear.indexOf('{renderTextInput()}') < crear.indexOf('{renderAcciones()}'));
  check('110) y al final dónde se comparte', crear.indexOf('{renderAcciones()}') < crear.indexOf('{renderDestinos()}'));
  check('110) los medios se ven antes que las acciones', crear.indexOf('{renderMediaPreview()}') < crear.indexOf('{renderAcciones()}'));
  /* Leyes de UX §2.6 (decisión del dueño, 2026-11-27): la palabra es la del TIPO —Publicación, Weël o Encuesta—, no siempre «Publicación». */
  check('110) la cabecera dice qué estás haciendo: una palabra (la del tipo), y el Publicar vive solo abajo', /headerTitulo[\s\S]{0,80}>\{t\(isWeel \? 'composer\.kindWeel' : abreEncuesta \? 'composer\.poll' : 'composer\.kindPost'\)\}<\/Text>/.test(crear) && !/styles\.postButton/.test(crear));
  /* El control superior izquierdo dice "Back" y sigue haciendo lo mismo que
     hacía "Cancelar": cerrar la pantalla con `handleClose`. Los "Cancelar" de
     las alertas de permisos no cambian. */
  check('110) arriba a la izquierda está el aspa de Back, con el mismo cierre de siempre', /onPress=\{handleClose\}[\s\S]{0,300}accessibilityLabel="Volver"[\s\S]{0,120}name="cerrar"/.test(crear) && !/>Cancelar<\/Text>|>Back<\/Text>/.test(crear));
  /*
   * Desde la fase 5P la etiqueta sale de `common.back`, la única de toda la
   * aplicación, y `comoSeLee` la resuelve a la palabra aprobada. Así esto
   * comprueba DOS cosas donde antes comprobaba una: que el aspa pide la clave
   * correcta y que el diccionario le pone "Volver".
   */
  /* Sobre el fuente crudo: `soloCodigo` se traga esos bloques (ver cabecera). */
  /*
   * Eran dos `Alert.alert` con su Cancelar (galería y cámara). La de la cámara confirma desde el cierre post-auditoría
   * (2026-10-01) con `confirmAction`, porque la cámara también se abre en la web y ahí un `Alert.alert` con botones no
   * hace nada; su Cancelar es el de `confirmAction` (`t('common.cancel')`, el de back.test 6). Las dos lo conservan.
   */
  /* Crudo de verdad (sin comoSeLee, que resuelve las claves): la llamada se mira con sus claves. */
  const crearSinResolver = fs.readFileSync(path.resolve(here, '../../screens/CreateScreen.tsx'), 'utf8');
  const notifySinResolver = fs.readFileSync(path.resolve(here, '../../utils/notify.ts'), 'utf8');
  check('110) y las alertas de permisos conservan su Cancelar',
    (leer('screens/CreateScreen.tsx').match(/text: 'Cancelar', style: 'cancel'/g) || []).length === 1
    && /confirmAction\(\s*t\('composer\.permissionsNeeded'\),\s*t\('composer\.cameraForPhotos'\),\s*t\('composer\.goToSettings'\),/.test(crearSinResolver)
    && /\{ text: t\('common\.cancel'\), style: 'cancel', onPress: \(\) => resolve\(false\) \}/.test(notifySinResolver));
  /* El lugar elegido es un chip bajo el texto, parte de la publicación; y si
     no hay nada, no se pinta nada. */
  check('110) el lugar elegido es un chip, y solo sale si hay algo', /const renderLugar = \(\) =>\s*\n?\s*place \|\| ubicacion \? \(/.test(crear) && /styles\.chipLugar/.test(crear));
  check('110) y va justo bajo el campo de texto, antes de las acciones', crear.indexOf('{renderTextInput()}') < crear.indexOf('{renderLugar()}') && crear.indexOf('{renderLugar()}') < crear.indexOf('{renderAcciones()}'));

  /*
   * MOSAICOS (fase 2E-76, modelo visual del usuario). Eran píldoras en una fila
   * que se arrastraba, y arrastrando se escondían la mitad: quien no lo hacía
   * nunca supo que había encuesta. Ahora las cinco están a la vista en dos filas.
   */
  check('110) las herramientas van en una sola fila que se desliza con suavidad si no caben', /acciones: \{\s*flexDirection: 'row',\s*alignItems: 'flex-start'/.test(crear) && /ScrollView\s+horizontal[\s\S]{0,200}styles\.acciones/.test(crear) && !/accionesFila/.test(crear));
  check('110) el recuento no se mete dentro del nombre del botón', /texto="Galería"/.test(crear) && /insignia=\{fotosPuestas > 0/.test(crear));
  check('110) y el campo de texto es una hoja grande que crece, no un hueco fijo', /textInput: \{\s*minHeight: scale\(150\),/.test(crear) && !/minHeight: scale\(220\)/.test(crear));

  /*
   * El hueco de doce por ciento que se vio en el teléfono venía de que la
   * pregunta era el placeholder DEL campo y la ayuda iba detrás: la altura del
   * campo se metía entre las dos. Ahora van seguidas y el campo va después.
   */
  const fuenteCrear = leer('screens/CreateScreen.tsx');
  /*
   * Desde el rediseño del workspace la pregunta vuelve a ser el placeholder
   * del campo —"Escribe algo…"— y no hay línea de ayuda: quien entra, escribe.
   */
  check('111b) la pregunta es el placeholder del campo y no hay línea de ayuda', /placeholder=\{composerPlaceholder\}/.test(fuenteCrear) && !/textoAyuda|Cuéntanos tu experiencia|textoPregunta/.test(fuenteCrear));
  check('111b) y dentro del papel no hay emoji, # ni @', !/placeholder=""/.test(crear) && !/happy-outline|📹|'#'|'@'/.test(crear.slice(crear.indexOf('const renderTextInput'), crear.indexOf('const sinSitioParaMedios'))));

  /*
   * Y el defecto que encontró la validación: al elegir, el chip se ensanchaba
   * —ganaba icono y negrita— y la rejilla entera se recolocaba bajo el dedo.
   */
  check('111b) el hueco de la marca está reservado siempre', /styles\.destinoCheck,/.test(crear) && /destinoCheck: \{\s*width: scale\(22\),\s*height: scale\(22\)/.test(crear));
  check('111b) y el peso de la letra no cambia al elegir', !/fontWeight: elegido \?/.test(crear));
  check('110) el botón se enciende cuando ya lleva algo puesto', /activa=\{!!place \|\| !!ubicacion\}/.test(crear) && /activa=\{attachedMedia\.length > 0\}/.test(crear));

  // Publicar exige contenido: ni texto vacío ni una publicación en blanco.
  check('111) no se publica sin contenido', /const canPublish = hasContent && !isTextOverLimit && !isPublishing && isPollValid && \(!isWeel \|\| !!videoDelWeel\);/.test(crear));
  check('111) y el botón lo refleja', /disabled=\{!canPublish\}/.test(crear));

  // El contexto viaja con la publicación desde el muro de una sección.
  /* El contexto de origen lo manda quien nace en una experiencia: Weë Creator. */
  check('112) publicar desde una experiencia conserva su contexto',
    /sourceSection: EXPERIENCE_AREA\[experience\.id\]\?\.section \?\? experience\.id/.test(soloCodigo(leer('screens/CreatorFlowScreen.tsx'))));
}

// ════════════════════════════════════════════════════════════════════════════
// B · Destinos: quien publica decide dónde aparece
// ════════════════════════════════════════════════════════════════════════════
console.log('\n── B · Un post, varios sitios donde se lee ──');
{
  const ts = require('typescript');
  const fuente = leer('utils/sectionFeed.ts');
  const js = ts.transpileModule(fuente, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2020 } }).outputText;
  const feed = await import('data:text/javascript;base64,' + Buffer.from(js).toString('base64'));

  const post = (extra = {}) => ({ id: 'p', userId: 'u', content: 'hola', likes: 0, comments: 0, ...extra });

  // Cada combinación, comprobada ejecutando la función de verdad.
  const soloGeneral = post({ destinations: ['general'] });
  const soloTravel = post({ destinations: ['travel'] });
  const generalYTravel = post({ destinations: ['general', 'travel'] });
  const travelYDesign = post({ destinations: ['travel', 'design'] });
  const muchos = post({ destinations: ['general', 'travel', 'design', 'chef'] });
  const todos = post({ destinations: feed.destinosDisponibles().map((d) => d.id) });

  check('113) solo general: en el muro, en ninguna sección', feed.vaAlMuroGeneral(soloGeneral) && !feed.vaALaSeccion(soloGeneral, 'travel'));
  check('113) solo Travel: en Travel y NO en el muro general', feed.vaALaSeccion(soloTravel, 'travel') && !feed.vaAlMuroGeneral(soloTravel));
  check('113) general + Travel: en los dos', feed.vaAlMuroGeneral(generalYTravel) && feed.vaALaSeccion(generalYTravel, 'travel'));
  check('113) Travel + Design: en esas dos y en el muro no', feed.vaALaSeccion(travelYDesign, 'travel') && feed.vaALaSeccion(travelYDesign, 'design') && !feed.vaAlMuroGeneral(travelYDesign));
  check('113) muro + varias secciones', feed.vaAlMuroGeneral(muchos) && ['travel', 'design', 'chef'].every((s) => feed.vaALaSeccion(muchos, s)));
  check('113) y en todos los destinos a la vez', feed.destinosDisponibles().every((d) => (d.id === 'general' ? feed.vaAlMuroGeneral(todos) : feed.vaALaSeccion(todos, d.id))));

  // Sin tope artificial: el que quepa en la lista.
  check('114) no hay límite de destinos', todos.destinations.length === feed.destinosDisponibles().length && todos.destinations.length >= 8);

  /*
   * LO MÁS IMPORTANTE. Quien eligió dónde publicar ya lo dijo: adivinar por las
   * palabras del texto sería pisar una decisión explícita.
   */
  const viajeEnGeneral = post({ content: 'Me voy de viaje mañana a un hotel', destinations: ['general'] });
  const recetaEnGeneral = post({ content: 'Hice una receta de cocina buenísima', destinations: ['general'] });
  check('115) "viaje" no fuerza Travel si eligió solo el muro', !feed.vaALaSeccion(viajeEnGeneral, 'travel'));
  check('115) "receta" no fuerza Chef si eligió solo el muro', !feed.vaALaSeccion(recetaEnGeneral, 'chef'));
  check('115) y esas mismas palabras SÍ arrastran cuando no hay destinos', feed.vaALaSeccion(post({ content: 'Me voy de viaje a un hotel' }), 'travel'));

  // COMPATIBILIDAD HISTÓRICA: las de antes siguen exactamente como estaban.
  const historica = post({ content: 'Una receta de cocina de mi abuela' });
  check('116) una publicación sin destinos sigue en el muro general', feed.vaAlMuroGeneral(historica));
  check('116) y sigue encontrándose por palabras clave', feed.vaALaSeccion(historica, 'chef'));
  check('116) no se le inventa el campo', historica.destinations === undefined);
  check('116) una lista vacía cuenta como "sin destinos", no como "en ninguno"', feed.vaAlMuroGeneral(post({ destinations: [] })));

  // Brain ayuda, no es un sitio donde publicar.
  check('117) Brain no es un destino', !feed.destinosDisponibles().some((d) => d.id === 'brain'));
  // Los nombres salen de la fuente única, y cada uno es el suyo.
  const nombres = Object.fromEntries(feed.destinosDisponibles().map((d) => [d.id, d.nombre]));
  check('117) el muro general se llama por su nombre', nombres.general === 'Muro general');
  check('117) Travel dice "Weë Travel"', nombres.travel === 'WeëTravel');
  check('117) Studio dice "Weë Studio"', nombres.studio === 'WeëStudio');
  check('117) Design dice "Weë Design"', nombres.design === 'WeëDesign');
  check('117) Chef dice "Weë Chef"', nombres.chef === 'WeëChef');
  check('117) y están los ocho que se aprobaron', ['general', 'travel', 'design', 'studio', 'chef', 'business', 'music', 'writer'].every((id) => !!nombres[id]) && feed.destinosDisponibles().length === 8);
  check('117) sin inventar secciones que no existen', !['kids', 'health', 'education', 'community', 'photography'].some((id) => nombres[id]));

  /*
   * Sobre el fuente CRUDO: `soloCodigo` se atraganta con CreateScreen.tsx —un
   * falso `/*` le hace tragarse bloques enteros—. Para construcciones inequívocas
   * no hace falta limpiarlo.
   */
  const crearCrudo = leer('screens/CreateScreen.tsx');
  const crear = soloCodigo(crearCrudo);

  // UN documento. Los muros son lecturas, no copias.
  check('118) se guarda un solo post con su lista de destinos', /destinations: destinos/.test(crearCrudo) && (crearCrudo.match(/postsService\.create/g) || []).length === 1);
  check('118) y la lista es la que eligió la persona, sin recortar', !/destinos\.slice\(|maxTags|MAX_DESTINOS/.test(crear));
  // El campo existe en el modelo y es opcional: sin él, comportamiento de siempre.
  check('118) el modelo guarda los destinos como campo opcional', /destinations\?: string\[\];/.test(leer('services/firestoreService.ts')));

  // SELECCIÓN MÚLTIPLE y preselección por contexto: viene marcado, no bloqueado.
  check('119) se preselecciona el sitio desde el que se abrió', /useState<string\[\]>\(\(\) => \[sourceSection \|\| MURO_GENERAL\]\)/.test(crear));
  check('119) y se puede añadir y quitar cualquiera', /actuales\.includes\(id\) \? actuales\.filter/.test(crear));
  check('119) «Publicar en» ya no nombra experiencias: el Wall y las comunidades de la persona', !/destinosDisponibles|NOMBRE_SECCION|'Weë Studio'|'Weë Design'/.test(crear) && /getJoinedCommunities/.test(crear));

  // El relleno de páginas que viajó en el mismo commit tiene tope: no gira sin fin.
  check('120) el bucle de relleno tiene tope', /MAXIMO_DE_VUELTAS/.test(soloCodigo(fuente)));

  // Publicar es gratis y no pasa por ninguna IA.
  check('121) publicar no toca Credits ni IA', !/spendCredits|creditsService|gemini|creatorService/i.test(crear));

  /*
   * ─── Multimedia: hasta diez fotos, un vídeo de quince segundos, UN post ────
   *
   * La estructura ya existía —`attachedMedia` es una lista y el post guarda
   * `imageUrls`—, así que subir el tope no crea documentos ni arquitectura nueva.
   */
  check('122) caben diez fotos en una publicación', /const maxImages = 10;/.test(crearCrudo));
  check('122) y se pueden elegir varias de una vez', /allowsMultipleSelection: !hasVideo/.test(crearCrudo));
  /*
   * El tope de fotos ya no es un número suelto: con encuesta caben menos que sin
   * ella. Lo que se vigila es que TODO —lo que deja elegir el selector y lo que
   * dice la píldora— salga del mismo tope calculado, y que sin encuesta ese tope
   * siga siendo las diez de siempre.
   */
  check('122) el tope son diez fotos, o una si hay encuesta', /const topeImagenes = poll \? MAX_IMAGENES_CON_ENCUESTA : maxImages;/.test(crearCrudo));
  check('122) sin pasarse del tope al elegir', /selectionLimit: hasVideo \? 0 : topeImagenes - attachedMedia\.length/.test(crearCrudo));
  check('122) la píldora dice cuántas llevas de las que caben', /\$\{fotosPuestas\}\/\$\{topeImagenes\}/.test(crearCrudo));
  check('122) y un vídeo no cuenta como foto', /attachedMedia\.filter\(\(m\) => m\.type === 'image'\)\.length/.test(crearCrudo));

  // Un vídeo, quince segundos, comprobados ANTES de subir y sin tocar el archivo.
  check('123) treinta segundos, todos los vídeos (dueño, 2026-11-27)', /const maxVideoDurationSeconds = MAX_WEEL_SEC;/.test(crearCrudo));
  check('123) se rechaza diciendo cuánto dura',
    /t\(isWeel \? 'composer\.weelMaxDuration' : 'composer\.videoMaxDuration',/.test(crearCrudo)
    && /no puede durar más de \{\{maximo\}\} segundos\. Tu video dura \{\{duracion\}\}\./.test(ES.composer.videoMaxDuration)
    && /\{ maximo: maxVideoDurationSeconds, duracion: lasted \}/.test(crearCrudo));
  // Ojo con la vara: 'trim' a secas cazaba las llamadas a .trim() del propio código.
  check('123) y no se recorta ni se convierte con IA', !/ffmpeg|transcode|videoTrim|recortarVideo|trimVideo/i.test(crear));

  // UN documento con su lista de medios. Diez fotos no son diez publicaciones.
  check('124) los medios van dentro del mismo post', /let imageUrls: string\[\] = \[\];/.test(crearCrudo) && /imageUrls\.push/.test(crearCrudo));
  check('124) y se sigue creando una sola publicación', (crearCrudo.match(/postsService\.create/g) || []).length === 1);

  /*
   * ─── El modelo visual aprobado ────────────────────────────────────────────
   *
   * Con diez fotos, la miniatura deja de ser un detalle y pasa a ser la única
   * forma de que quepan: a ancho completo y 280 de alto eran casi tres mil
   * píxeles de scroll hasta el botón de publicar.
   */
  check('125) las fotos van en miniatura, no a ancho completo', /width: scale\(100\),\s*height: scale\(100\)/.test(crearCrudo) && !/height: scale\(280\)/.test(crearCrudo));
  check('125) y la rejilla no recorta las aspas de quitar', !/mediaGrid: \{[\s\S]{0,160}overflow: 'hidden'/.test(crearCrudo));
  check('125) el hueco de seguir añadiendo va al final de la tira', crearCrudo.indexOf('styles.mediaAgregar,') > crearCrudo.indexOf('removeMediaButton,'));
  check('125) y desaparece cuando ya no cabe nada', /\{!sinSitioParaMedios && \(/.test(crearCrudo));
  // Al tope, la puerta se cierra: no hay foto de más ni por la galería ni por la
  // cámara. El tope es el mismo que usa todo lo demás —diez, o una con encuesta—,
  // así que basta con que sea `topeImagenes` y no un número escrito otra vez.
  check('125) al llegar al tope no se puede añadir más', /const sinSitioParaMedios = attachedMedia\.length >= topeImagenes/.test(crearCrudo) && /apagada=\{sinSitioParaMedios\}/.test(crearCrudo));
  // Y tener encuesta ya no apaga la cámara por sí solo: lo que cambia es el tope.
  check('125) tener encuesta ya no apaga la cámara, solo baja el tope', !/const sinSitioParaMedios = [^;]*poll !== null/.test(crearCrudo));
  // Y se puede quitar cualquiera de las que ya están.
  check('125) cada medio puesto se puede quitar', /onPress=\{\(\) => removeMedia\(media\.id\)\}/.test(crearCrudo));

  // Lo que se escribe vive en una tarjeta con su contador dentro, no en un renglón suelto.
  check('125) la caja de escribir es una superficie en tono, sin marco', /tarjetaTexto: \{\s*borderRadius/.test(crearCrudo) && !/tarjetaTexto: \{[^}]*borderWidth/.test(crearCrudo));
  check('125) que dice cuánto llevas de cuánto cabe', /\{postText\.length\}\/\{maxTextLength\}/.test(crearCrudo));

  // Dónde publicar es una pregunta con su bloque, no el último campo del formulario.
  check('125) dónde publicar es un rótulo —PUBLICAR EN— sin pregunta ni explicación', /PUBLICAR EN/.test(crearCrudo) && !/¿Dónde quieres publicar\?|Puedes elegir una o más opciones|Elige una o más comunidades|Sugerir con IA|Tu publicación aparecerá/.test(crearCrudo));
  check('125) y no hay que arrastrar para ver los destinos', /flexWrap: 'wrap'/.test(crearCrudo));

  /*
   * ─── Lo que el usuario prohibió expresamente ──────────────────────────────
   *
   * Estas no son estilo: son promesas. La referencia visual traía secciones que
   * en Weë NO existen y una tercera entidad combinada; si alguien las copia
   * literalmente en una vuelta futura, esto lo para.
   */
  const SECCIONES_INVENTADAS = ['Weë Kids', 'Weë Health', 'Weë Education', 'Weë Community'];
  check('126) no se inventan secciones que Weë no tiene', SECCIONES_INVENTADAS.every((s) => !crearCrudo.includes(s)));
  check('126) ni una tarjeta combinada "Travel y Muro"', !/Travel y Muro/.test(crearCrudo));
  check('126) ni un bloque WeeTags aparte de los destinos', !/WeeTags/.test(crearCrudo));
  check('126) Brain no es destino social', /DESTINO_BRAIN_EXCLUIDO/.test(fuente));
  check('126) el límite de texto sigue siendo el de Weë', /const maxTextLength = 500;/.test(crearCrudo) && !/maxTextLength = 2000/.test(crearCrudo));

  /*
   * La jerarquía de los destinos: cara, nombre y estado. Un radio pelado no
   * distingue "Weë Chef" de "Weë Music" hasta que lo lees; el emoji sí, y sale
   * del catálogo de Weë para que no haya dos verdades.
   */
  /* Su icono DIBUJADO, el del menú, no el emoji (2026-11-02). */
  check('126) ningún destino pinta la cara de una experiencia: el Wall lleva el globo y cada comunidad el icono de comunidades', !/getExperienceById/.test(crearCrudo) && /'globo'/.test(crearCrudo) && /'comunidades'/.test(crearCrudo));
  check('126) y el muro general lleva la suya, que no es una experiencia: el globo', /'globo'/.test(crearCrudo.slice(crearCrudo.indexOf('const renderDestinos'), crearCrudo.indexOf('const renderPublicar'))));
  check('126) la marca cae siempre en el mismo sitio: pegada al borde final de la fila', /destino: \{\s*flexDirection: 'row',\s*alignItems: 'center',/.test(crearCrudo) && /destinoCheck: \{[\s\S]{0,120}marginStart: 'auto',/.test(crearCrudo));
  // Y el nombre entero: en una sola fila se cortaba —"Muro ge…"— y lo vimos en el teléfono.
  check('126) y el nombre del destino cabe entero: encoge antes que cortarse', /destinoTexto: \{\s*flexShrink: 1,/.test(crearCrudo) && crearCrudo.indexOf('styles.destinoIcono') < crearCrudo.indexOf('styles.destinoTexto'));

  // Y el final de la pantalla respira: nada pegado al borde de abajo.
  check('126) el contenido no queda pegado al botón de publicar', /scrollContent: \{[\s\S]{0,160}paddingBottom: SPACING\.xl,/.test(crearCrudo));
}

console.log('\n── 127 · El workspace "Nueva publicación", rediseñado ──');
{
  const crudo = leer('screens/CreateScreen.tsx');
  const pila = leer('navigation/MainStackNavigator.tsx');
  const pestanas = leer('navigation/TabNavigator.tsx');
  const bloque = (desde, hasta) => crudo.slice(crudo.indexOf(desde), crudo.indexOf(hasta));
  const cabecera = bloque('const renderPublicar', 'const styles = StyleSheet.create').slice(0); // la cabecera va en el return, después de renderPublicar
  const acciones = bloque('const renderAcciones', 'const renderDestinos');
  const destinosJsx = bloque('const renderDestinos', 'const renderPublicar');
  const publicar = bloque('const renderPublicar', 'const renderEContacts');
  const papel = bloque('const renderTextInput', 'const sinSitioParaMedios');
  const estilos = crudo.slice(crudo.indexOf('const styles = StyleSheet.create'));

  /*
   * UN SOLO WORKSPACE. Se rediseñó la pantalla que había, no se hizo otra: la
   * ruta `Create` sigue montando `CreateWrapper` → `CreateScreen`, una vez, y
   * el Home sigue llegando aquí con `directo` sin desplegar nada.
   */
  check('127a) Create sigue registrada una sola vez y monta el mismo CreateScreen',
    (pila.match(/name="Create"\s*component=\{CreateWrapper\}/g) || []).length === 1 && (pila.match(/<CreateScreen \/>/g) || []).length === 2 && !/CreateScreen/.test(pestanas));
  check('127a) y no hay un segundo compositor en el cliente', !fs.readdirSync(path.resolve(here, '../../screens')).some((f) => /Create.*Screen\.tsx$/.test(f) && f !== 'CreateScreen.tsx'));
  check('127a) desde el Home se llega directo por el + (la hoja Crear, sin pasos intermedios); la puerta de publicar ya no se monta en él y conserva su modo directo',
    /const desplegable = !compact && !directo;/.test(leer('components/creator/ComposerEntry.tsx')) && !/ComposerEntry/.test(leer('screens/LandingScreen.tsx'))
    && /<CreateSheet/.test(leer('navigation/NavegacionGlobal.tsx')) && /irARaiz\('Create', \{ kind \}\)/.test(leer('navigation/NavegacionGlobal.tsx')));
  /* La puerta sigue sabiendo plegarse, aunque hoy el Home la pida directa. */
  check('127a) y la puerta conserva su forma plegable', /const desplegable = !compact && !directo;/.test(leer('components/creator/ComposerEntry.tsx')));

  /* La cabecera: aspa de Back, "Nueva publicación" y un Publicar rápido que se apaga. */
  check('127b) Back es el aspa, con el cierre de siempre: goBack', /const handleClose = \(\) => \{\s*navigation\.goBack\(\);/.test(crudo) && /onPress=\{handleClose\}[\s\S]{0,300}accessibilityLabel="Volver"[\s\S]{0,120}name="cerrar"/.test(crudo));
  /* Los Cancelar que quedan son los de los permisos: uno en su Alert (galería) y el de la cámara, dentro de confirmAction (ver 110). */
  check('127b) y no volvió Cancelar a la cabecera', !/>Cancelar<\/Text>/.test(crudo) && (crudo.match(/text: 'Cancelar', style: 'cancel'/g) || []).length === 1
    && /confirmAction\(\s*t\('composer\.permissionsNeeded'\),\s*t\('composer\.cameraForPhotos'\)/.test(fs.readFileSync(path.resolve(here, '../../screens/CreateScreen.tsx'), 'utf8')));
  /* Leyes de UX §2.6 (2026-11-27): «Publicación» por defecto; con `kind` weel o poll, «Weël» o «Encuesta». */
  check('127b) el título es Publicación (o el del tipo elegido)', /headerTitulo[\s\S]{0,80}>\{t\(isWeel \? 'composer\.kindWeel' : abreEncuesta \? 'composer\.poll' : 'composer\.kindPost'\)\}<\/Text>/.test(crudo) && !/Crear publicación<\/Text>/.test(crudo));
  check('127b) hay UN solo Publicar (abajo), que se apaga sin contenido y lo anuncia',
    (crudo.match(/onPress=\{handlePublish\}/g) || []).length === 1 && /disabled=\{!canPublish\}[\s\S]{0,500}accessibilityState=\{\{ disabled: !canPublish, busy: isPublishing \}\}/.test(crudo));
  check('127b) sin línea bajo la cabecera: un solo flujo', !/borderBottomWidth/.test(estilos.slice(estilos.indexOf('header: {'), estilos.indexOf('cerrar: {'))));
  check('127b) el aspa mide 44', /cerrar: \{\s*width: 44,\s*height: 44,/.test(estilos));

  /* Quién publica y quién puede verlo. */
  check('127c) avatar, nombre y "Comparte con la comunidad de Weë"', /styles\.identidadNombre[\s\S]{0,200}userProfile\?\.displayName/.test(crudo) && /Comparte con la comunidad de Weë/.test(crudo));
  /* La píldora «Público» se retiró por decisión del dueño (2026-11-05): que no vuelva sin decidirlo. */
  check('127c) sin píldora de visibilidad en la cabecera', !/styles\.visibilidad\b(?!Texto)/.test(crudo.replace(/visibilidad: \{[^}]*\},?/g, '')) && !/explicarVisibilidad/.test(crudo));
  /*
   * Y la lógica no cambia: hoy TODA publicación es pública (`isPrivate: false`) y
   * ningún muro filtra por audiencia; no hay selector ni un campo nuevo en la publicación.
   */
  check('127c) y conserva la lógica que hay: todo es público', /isPrivate: false,/.test(crudo) && !/visibility:|audience:|setVisibilidad/.test(crudo));

  /* El papel. */
  check('127d) la hoja: placeholder "Escribe algo…", sin título ni ayuda',
    /'composer\.placeholderDefault'/.test(crudo) && ES.composer.placeholderDefault === 'Escribe algo…'
    && /placeholder=\{composerPlaceholder\}/.test(papel) && !/textoPregunta|textoAyuda/.test(crudo));
  check('127d) con su contador 0/500 dentro y el mismo límite de siempre', /const maxTextLength = 500;/.test(crudo) && /\{postText\.length\}\/\{maxTextLength\}/.test(papel) && /textoContador: \{\s*alignSelf: 'flex-end'/.test(estilos));
  check('127d) esquinas generosas, sin marco y sin sombra', /tarjetaTexto: \{\s*borderRadius: BORDER_RADIUS\.xl,/.test(estilos) && !/tarjetaTexto: \{[^}]*borderWidth/.test(estilos) && !/tarjetaTexto: \{[\s\S]{0,200}shadow/.test(estilos));
  check('127d) sin emoji, # ni @ dentro del papel', !/happy-outline|📹|'#'|'@'/.test(papel));
  check('127d) y el contador flotante de antes se fue', !/contadorFijo|textProgress/.test(crudo));

  /* Las herramientas: seis, en una fila, sin Más. */
  const orden = [...acciones.matchAll(/texto="([^"]+)"/g)].map((m) => m[1]);
  check('127e) seis herramientas en su orden', orden.join(' · ') === 'Cámara · Galería · ËContact · Lugar · Encuesta · Proyectos', orden.join(' · '));
  check('127e) sin "Más", sin "…", sin chevron', !/texto="Más"|ellipsis-horizontal|chevron-down|>Más<\/Text>/.test(acciones));
  check('127e) cada una es un botón con icono de trazo (IconoWee), cuadrado suave y nombre debajo',
    /const Accion: React\.FC/.test(crudo) && /accessibilityRole="button"/.test(bloque('const Accion', 'const renderAcciones')) && /styles\.accionIcono/.test(crudo) && /accionIcono: \{\s*width: scale\(52\),\s*height: scale\(52\),/.test(estilos) && /icono="camara"/.test(acciones) && !/-outline"/.test(acciones));
  check('127e) y anuncia si está puesta o apagada', /accessibilityState=\{\{ disabled: !!apagada, selected: !!activa \}\}/.test(crudo));
  check('127e) Galería sigue siendo la puerta de fotos y vídeo, con su recuento', /texto="Galería"[\s\S]{0,200}onPress=\{pickImageFromGallery\}/.test(acciones) && acciones.includes('insignia={fotosPuestas > 0 ? `${fotosPuestas}/${topeImagenes}` : undefined}'));
  check('127e) ËContact abre la agenda, Lugar su pantalla y Encuesta la suya', /texto="ËContact"[\s\S]{0,120}setShowEContacts/.test(acciones) && /texto="Lugar" onPress=\{abrirUbicacion\}/.test(acciones) && /texto="Encuesta" onPress=\{handlePollPress\}/.test(acciones));

  /*
   * MIS PROYECTOS abre la lista de proyectos que ya existe —la misma ruta que
   * usa el menú ☰—, encima del compositor. Sin sistema nuevo ni campo nuevo.
   */
  check('127f) Proyectos abre la ruta Projects que ya existe', /texto="Proyectos" onPress=\{abrirProyectos\}/.test(acciones) && /abrirProyectos = \(\) => \(navigation as any\)\.navigate\('Projects'\)/.test(crudo));
  check('127f) y esa ruta está registrada, y es la del menú', /name="Projects" component=\{ProjectsScreen\}/.test(pila) && /const goProjects = conCuenta\('Projects'\)/.test(leer('components/DrawerMenu.tsx')));
  check('127f) sin inventar otro sistema de proyectos', !/projectsService|projectId/.test(crudo));

  /* PUBLICAR EN: rótulo pequeño, chips, selección múltiple con estado sutil. */
  check('127g) el rótulo es PUBLICAR EN, pequeño y en mayúsculas', />\s*PUBLICAR EN\s*<\/Text>/.test(destinosJsx) && /destinosRotulo: \{\s*fontSize: FONT_SIZE\.xs,[\s\S]{0,80}letterSpacing: 1,/.test(estilos));
  check('127g) los destinos son el Wall (primero) y las comunidades; sin comunidades no se pinta la sección', /MURO_GENERAL, 'globo'/.test(crudo) && /miComunidades\.map/.test(crudo) && /if \(miComunidades\.length === 0\) return null;/.test(crudo) && /const \[destinos, setDestinos\] = useState<string\[\]>\(\(\) => \[sourceSection \|\| MURO_GENERAL\]\);/.test(crudo));
  /* La selección múltiple se EJECUTA: es el mismo reductor que usa la pantalla. */
  const reductor = crudo.match(/setDestinos\(\(actuales\) => (\(actuales\.includes\(id\) \? [^\n]*\]\))\);/);
  const alternar = reductor ? new Function('actuales', 'id', 'return ' + reductor[1]) : null;
  check('127g) marcar el Wall lo añade o lo quita, pero siempre queda un sitio (Wall o comunidad)', /setDestinos\(\(actuales\) => \{[\s\S]{0,300}siguiente\.length === 0 && !comunidadElegida \? actuales : siguiente/.test(crudo) && /setComunidadElegida\(\(actual\) => \(actual\?\.id === c\.id \? null : c\)\)/.test(crudo));
  check('127g) cada chip es una casilla que anuncia si está marcada', /accessibilityRole="checkbox"[\s\S]{0,60}accessibilityState=\{\{ checked: elegido \}\}/.test(destinosJsx));
  check('127g) el elegido se ve sin depender solo del color: fila en tono y marca en tinta invertida',
    /backgroundColor: elegido \? tono : 'transparent'/.test(destinosJsx) && /\{elegido && <IconoWee name="marca"/.test(destinosJsx));
  check('127g) y el amarillo pesado se fue: ni fondo amarillo del bloque ni tarjetas dentro de tarjetas', !/styles\.destinos, \{ backgroundColor/.test(crudo) && !/destinosCabecera|destinosIcono/.test(crudo));
  check('127g) los destinos son una lista limpia de filas de ancho completo', /destino: \{\s*flexDirection: 'row',/.test(estilos) && /destinosLista: \{/.test(estilos) && !/destinosRejilla/.test(crudo));

  /* El botón de publicar, con sus estados. */
  check('127h) el botón principal va al pie, dentro del espacio del teclado', crudo.indexOf('renderPublicar()}') > crudo.indexOf('</ScrollView>') && crudo.indexOf('renderPublicar()}') < crudo.indexOf('</EspacioDeEscritura>'));
  check('127h) grande, redondo y con el avión de papel', /publicar: \{[\s\S]{0,160}minHeight: 56,\s*borderRadius: BORDER_RADIUS\.full,/.test(estilos) && /name="enviar"/.test(publicar));
  check('127h) apagado es superficie gris tenue; listo lleva el degradado de marca y sin sombra', /canPublish \? theme\.colors\.accent : tono/.test(publicar) && /<RellenoDeMarca/.test(publicar) && !/publicarListo|shadowColor/.test(publicar));
  check('127h) se hunde al tocarlo', /onPressIn=\{\(\) => canPublish && presionar\(0\.97\)\}/.test(publicar) && /onPressOut=\{\(\) => presionar\(1\)\}/.test(publicar));
  check('127h) publicando enseña la rueda y no admite un segundo toque', /isPublishing \? \(\s*<ActivityIndicator/.test(publicar) && /const canPublish = hasContent && !isTextOverLimit && !isPublishing && isPollValid && \(!isWeel \|\| !!videoDelWeel\);/.test(crudo) && /disabled=\{!canPublish\}/.test(publicar));
  check('127h) y lo anuncia: disabled y busy', /accessibilityState=\{\{ disabled: !canPublish, busy: isPublishing \}\}/.test(publicar));
  check('127h) publica lo mismo de siempre y vuelve al muro', (crudo.match(/postsService\.create\(postData\)/g) || []).length === 1 && /navigation\.goBack\(\);\s*triggerRefresh\(\);\s*triggerScrollToTop\(\);/.test(crudo));

  /* Lo que se fue, se fue. */
  check('127i) sin textos redundantes ni bloques explicativos', !/¿Dónde quieres publicar\?|Elige una o más comunidades|Sugerir con IA|Tu publicación aparecerá|Puedes elegir una o más opciones/.test(crudo));
  check('127i) ni IA ni Credits en el compositor', !/spendCredits|creditsService|gemini|creatorService|brainService/i.test(crudo));

  /* Teclado, scroll y ancho. */
  check('127j) el teclado se acomoda con la pieza común y un solo scroll', /<EspacioDeEscritura/.test(crudo) && (crudo.match(/<ScrollView/g) || []).length === 2 && /ScrollView\s+horizontal/.test(acciones)); /* 2026-11-16: el scroll vertical de la página + la fila de acciones que se desliza en horizontal */
  check('127j) el scroll deja pasar los toques con el teclado abierto', /keyboardShouldPersistTaps="handled"/.test(crudo));
  check('127j) contenido y botón comparten el mismo ancho máximo', /maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' \}/.test(crudo.slice(crudo.indexOf('<ScrollView'))) && /maxWidth: contentMaxWidth, alignSelf: 'center', width: '100%' \}\]/.test(publicar));
  check('127j) el orden de la pantalla: quién · qué · con qué · dónde · Publicar',
    ['styles.identidad', '{renderTextInput()}', '{renderLugar()}', 'renderMediaPreview()}', '{renderPoll()}', '{renderAcciones()}', '{renderEContacts()}', '{renderDestinos()}', 'renderPublicar()}'].every((m, i, l) => i === 0 || crudo.indexOf(l[i - 1]) < crudo.indexOf(m)));
}

/*
 * ─── UN WEËL ES UN VÍDEO (decisión del dueño, 2026-11-28) ─────────────────────────────────────────────────────────
 * «Weël tiene que ser para un vídeo: o subir un vídeo, o la cámara, se filma él y lo sube. Y la publicación sí es para
 * que escriba, como está ahora.» Vale para TODA entrada a crear un Weël (el + → Weël, «Publica sobre esto» → Weël en un
 * titular, la fila de Weëls, Weëls): todas llegan a `Create` con `kind: 'weel'` y el compositor abre primero el vídeo.
 * QA-15 (auditoría UX 2026-11-27): la cámara del compositor solo hacía fotos; ahora hay una que GRABA.
 */
{
  console.log('\n── Un Weël es un vídeo (2026-11-28) ──');
  const crudo = leerCrudo('screens/CreateScreen.tsx');
  const codigo = soloCodigo(crudo);
  const grab = soloCodigo(leerCrudo('components/crear/GrabadorDeWeel.tsx'));
  const grabWeb = soloCodigo(leerCrudo('components/crear/GrabadorDeWeel.web.tsx'));
  const elegir = codigo.slice(codigo.indexOf('const renderElegirVideo'), codigo.indexOf('const renderVideoDelWeel'));
  const galeriaWeel = codigo.slice(codigo.indexOf('const elegirVideoDelWeel'), codigo.indexOf('const grabarVideoDelWeel'));
  check('W1) entrar a crear un Weël abre PRIMERO la elección del vídeo; sin vídeo no hay texto ni Publicar',
    /const eligiendoVideo = isWeel && !videoDelWeel;/.test(codigo) && /\{eligiendoVideo \? renderElegirVideo\(\) : mostrarPonerte && videoDelWeel && userProfile \? \(/.test(codigo)
    && /\{!eligiendoVideo && !mostrarPonerte && renderPublicar\(\)\}/.test(codigo));
  check('W2) un Weël sin vídeo no se publica (y una Publicación sigue sin pedirlo)',
    /&& \(!isWeel \|\| !!videoDelWeel\);/.test(codigo) && /const videoDelWeel = isWeel \? attachedMedia\.find\(\(m\) => m\.type === 'video'\) : undefined;/.test(codigo));
  check('W3) dos caminos y nada más: Grabar y Subir de la galería, con la regla del formato fuera del campo',
    /titulo=\{t\('composer\.weelRecord'\)\}[\s\S]{0,300}onPress=\{grabarVideoDelWeel\}/.test(elegir)
    && /titulo=\{t\('composer\.weelUpload'\)\}[\s\S]{0,300}onPress=\{elegirVideoDelWeel\}/.test(elegir)
    && /publicar\.formatoWeelDesc/.test(elegir) && (elegir.match(/<OpcionDeVideo/g) || []).length === 2);
  check('W4) «Subir de la galería» elige SOLO vídeos, uno, con el tope en el selector',
    /mediaTypes: \['videos'\]/.test(galeriaWeel) && /allowsMultipleSelection: false/.test(galeriaWeel)
    && /videoMaxDuration: maxVideoDurationSeconds/.test(galeriaWeel) && /input\.accept = 'video\/mp4,video\/quicktime'/.test(galeriaWeel));
  check('W5) el tope se comprueba en un solo sitio y avisa con la duración real (no se publica un Weël de más de 30 s)',
    /const ponerVideoDelWeel = \(uri: string, segundos: number\) => \{\s*if \(segundos > maxVideoDurationSeconds \+ 0\.5\) \{\s*notifyVideoTooLong\(segundos\);/.test(codigo)
    /* Tres entradas (galería, grabar, galería web) y el recortador de WITE en iOS (2026-11-28): todas por el mismo sitio. */
    && (codigo.match(/ponerVideoDelWeel\(/g) || []).length === 4);
  /* El tope es MAX_WEEL_SEC por defecto; el Perfil Weë lo baja a los 15 s de WITE (maxSegundos, dueño 2026-11-28). */
  const topeDelGrabador = (g) => /maxSegundos = MAX_WEEL_SEC \}\) => \{\s*const tope = maxSegundos;/.test(g) && !/MAX_WEEL_SEC/.test(g.slice(g.indexOf('const tope = maxSegundos;')));
  check('W6) «Grabar» en el teléfono: cámara en modo vídeo, frontal, que corta sola en el tope (MAX_WEEL_SEC por defecto) y enseña el contador',
    /<CameraView[^>]*mode="video"/.test(grab) && /useState<'front' \| 'back'>\('front'\)/.test(grab) && topeDelGrabador(grab)
    && /recordAsync\(\{ maxDuration: tope \}\)/.test(grab) && /t\('composer\.weelRecordCounter', \{ transcurrido: segs\(segundos\), maximo: segs\(tope\) \}\)/.test(grab)
    && /useMicrophonePermissions/.test(grab));
  check('W7) «Grabar» en la web: getUserMedia + MediaRecorder solo en MP4 (lo que acepta el Storage), corte a los MAX_WEEL_SEC y el mismo contador',
    /navigator\.mediaDevices\.getUserMedia\(/.test(grabWeb) && /new MediaRecorder\(flujo\.current, \{ mimeType: tipo \}\)/.test(grabWeb)
    && /export const puedeGrabarWeel = \(\): boolean =>[\s\S]{0,120}tipoMp4\(\) !== null/.test(grabWeb)
    && topeDelGrabador(grabWeb) && /setTimeout\([\s\S]{0,80}tope \* 1000\)/.test(grabWeb) && /t\('composer\.weelRecordCounter'/.test(grabWeb)
    && /getTracks\(\)\.forEach\(\(p\) => p\.stop\(\)\)/.test(grabWeb));
  check('W8) donde el navegador no graba, «Grabar» se apaga y dice por qué (subir sigue)',
    /apagada=\{!sePuedeGrabar\}/.test(elegir) && /'composer\.weelRecordUnavailable'/.test(elegir));
  check('W9) con el vídeo puesto: se ve en vertical, se puede cambiar, y Cámara, Galería y Encuesta no se ofrecen',
    /\{renderVideoDelWeel\(\)\}\s*\{renderTextInput\(\)\}/.test(codigo) && /onPress=\{\(\) => setAttachedMedia\(\[\]\)\}/.test(codigo)
    && /\{!isWeel && <Accion icono="camara"/.test(codigo) && /\{!isWeel && <Accion\s+icono="galeria"/.test(codigo) && /\{!isWeel && <Accion icono="encuesta"/.test(codigo));
  check('W10) «Publicación» sigue siendo el compositor de escribir, con foto opcional: su cámara hace fotos y su galería no cambia',
    /const takePhoto[\s\S]{0,1600}mediaTypes: \['images'\]/.test(codigo) && /const pickImageFromGallery[\s\S]{0,5000}mediaTypes: \['images', 'videos'\]/.test(codigo));
  const entradas = [
    ['components/motores/TarjetaDeTitular.tsx', /const params = \{ kind, respondeA: \{ postId: post\.id, titular: post\.content \} \};[\s\S]{0,80}navegarEnLaRaiz\('Create', params\)/],
    ['navigation/NavegacionGlobal.tsx', /irARaiz\('Create', \{ kind \}\)/],
    ['screens/ReelsScreen.tsx', /navigate\(user \? 'Create' : 'Login', user \? \{ kind: 'weel' \} : undefined\)/],
    ['screens/HomeImpactoScreen.tsx', /navigate\('Create', \{ kind: 'weel' \}\)/],
  ];
  const sueltas = entradas.filter(([f, re]) => !re.test(leerCrudo(f))).map(([f]) => f);
  check('W11) toda entrada a crear un Weël llega al MISMO compositor con kind weel (sin compositores paralelos)', sueltas.length === 0, sueltas.join(' · '));
  const idiomas = fs.readdirSync(path.resolve(here, '../../i18n/textos')).filter((d) => fs.existsSync(path.resolve(here, '../../i18n/textos', d, 'composer.ts')));
  const claves = ['weelPickTitle', 'weelRecord', 'weelRecordDesc', 'weelRecordUnavailable', 'weelUpload', 'weelUploadDesc', 'weelNeedsVideo', 'weelChangeVideo', 'weelVideoLabel', 'weelRecordStart', 'weelRecordStop', 'weelRecordCounter', 'weelFlipCamera', 'weelCameraNeeded', 'weelAllow', 'weelRecordFailed', 'galleryForVideos'];
  const huecos = idiomas.flatMap((l) => { const t = leerCrudo('i18n/textos/' + l + '/composer.ts'); return claves.filter((k) => !new RegExp('\\b' + k + ':').test(t)).map((k) => l + ':' + k); });
  check('W12) los textos del paso del vídeo existen en los ' + idiomas.length + ' diccionarios, y «Weël» no se traduce',
    idiomas.length === 42 && huecos.length === 0
    && idiomas.every((l) => /weelPickTitle: '[^']*Weël/.test(leerCrudo('i18n/textos/' + l + '/composer.ts'))), huecos.slice(0, 6).join(' '));

  /*
   * ─── «PONERTE COMO <TU PERFIL WEË>»: WITE como OPCIÓN (decisión del dueño, 2026-11-28) ─────────────────────────
   * Sustituye a «WITE por defecto» del mismo día: «lo que irá POR DEFECTO al filmar con el Perfil Weë es el filtro
   * gratuito de AVATAR EN VIVO (MediaPipe en el dispositivo). WITE pasa a ser una OPCIÓN, no el paso por defecto. Y la
   * duración con el Perfil Weë vuelve a ser 30 s; los 15 s solo aplican si la persona elige transformar con WITE.»
   */
  const ponerte = soloCodigo(leerCrudo('components/crear/PonerteComoPerfilWee.tsx'));
  check('W13) la opción solo existe con el Perfil Weë activo y en un Weël (con el Perfil Real el vídeo va tal cual)',
    /const caraWee = isWeel && activeProfileType === 'hidi' && !!userProfile\?\.uid;/.test(codigo)
    && /const ofrecerPonerte = caraWee && !!videoDelWeel && !videoDelWeel\.assetId && pasoWite === 'cerrado';/.test(codigo)
    && /const mostrarPonerte = caraWee && !!videoDelWeel && !videoDelWeel\.assetId && pasoWite === 'abierto';/.test(codigo));
  check('W14) NO por defecto: tras elegir el vídeo se va a la descripción (estado inicial «cerrado»); el paso solo se abre al tocar la opción',
    /useState<'cerrado' \| 'abierto' \| 'hecho'>\('cerrado'\)/.test(codigo) && /onPress=\{\(\) => setPasoWite\('abierto'\)\}/.test(codigo)
    && /!mostrarPonerte && renderPublicar\(\)/.test(codigo) && /useEffect\(\(\) => \{ if \(!videoDelWeel\) setPasoWite\('cerrado'\); \}, \[videoDelWeel\]\);/.test(codigo));
  /* WITE admite hasta 30 s (dueño, 2026-11-28): la opción ya no avisa de los 15 s; lo decide el servidor con Seedance 2.0 / 2.5. */
  check('W14b) la opción es discreta y clara: dice que es IA y cuesta Credits (WITE admite hasta 30 s, la opción no pide recortar)',
    /\{ofrecerPonerte && userProfile \? \(/.test(codigo) && /t\('weels\.ponerteOptionHint'\)/.test(codigo) && !/ponerteTooLong/.test(codigo));
  check('W15) «Publicar sin transformar» a un toque, en todas las fases, dice que se verá la cara real y vuelve a la descripción',
    /onSinTransformar=\{\(\) => setPasoWite\('cerrado'\)\}/.test(codigo) && /t\('weels\.ponerteWithout'\)/.test(ponerte) && /t\('weels\.ponerteWithoutNote'\)/.test(ponerte)
    && (ponerte.match(/\{salida\}/g) || []).length === 3 && /principal\(t\('weels\.ponerteWithout'\), sinTransformar\)/.test(ponerte));
  check('W15b) con el Perfil Weë la cámara graba hasta MAX_WEEL_SEC (30 s) y el texto de «Grabar» lo dice; hay un enganche para el avatar en vivo por defecto',
    /maxSegundos=\{topeDelGrabador\}/.test(codigo) && !/maxSegundos=\{caraWee/.test(codigo)
    && /'composer\.weelRecordDesc' : 'composer\.weelRecordUnavailable', \{ segundos: maxVideoDurationSeconds \}/.test(codigo)
    && /ENGANCHE · AVATAR EN VIVO/.test(crudo) && /poc\/avatar-en-vivo/.test(crudo));
  check('W16) WITE tal cual: personajes → subirOriginal → cotizar → ejecutar → seguir → decidir; ni otro motor ni Credits calculados aquí',
    ['personajes()', 'subirOriginal(', 'cotizar(', 'ejecutar(', 'seguir(', "decidir(trabajo.jobId, 'aceptado')", 'cancelar('].every((x) => ponerte.includes('witeService.' + x))
    && !/httpsCallable|fetch\(|creditsFor|priceVideo|spendCredits/.test(ponerte));
  check('W17) el precio llega del servidor ANTES de gastar, y no se puede transformar sin precio, sin consentimiento o sin saldo',
    /const puedeTransformar = !!peticion && soyYo && losDemas && precio !== null && !cotizando && !sinSaldo && !subiendo;/.test(ponerte)
    && /if \(!peticion \|\| precio === null\) return;/.test(ponerte) && /witeService\.ejecutar\(peticion, precio\)/.test(ponerte));
  check('W18) sin saldo lo dice y ofrece comprar (o publicar sin transformar)',
    /sinSaldo \? avisoCaja\(t\('weels\.witeNoBalance'\)\)/.test(ponerte) && /navigation\.navigate\('CreditStore'\)/.test(ponerte));
  check('W19) hasta 30 s cotiza el servidor (Seedance 2.5 de más de 15 s); solo si 2.5 no tiene tarifa (price_pending) vuelven las salidas de 15 s: recortar (iOS), grabar uno de 15 s (esa toma baja el tope y reabre el paso) o publicar tal cual',
    /const topeVigente = tope15 \? DURACION_SIN_MODELO_LARGO : DURACION_MAXIMA_DE_WITE;/.test(ponerte) && /const largo = video\.segundos > topeVigente;/.test(ponerte)
    && /t\('weels\.ponerteTooLong'/.test(ponerte) && /t\('weels\.ponerteTrim'/.test(ponerte) && /t\('weels\.ponerteRecordShort'/.test(ponerte)
    && /setTopeDelGrabador\(DURACION_SIN_MODELO_LARGO\); reabrirWite\.current = true; grabarVideoDelWeel\(\);/.test(codigo)
    && /if \(reabrirWite\.current\) \{ reabrirWite\.current = false; setPasoWite\('abierto'\); \}/.test(codigo)
    && /const recortarParaWite = Platform\.OS === 'ios'/.test(codigo) && /videoMaxDuration: DURACION_SIN_MODELO_LARGO/.test(codigo));
  check('W20) si falla: el reembolso lo hace el motor y aquí solo se dice si hubo reserva; se puede reintentar o publicar sin transformar',
    /setReembolsado\(tr\.status === 'FAILED' && \(tr\.reservedCredits \?\? 0\) > 0\)/.test(ponerte) && /'weels\.witeRetry'/.test(ponerte));
  check('W21) sin WITE en el entorno (puerta cerrada, sin claves o sin servidor) el paso dice que no está disponible y deja publicar tal cual',
    /if \(r\.status !== 'OK'\) \{ setFase\('noDisponible'\); return; \}/.test(ponerte) && /\.catch\(\(\) => \{ if \(vivo\) setFase\('noDisponible'\); \}\)/.test(ponerte) && /'weels\.ponerteUnavailable'/.test(ponerte));
  check('W22) vista previa transformada ANTES de publicar: «Usar este video» acepta en WITE y pone el resultado (con su ficha) en el Weël; una muestra no se usa',
    /principal\(t\('weels\.witeUse'\), usar, trabajo\.demo \|\| !trabajo\.outputUrl, ocupado\)/.test(ponerte) && /onUsar\(trabajo\.outputUrl, trabajo\.outputAssetId\)/.test(ponerte)
    && /\.\.\.\(assetId \? \{ assetId \} : \{\}\) \}\]\);\s*setPasoWite\('hecho'\);/.test(codigo));
  const clavesPonerte = ['ponerteTitle', 'ponerteIntro', 'ponerteWithout', 'ponerteWithoutNote', 'ponerteTooLong', 'ponerteTrim', 'ponerteRecordShort', 'ponerteUnavailable', 'ponerteRefunded', 'ponerteDone', 'ponerteOptionHint'];
  const huecosPonerte = idiomas.flatMap((l) => { const t = leerCrudo('i18n/textos/' + l + '/weels.ts'); return clavesPonerte.filter((k) => !new RegExp('\\b' + k + ':').test(t)).map((k) => l + ':' + k); });
  check('W23) los textos del paso «Ponerte como…» en los ' + idiomas.length + ' diccionarios, con «Credits» sin traducir', idiomas.length === 42 && huecosPonerte.length === 0
    && idiomas.every((l) => /ponerteRefunded: '[^']*Credits/.test(leerCrudo('i18n/textos/' + l + '/weels.ts')) && /ponerteOptionHint: '[^']*Credits/.test(leerCrudo('i18n/textos/' + l + '/weels.ts'))), huecosPonerte.slice(0, 6).join(' '));
}

console.log(failures ? `\n${failures} comprobación(es) fallaron` : '\nCompositor global: un compositor, diez fotos, quince segundos y los destinos que elija quien publica');
process.exit(failures ? 1 : 0);
