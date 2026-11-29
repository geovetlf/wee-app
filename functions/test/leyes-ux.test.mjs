/*
 * LAS LEYES DE UX APLICADAS (decisión del dueño, 2026-11-27: implementar las recomendaciones de la auditoría de las 15
 * leyes de UX, `_auditoria-ux-2026-11-27/04-leyes/INFORME.md`). Sin emuladores ni red: se lee el código y se cargan las
 * piezas puras. Cada bloque es el «Criterio» comprobable de un principio del informe.
 *
 *   §2.1  Tesler ............ la hoja + ofrece solo lo que cambia el resultado; el límite del Weël es una constante.
 *   §2.2  Carga cognitiva ... ningún destino se repite más de dos veces en una misma pantalla (las tocadas aquí).
 *   §2.3  Proximidad ........ precio y saldo en un bloque, pegados al botón que cobra; la flecha de la caja no crea (QA-11);
 *                             la regla del Weël, fuera del campo de texto.
 *   §2.4  Pico y final ...... «Compartir fuera» activo con el enlace en el resultado; ni watermark ni «música» prometidos.
 *   §2.6  Similitud ......... Credits no usa el icono de MyWeës; la hoja + no repite los iconos de crear con IA; WeëAI por t().
 *   §2.10 Reconocer ......... pista de la pulsación larga una vez; «Credits» escrito por t() junto a ẄC en pantallas anchas.
 *   §2.11 Parkinson ......... la duración inicial nunca es el máximo.
 *   §2.12 Región común ...... Ajustes en seis regiones sin repetir; Tus secciones en grupos de ≤10.
 *   §2.13 Efecto por defecto  «Mostrar mi idea» apagado al publicar «Editar mi foto».
 *   §2.14 Usuario activo .... sugerencia en contexto bajo los titulares de recetas y viajes; «Cómo lo hice» nombra la capacidad.
 *   i18n ................... toda clave usada existe en es y en, salvo las PENDIENTES que añade el equipo de i18n.
 *
 * Lo que NO prueba —la pantalla pintada a 360 y 1440, RTL, el globo de la pista en un teléfono— es de un navegador.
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
const codigo = (rel) => sinComentarios(leer(rel));

const HOJA = codigo('components/CreateSheet.tsx');
const CREAR = codigo('screens/CreateScreen.tsx');
const PUBLICAR = codigo('screens/CrearPublicacionScreen.tsx');
const HOJA_PUBLICAR = codigo('components/crear/HojaDePublicar.tsx');
const PIEZAS = codigo('components/crear/PiezasDeCrear.tsx');
const AJUSTES = codigo('screens/SettingsScreen.tsx');
const SECCIONES = codigo('screens/PreferenciasDeContenidoScreen.tsx');
const PILDORA = codigo('components/CreditsPill.tsx');
const BARRA = codigo('components/BarraInferior.tsx');
const TITULAR = codigo('components/motores/TarjetaDeTitular.tsx');
const COMO = codigo('components/HowIMadeIt.tsx');
const HOOK = codigo('hooks/useCrearPublicacion.ts');
const PORTADA = codigo('components/weeai/PortadaWeeAi.tsx');
const LANZAMIENTO = leer('constants/weeAiLanzamiento.ts');

const MOTORES = cargar('constants/motoresDeContenido.ts');
const PUB = cargar('utils/publicacionDeWeeAi.ts');

/* ── §2.1 Tesler ─────────────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.1 Tesler ──');
const opciones = [...(HOJA.match(/const OPTIONS[\s\S]*?\];/)?.[0] ?? '').matchAll(/kind: '(\w+)'/g)].map((m) => m[1]);
check('T1) la hoja + ofrece Publicación, Weël y Encuesta (y «Crear con IA» aparte); ya no Imagen, Video, Texto ni Pregunta',
  JSON.stringify(opciones) === '["post","weel","poll"]' && /onPress=\{onOpenCreator\}/.test(HOJA), opciones.join(' · '));
check('T2) cada opción cambia el compositor: Weël → tope de duración e `isWeel`; Encuesta → la encuesta ya montada',
  /const isWeel = presetKind === 'weel'/.test(CREAR) && /isWeel/.test(CREAR.slice(CREAR.indexOf('notifyVideoTooLong')))
  && /const abreEncuesta = presetKind === 'poll'/.test(CREAR) && (CREAR.match(/abreEncuesta/g) || []).length >= 3);
check('T3) `grep "maxVideoDurationSeconds = [0-9]"` no da resultados: el tope es MAX_WEEL_SEC',
  !/maxVideoDurationSeconds = [0-9]/.test(CREAR) && /maxVideoDurationSeconds = MAX_WEEL_SEC/.test(CREAR));

/* ── §2.2 Carga cognitiva ────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.2 Carga cognitiva ──');
const repetidos = Object.entries({ HOJA, PUBLICAR, AJUSTES, SECCIONES, TITULAR, BARRA }).flatMap(([nombre, src]) => {
  const cuenta = {};
  for (const m of src.matchAll(/navigate(?:EnLaRaiz)?\(\s*'(\w+)'/g)) cuenta[m[1]] = (cuenta[m[1]] || 0) + 1;
  return Object.entries(cuenta).filter(([, n]) => n > 2).map(([d, n]) => `${nombre}:${d}×${n}`);
});
check('C1) ningún destino se repite más de dos veces en una misma pantalla de las tocadas', repetidos.length === 0, repetidos.join(' · '));
check('C2) Ajustes ya no repite la cabecera «Cuenta»', (AJUSTES.match(/t\('settings\.sectionAccount'\)/g) || []).length === 1);

/* ── §2.3 Proximidad ─────────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.3 Proximidad ──');
const pie = PUBLICAR.slice(PUBLICAR.indexOf('const pieEligiendo'), PUBLICAR.indexOf('const brillo'));
check('P1) «Costará N» y «Tienes M» en el MISMO bloque (TarjetaDePrecio con `saldo`), pegado al botón Crear del pie',
  /<TarjetaDePrecio[\s\S]{0,500}saldo=\{saldo\}[\s\S]{0,400}\/>\s*<BotonPrincipal texto=\{textoBotonCrear\}/.test(pie)
  && /saldo \? <Text/.test(PIEZAS) && /saldo\?: string/.test(PIEZAS));
check('P2) el saldo ya no va suelto en el pie, ni el precio en el cuerpo', !/publicar\.tienes/.test(pie) && !/<TarjetaDePrecio/.test(PUBLICAR.slice(0, PUBLICAR.indexOf('const pieEligiendo'))));
check('P3) QA-11: la flecha de la caja no crea, y el botón que cobra lleva la cifra del servidor',
  /onEnviar=\{\(\) => undefined\}/.test(PUBLICAR) && !/onEnviar=\{c\.crear\}/.test(PUBLICAR)
  && /textoBotonCrear = precio\.estado === 'listo' && precio\.credits != null[^;]*t\('studio\.worldCreateFor', \{ credits: n\(precio\.credits\) \}\)/.test(PUBLICAR));
const campo = CREAR.slice(CREAR.indexOf('const renderTextInput'), CREAR.indexOf('const renderTextInput') + 3000);
/* Desde el 2026-11-28 (un Weël es un vídeo, decisión del dueño) la regla va en el paso 1, bajo «Elige el vídeo», antes de cualquier campo.
 * Entre el vídeo y el campo puede ir el paso OPCIONAL «Ponerte como tu Perfil Weë» (WITE, dueño 2026-11-28: no por defecto). */
