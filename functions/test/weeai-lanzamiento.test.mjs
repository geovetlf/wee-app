/*
 * EL ALCANCE DE WEËAI EN EL LANZAMIENTO (decisión del dueño, 2026-11-27, con su aclaración del mismo día). Sin emuladores ni red.
 *
 * WeëAI sirve para crear Weëls, subir/crear imágenes y cambiar la foto del Perfil Real o del Perfil Weë. Lo que se fija:
 *
 *   A · Weë Music, Weë Design y Weë Filmmaker NO son alcanzables: ni en MyWeës, ni en Herramientas, ni en el Studio
 *       antiguo, ni en una Weë Page, ni por la dirección (rutas y enlaces condicionados a su puerta, cerrada), ni por la
 *       derivación de Weë Brain; y las secciones retiradas que llegan a `Specialist` o a `CreatorFlow` vuelven a la portada.
 *   B · Weë Chef y Weë Travel son funciones sorpresa A LA VISTA: chips discretos en la portada de WeëAI (y filas en
 *       Herramientas) que abren la función REAL —la conversación guiada con su `preset` de siempre—; de Travel, nunca la
 *       demo (sus pantallas no tienen ruta).
 *   C · La caja de la portada sin tipo abre el chat de Weë Brain (que deriva) con lo escrito en su caja, sin enviarlo.
 *   D · Los rótulos de después de crear (Historial, derivación) dicen «Imagen / Video corto / Editar mi foto», nunca
 *       «WeëDesign» ni «WeëMusic».
 *
 * Lo que NO prueba —la pantalla pintada, el foco, RTL, el ancho de 320— es de un navegador: va en el informe.
 */
import { crearCargador, leer, sinComentarios } from './filmmaker-cliente.mjs';

let fallos = 0;
let total = 0;
const check = (nombre, ok, detalle = '') => {
  total++;
  if (!ok) fallos++;
  console.log(`${ok ? '✔' : '✘'} ${nombre}${detalle ? ` — ${detalle}` : ''}`);
};

const cargar = crearCargador({});
const L = cargar('constants/weeAiLanzamiento.ts');
const M = cargar('utils/myWees.ts');
const SE = cargar('constants/studioExperiences.ts');

const codigo = (rel) => sinComentarios(leer(rel));
const pila = codigo('navigation/MainStackNavigator.tsx');
const app = codigo('App.tsx');

/* ── A · Music, Design y Filmmaker fuera ─────────────────────────────────────────────────────────────────────── */
console.log('\n── A · Music, Design y Filmmaker no se alcanzan ──');
check('A1) el catálogo del lanzamiento retira exactamente Music y Design, y sus puertas están cerradas',
  JSON.stringify([...L.EXPERIENCIAS_RETIRADAS].sort()) === '["design","music"]' && L.WEE_DESIGN_EN_LA_APP === false && L.TRAVEL_DEMO_EN_LA_APP === false
  && SE.FILMMAKER_EN_LA_APP === false && SE.MUNDO_3D_EN_LA_APP === false);
check('A2) la pila solo registra Production, Mundo3D, Design, Filmmaker y Travel (demo) tras su puerta',
  /\{FILMMAKER_EN_LA_APP && <Stack\.Screen name="Production"/.test(pila)
  && /\{MUNDO_3D_EN_LA_APP && <Stack\.Screen name="Mundo3D"/.test(pila)
  && /\{WEE_DESIGN_EN_LA_APP && <Stack\.Screen name="Design"/.test(pila)
  && /\{FILMMAKER_EN_LA_APP && <Stack\.Screen name="Filmmaker"/.test(pila)
  && /\{TRAVEL_DEMO_EN_LA_APP && <Stack\.Screen name="Travel"/.test(pila)
  && !/^\s*<Stack\.Screen name="(Production|Mundo3D|Design|Filmmaker|FilmmakerTandas|Travel)"/m.test(pila));
check('A3) y la web tampoco les da dirección sin su puerta (/design, /travel/…, /studio/produccion, /weeai/filmmaker)',
  /\.\.\.\(WEE_DESIGN_EN_LA_APP \? \{ Design: 'design' \} : \{\}\)/.test(app)
  && (app.match(/\.\.\.\(TRAVEL_DEMO_EN_LA_APP \? \{ Travel:/g) || []).length === 2
  && /\.\.\.\(FILMMAKER_EN_LA_APP \? \{ Production:/.test(app) && /\.\.\.\(MUNDO_3D_EN_LA_APP \? \{ Mundo3D:/.test(app)
  && !/^\s*(Design|Travel): /m.test(app));
check('A4) /weeai/seccion/music y /weeai/seccion/design vuelven a la portada de WeëAI; travel va a su conversación real',
  JSON.stringify(L.destinoDeSeccionCerrada('music')) === '{"ruta":"WeeCreator"}'
  && JSON.stringify(L.destinoDeSeccionCerrada('design')) === '{"ruta":"WeeCreator"}'
  && JSON.stringify(L.destinoDeSeccionCerrada('travel')) === '{"ruta":"CreatorFlow","params":{"experienceId":"travel"}}'
  && ['chef', 'business', 'brain', 'studio'].every((id) => L.destinoDeSeccionCerrada(id) === null));
const especialista = codigo('screens/SpecialistScreen.tsx');
check('A5) Specialist aplica ese destino ANTES de pintar nada (ni MusicScreen, ni DesignScreen, ni la portada demo de Travel)',
  /const cerrada = destinoDeSeccionCerrada\(id\);/.test(especialista) && /if \(cerrada\) return null;/.test(especialista)
  && especialista.indexOf('if (cerrada) return null;') < especialista.indexOf("if (id === 'music') return <MusicScreen />;")
  && especialista.indexOf('if (cerrada) return null;') < especialista.indexOf("if (id === 'design') return <DesignScreen />;"));
const flujo = codigo('screens/CreatorFlowScreen.tsx');
check('A6) CreatorFlow con una experiencia retirada (Music) vuelve a la portada; `design` NO se corta (por dentro es «Imagen»)',
  /export default enTemaOscuro\(FlujoDentroDelAlcance\)/.test(flujo) && /experienceId !== 'design' && estaRetirada\(experienceId\)/.test(flujo) && /navigation\.replace\('WeeCreator'\)/.test(flujo));
check('A7) MyWeës no ofrece ni lee Music, Design ni el Studio antiguo; un acceso viejo a ellas no abre nada',
  ['music', 'design', 'studio'].every((id) => !M.EXPERIENCIAS_DE_MYWEES.includes(id) && M.crearAcceso('experiencia', id) === null)
  && ['chef', 'travel', 'business', 'brain'].every((id) => M.EXPERIENCIAS_DE_MYWEES.includes(id))
  && M.leerMyWees(JSON.stringify({ v: 1, accesos: [{ tipo: 'experiencia', ref: 'music' }, { tipo: 'experiencia', ref: 'design' }] })).length === 0);
const herramientas = codigo('components/weeai/ListaDeHerramientas.tsx');
check('A8) Herramientas ya no tiene fila de Music, ni tras una bandera; la bandera queda en false fijo',
  !/music|MUSICA_EN_LA_UI|'notas'/.test(herramientas) && /export const MUSICA_EN_LA_UI: boolean = false;/.test(codigo('constants/weeExperiences.ts')));
const studio = codigo('screens/StudioScreen.tsx');
check('A9) el Studio antiguo no pinta la ficha ni la tarjeta de Filmmaker, ni la tarjeta de Design, sin sus puertas (QA-07)',
  /onFilmmaker=\{FILMMAKER_EN_LA_APP \? /.test(studio) && /\{FILMMAKER_EN_LA_APP \? <TarjetaFilmmaker/.test(studio)
  && /onDesign=\{WEE_DESIGN_EN_LA_APP \? /.test(studio) && !/onFilmmaker=\{\(\) =>/.test(studio) && !/onDesign=\{\(\) =>/.test(studio));
check('A10) una Weë Page no ofrece «Añadir escena» (la producción de Filmmaker) sin su puerta',
  /extraEscenas=\{FILMMAKER_EN_LA_APP && esMia && \(/.test(codigo('screens/WeePageScreen.tsx')));
const portada = codigo('components/weeai/PortadaWeeAi.tsx');
check('A11) la portada de WeëAI no nombra Music, Design ni Filmmaker',
  !/music|design|filmmaker|Music|Design|Filmmaker/.test(portada) && !/music|design|filmmaker|Production/i.test(codigo('components/weeai/SorpresasDeWeeAi.tsx')));
const brain = codigo('screens/BrainChatScreen.tsx');
check('A12) Weë Brain no propone una retirada y deriva Imagen/Video/Editar a su pantalla de crear, no al flujo con el nombre de Design',
  /!estaRetirada\(exp\.id\)/.test(brain) && /const tipo = tipoDeExperiencia\(exp\.id\);/.test(brain) && /navigation\.navigate\('CrearPublicacion', \{ tipo,/.test(brain));

/* ── B · Chef y Travel a la vista ────────────────────────────────────────────────────────────────────────────── */
console.log('\n── B · Chef y Travel: funciones sorpresa a la vista ──');
const sorpresas = L.SORPRESAS_DE_WEEAI;
const chef = sorpresas.find((s) => s.id === 'chef');
const travel = sorpresas.find((s) => s.id === 'travel');
check('B1) hay chips de Chef (foto de la nevera → receta), Travel (te arma el viaje), Moda y el avatar, y ninguno de una retirada',
  !!chef && !!travel && sorpresas.some((s) => s.id === 'moda') && sorpresas.some((s) => s.id === 'avatar')
  && !sorpresas.some((s) => s.destino.tipo !== 'avatar' && L.estaRetirada(s.destino.experienceId ?? s.destino.id)));
check('B2) Chef abre su conversación guiada con el preset `cook` de siempre (el que pide la foto); Travel, la suya con `plan` — nada de demo',
  chef.destino.tipo === 'flujo' && chef.destino.experienceId === 'chef' && chef.destino.preset.optionId === 'cook'
  && travel.destino.tipo === 'flujo' && travel.destino.experienceId === 'travel' && travel.destino.preset.optionId === 'plan');
const especialistas = codigo('constants/specialists.ts');
check('B3) esos preset son los de las tarjetas que ya existían (no se inventa un camino)',
  /optionId: 'cook'/.test(especialistas) && /questionId: 'what', optionId: 'plan'/.test(especialistas));
check('B4) los chips guardan CLAVES y existen en es y en en (regla 8)',
  sorpresas.every((s) => /^[a-zA-Z]+\.[a-zA-Z]+$/.test(s.clave)) && sorpresas.filter((s) => s.destino.tipo === 'flujo').every((s) => /^catalogo\./.test(s.destino.claveObjetivo))
  && ['es', 'en'].every((l) => ['chefAcIngredientsTitle', 'chefAcIngredientsGoal', 'travelAcPlanTitle', 'travelAcPlanGoal'].every((k) => new RegExp(`\\b${k}:`).test(leer(`i18n/textos/${l}/catalogo.ts`)))));
const chips = codigo('components/weeai/SorpresasDeWeeAi.tsx');
check('B5) la portada pinta la fila de chips bajo las puertas, con «Ver todos» → Herramientas, y reserva su alto (sigue cabiendo en una pantalla)',
  /<SorpresasDeWeeAi \/>/.test(portada) && portada.indexOf('<PuertasDePortada') < portada.indexOf('<SorpresasDeWeeAi />')
  && /- ALTO_DE_SORPRESAS -/.test(portada) && /navigation\.navigate\('Herramientas'\)/.test(chips)
  // Rótulo propio del chip, sin la flecha de `common.seeAll` («Ver todos →»): `weeai.verTodo`, añadido en los 42 idiomas con
  // la fila de sorpresas (aclaración del dueño, 2026-11-27).
  && /t\('weeai\.verTodo'\)/.test(chips));
check('B6) los chips son discretos y accesibles: contorno, sin dorado ni precio, 44 de toque, rol y nombre',
  /minHeight: 44/.test(chips) && /borderWidth: 1/.test(chips) && !/dorado|MARCA|credits|Credits/i.test(chips) && /accessibilityRole="button"/.test(chips) && /accessibilityLabel=\{texto\}/.test(chips));
check('B7) Herramientas ofrece también Chef y Travel con el mismo camino que los chips',
  /useAbrirSorpresa/.test(herramientas) && /\['chef', 'travel'\]/.test(herramientas));

/* ── C · La caja sin tipo ────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── C · La caja de la portada sin tipo va al chat de Weë Brain ──');
check('C1) sin tipo, la portada abre `Specialist { id: brain, goal }` (el chat, que deriva), no la plantilla `brain` del flujo',
  /navigation\.navigate\('Specialist', \{ id: 'brain', goal \}\)/.test(portada) && !/experienceId: 'brain'/.test(portada));
check('C2) el chat deja lo escrito en su caja y NO lo envía solo (sin precio a la vista no se envía)',
  /useState\(objetivoDeLaPortada\)/.test(brain) && !/send\(objetivoDeLaPortada/.test(brain) && !/sendText\(objetivoDeLaPortada/.test(brain));

/* ── D · Rótulos ─────────────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── D · Rótulos sin nombres retirados ──');
const t = (k) => `«${k}»`;
check('D1) Imagen, Video corto y Editar mi foto se rotulan con la clave de su puerta; Music, «WeëAI»; Chef, su nombre',
  L.rotuloDeExperiencia({ id: 'design', name: 'WeëDesign' }, t) === '«publicar.puertaImagen»'
  && L.rotuloDeExperiencia({ id: 'studio', name: 'WeëStudio' }, t) === '«publicar.puertaVideo»'
  && L.rotuloDeExperiencia({ id: 'photo', name: 'Weë Photo' }, t) === '«publicar.puertaEditar»'
  && L.rotuloDeExperiencia({ id: 'music', name: 'WeëMusic' }, t) === '«nav.weeAi»'
  && L.rotuloDeExperiencia({ id: 'chef', name: 'WeëChef' }, t) === 'WeëChef');
const historial = codigo('screens/HistorialScreen.tsx');
check('D2) el Historial rotula con esa función y abre lo creado para publicar en su pantalla (como un proyecto)',
  /rotuloDeExperiencia\(exp, t\)/.test(historial) && /esTrabajoParaPublicar\(job\.answers\)/.test(historial) && /navigate\('CrearPublicacion', \{ tipo, jobId: job\.id \}\)/.test(historial));
check('D3) el nombre visible ya no tiene WeëDesign ni WeëMusic',
  !/WeëDesign|WeëMusic/.test(codigo('constants/myWeesDestinos.ts')));

console.log(`\n${total - fallos}/${total} comprobaciones`);
process.exit(fallos ? 1 : 0);