const elegirVideo = CREAR.slice(CREAR.indexOf('const renderElegirVideo'), CREAR.indexOf('const renderVideoDelWeel'));
check('P4) la regla del Weël va fuera del campo de texto (en el paso del vídeo, bajo su título)',
  !/formatoWeelDesc|weelHint/.test(campo.slice(0, campo.indexOf('weels.motorSobre'))) && /composer\.weelPickTitle[\s\S]{0,200}publicar\.formatoWeelDesc/.test(elegirVideo)
  && /\{eligiendoVideo \? renderElegirVideo\(\) : (?:mostrarPonerte[\s\S]{0,2500}?\) : )?\([\s\S]{0,120}\{renderTextInput\(\)\}/.test(CREAR));
check('P5) los avisos de permiso y de mención van junto a lo que explican, no apilados en el pie',
  !/avisoPermiso|seMencionara/.test(pie) && /avisoPermiso/.test(PUBLICAR) && /seMencionara/.test(PUBLICAR));

/* ── §2.4 Pico y final ───────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.4 Pico y final ──');
const pieResultado = PUBLICAR.slice(PUBLICAR.indexOf('const pieResultado'), PUBLICAR.indexOf('const renderError'));
check('F1) «Compartir fuera» activo en el resultado (solo se apaga en la demo) y comparte el ENLACE con compartirFueraDeWee',
  /texto=\{t\('publicar\.compartirFuera'\)\}[^\n]*onPress=\{\(\) => \{ setCompartirAlPublicar\(true\); setHoja\(accionPrincipal\); \}\} deshabilitado=\{resultado\.demo\}/.test(pieResultado)
  && !/compartirFueraPronto/.test(PUBLICAR) && /import \{ compartirFueraDeWee \} from '\.\.\/utils\/compartirFuera'/.test(PUBLICAR)
  && /if \(compartirAlPublicar\) \{[^}]*compartirFueraDeWee\(postId, t\('common\.share'\), idioma\)/.test(PUBLICAR));
const ES = cargar('i18n/textos/es/index.ts').es;
const EN = cargar('i18n/textos/en/index.ts').en;
const plano = (dic) => Object.fromEntries(Object.entries(dic).flatMap(([m, v]) => Object.entries(v).map(([k, s]) => [`${m}.${k}`, s])));
const PES = plano(ES);
const PEN = plano(EN);
const archivosApp = ['components/CreateSheet.tsx', 'screens/CreateScreen.tsx', 'screens/CrearPublicacionScreen.tsx', 'components/crear/HojaDePublicar.tsx', 'components/HowIMadeIt.tsx', 'screens/HelpScreen.tsx'];
const usadas = new Set(archivosApp.flatMap((f) => [...codigo(f).matchAll(/t\(\s*'([\w.]+)'/g)].map((m) => m[1])));
const prometen = Object.entries(PES).filter(([, v]) => /watermark|marca de agua/i.test(v)).map(([k]) => k);
check('F2) ninguna clave que promete un watermark (es) la usa la app (`grep -i "watermark|marca de agua"`)',
  prometen.every((k) => !usadas.has(k)), prometen.filter((k) => usadas.has(k)).join(' · ') || `sin usar: ${prometen.join(' · ') || '—'}`);
check('F3) la hoja + no promete «música»: ya no usa `composer.needAiToolNote`', !/needAiToolNote/.test(HOJA) && /t\('publicar\.heroSub'\)/.test(HOJA));

/* ── §2.6 Similitud ──────────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.6 Similitud ──');
check('S1) la cápsula de Credits no usa `capas` (el icono de MyWeës): usa `credits`, el del menú',
  !/name="capas"/.test(PILDORA) && /IconoWee name="credits"/.test(PILDORA));
const iconosHoja = [...(HOJA.match(/const OPTIONS[\s\S]*?\];/)?.[0] ?? '').matchAll(/icono: '(\w+)'/g)].map((m) => m[1]);
check('S2) subir ≠ crear con IA: la hoja + no usa galería ni claqueta (los de crear con IA en WeëAI)',
  !iconosHoja.some((i) => i === 'galeria' || i === 'claqueta') && /icono: 'galeria'|name: 'galeria'|'galeria'/.test(PORTADA + leer('components/weeai/PuertasDePortada.tsx')), iconosHoja.join(' · '));
check('S3) WeëAI se nombra con su clave en la hoja +, no escrito a mano («Weë AI»)', !/>Weë AI /.test(HOJA) && /\{t\('nav\.weeAi'\)\} \{dir\.flecha\.siguiente\}/.test(HOJA));
check('S4) el compositor se titula con su tipo (Publicación · Weël · Encuesta)', /t\(isWeel \? 'composer\.kindWeel' : abreEncuesta \? 'composer\.poll' : 'composer\.kindPost'\)/.test(CREAR));

/* ── §2.10 Reconocer mejor que recordar ──────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.10 Reconocer ──');
check('R1) la pulsación larga de la cara tiene pista la primera vez (recordada en el aparato) y el gesto la retira',
  /CLAVE_PISTA_MANTENER = 'wee\.pista\.mantenerCara\.v1'/.test(BARRA) && /AsyncStorage\.getItem\(CLAVE_PISTA_MANTENER\)/.test(BARRA)
  && /AsyncStorage\.setItem\(CLAVE_PISTA_MANTENER, '1'\)/.test(BARRA) && /t\('nav\.holdForFaces'\)/.test(BARRA) && /setPista\(false\); onMantener/.test(BARRA));
check('R2) «Credits» junto a ẄC en pantallas anchas, por t() (nunca escrito a mano)',
  /const conNombre = anchoDePantalla >= 768/.test(PILDORA) && /conNombre && <Text[^\n]*t\('menu\.credits'\)/.test(PILDORA) && !/>Credits</.test(PILDORA));

/* ── §2.11 Parkinson ─────────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.11 Parkinson ──');
const inicial = HOOK.match(/useState<EleccionDeCreacion>\(\{([^}]*)\}\)/)?.[1] ?? '';
const durWeel = PUB.duracionesDisponibles(true);
check('K1) la duración inicial es «Que Weë elija», nunca el máximo del Weël',
  /duracion: 'auto'/.test(inicial) && durWeel[0] === 'auto' && !inicial.includes('MAX_WEEL_SEC'), `${inicial.trim()} · opciones ${durWeel.join('/')}`);

/* ── §2.12 Región común ──────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.12 Región común ──');
const cabeceras = [...AJUSTES.matchAll(/t\('(settings\.section\w+|cuenta\.sectionDanger)'\)/g)].map((m) => m[1]);
check('G1) Ajustes en 5–6 regiones con cabecera, sin repetir ninguna', cabeceras.length >= 5 && cabeceras.length <= 6 && new Set(cabeceras).size === cabeceras.length, cabeceras.join(' · '));
const trozos = AJUSTES.split(/<View style=\{styles\.section\}>/).slice(1);
const masDeDiez = trozos.map((t) => (t.match(/renderSettingItem\(/g) || []).length).filter((n) => n > 10);
check('G2) ninguna región de Ajustes pasa de 10 filas', masDeDiez.length === 0 && trozos.length === cabeceras.length, trozos.map((t) => (t.match(/renderSettingItem\(/g) || []).length).join('/'));
const ids = MOTORES.SECCIONES_VISIBLES.map((s) => s.id);
const enGrupos = MOTORES.GRUPOS_DE_SECCIONES.flatMap((g) => g.secciones);
check('G3) Tus secciones: cada sección en un grupo y en uno solo; 5–6 grupos de ≤10',
  enGrupos.length === ids.length && new Set(enGrupos).size === enGrupos.length && ids.every((id) => enGrupos.includes(id))
  && MOTORES.GRUPOS_DE_SECCIONES.length >= 5 && MOTORES.GRUPOS_DE_SECCIONES.length <= 6 && MOTORES.GRUPOS_DE_SECCIONES.every((g) => g.secciones.length <= 10),
  MOTORES.GRUPOS_DE_SECCIONES.map((g) => `${g.id}:${g.secciones.length}`).join(' '));
check('G4) y la pantalla pinta los grupos con su cabecera (no la lista plana)', /GRUPOS_DE_SECCIONES\.map\(/.test(SECCIONES) && /accessibilityRole="header">\{t\(g\.clave\)\}/.test(SECCIONES) && !/\{SECCIONES_VISIBLES\.map\(/.test(SECCIONES));

/* ── §2.13 Efecto por defecto ────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.13 Efecto por defecto ──');
check('D1) «Mostrar mi idea» empieza apagado en «Editar mi foto» (encendido en lo demás) y vuelve a su valor al abrir',
  /mostrarIdeaInicial = true/.test(HOJA_PUBLICAR) && /useState\(mostrarIdeaInicial\)/.test(HOJA_PUBLICAR) && /setMostrarIdea\(mostrarIdeaInicial\)/.test(HOJA_PUBLICAR)
  && /mostrarIdeaInicial=\{tipo !== 'editar'\}/.test(PUBLICAR));

/* ── §2.14 Paradoja del usuario activo ───────────────────────────────────────────────────────────────────────── */
console.log('\n── §2.14 Usuario activo ──');
const sorpresasIds = [...LANZAMIENTO.matchAll(/\{ id: '(\w+)', icono:/g)].map((m) => m[1]);
check('U1) recetas y viajes llevan su sugerencia, y apunta a una función sorpresa REAL del catálogo (Chef, Travel)',
  MOTORES.SUGERENCIA_DE_SECCION.recetas?.sorpresa === 'chef' && MOTORES.SUGERENCIA_DE_SECCION.viajes?.sorpresa === 'travel'
  && Object.values(MOTORES.SUGERENCIA_DE_SECCION).every((s) => sorpresasIds.includes(s.sorpresa)), sorpresasIds.join(' · '));
check('U2) la tarjeta del titular la abre por el mismo camino que el chip de la portada (sin ruta nueva ni precio)',
  /useAbrirSorpresa\(\)/.test(TITULAR) && /abrirSorpresa\(sorpresa\)/.test(TITULAR) && !/credits|Credits/.test(TITULAR.slice(TITULAR.indexOf('{sorpresa && sugerencia'), TITULAR.indexOf('{weels.length > 0'))));
check('U3) «Cómo lo hice» nombra la capacidad: WeëChef → Recetas, WeëTravel → Viajes; lo de siempre, sin cambios',
  PUB.claveDeCapacidad(['WeëChef']) === 'weels.motorSeccion_recetas' && PUB.claveDeCapacidad(['Weë Travel']) === 'weels.motorSeccion_viajes'
  && PUB.claveDeCapacidad(['WeëAI']) === undefined && /claveDeCapacidad\(post\.aiTools\)/.test(COMO));

/* ── i18n ────────────────────────────────────────────────────────────────────────────────────────────────────── */
console.log('\n── i18n (CLAUDE.md regla 8) ──');
/*
 * Las claves NUEVAS que este trabajo necesita y que añade el equipo de i18n (no se tocan `i18n/textos/**` desde aquí).
 * Mientras falten, el traductor enseña su texto de emergencia legible. En cuanto existan en es y en, siguen pasando.
 */
const PENDIENTES = ['nav.holdForFaces', ...MOTORES.GRUPOS_DE_SECCIONES.map((g) => g.clave)];
const tocados = ['components/CreateSheet.tsx', 'screens/CrearPublicacionScreen.tsx', 'components/crear/HojaDePublicar.tsx', 'components/crear/PiezasDeCrear.tsx',
  'screens/SettingsScreen.tsx', 'screens/PreferenciasDeContenidoScreen.tsx', 'components/CreditsPill.tsx', 'components/BarraInferior.tsx',
  'components/motores/TarjetaDeTitular.tsx', 'components/HowIMadeIt.tsx'];
const claves = new Set([
  ...tocados.flatMap((f) => [...codigo(f).matchAll(/\bt\(\s*'([\w.]+)'/g)].map((m) => m[1])),
  ...Object.values(MOTORES.SUGERENCIA_DE_SECCION).map((s) => s.claveDetalle),
  'weels.motorSeccion_recetas', 'weels.motorSeccion_viajes', 'weeai.filterFashion', 'publicar.formatoWeelDesc',
]);
/* Un plural vive como `clave_one` / `clave_other`: existe si existe su forma `_other`. */
const existe = (P, k) => P[k] !== undefined || P[`${k}_other`] !== undefined;
const faltan = [...claves].filter((k) => !PENDIENTES.includes(k) && (!existe(PES, k) || !existe(PEN, k)));
check('I1) toda clave que usan los archivos tocados existe en es y en (salvo las pendientes declaradas)', faltan.length === 0, faltan.join(' · '));
const pendientesSinCrear = PENDIENTES.filter((k) => !existe(PES, k) || !existe(PEN, k));
console.log(`  · claves pendientes del equipo de i18n: ${pendientesSinCrear.length ? pendientesSinCrear.join(' · ') : 'ninguna'}`);

console.log(`\n${total - fallos}/${total} comprobaciones`);
process.exit(fallos ? 1 : 0);
