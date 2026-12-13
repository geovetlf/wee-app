/*
 * Weë AI: un nombre visible, y los identificadores técnicos intactos.
 *
 * Lo que la persona veía como "Weë Creator" pasa a llamarse Weë AI. NO es un
 * producto nuevo ni una experiencia más: es la misma área, la misma pantalla y
 * la misma ruta, con otro nombre delante.
 *
 * La grafía es "Weë AI" en toda la interfaz: las versales de "WEË AI" se
 * quedaron solo en el servidor, que es otra fase.
 *
 * Por eso esta prueba vigila las dos mitades del cambio:
 *
 *  · que el nombre VISIBLE sea Weë AI en todas partes —menú, marco de las
 *    pantallas, atajos, ayuda, Credits y mensajes de error—, y que ningún texto
 *    que lea una persona diga ya "Weë Creator";
 *  · que los IDENTIFICADORES sigan donde estaban —la ruta `WeeCreator`, el
 *    componente, el id `creator` del menú, las colecciones `creator*` y la
 *    carpeta del servidor—, porque son rutas, imports y datos ya guardados:
 *    renombrarlos no se vería y sí rompería cosas.
 *
 * El nombre viejo puede seguir apareciendo en comentarios y en identificadores;
 * lo que no puede es llegar a la pantalla.
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ruta = (p) => path.resolve(here, '../../' + p);
const leer = (p) => fs.readFileSync(ruta(p), 'utf8');

let failures = 0;
const check = (name, cond, extra = '') => {
  console.log((cond ? '✔ ' : '✘ ') + name + (extra ? ' — ' + extra : ''));
  if (!cond) failures++;
};

const NUEVO = 'Weë AI';
/*
 * El nombre viejo VISIBLE lleva espacio: "Weë Creator". Pegado —`WeeCreator`,
 * `WeeCreatorScreen`— es un identificador: la ruta, el import, el componente.
 * Esa diferencia es justo la que separa lo que hay que cambiar de lo que no.
 */
const NOMBRE_VIEJO = '(Weë|WEE|Wee) Creator';

/** Todo el código del cliente: lo que se ejecuta en el teléfono y en la web. */
const cliente = [];
for (const carpeta of ['screens', 'components', 'constants', 'navigation', 'hooks', 'contexts', 'utils', 'services']) {
  for (const nombre of fs.readdirSync(ruta(carpeta), { recursive: true })) {
    const archivo = carpeta + '/' + String(nombre).replace(/\\/g, '/');
    if (/\.tsx?$/.test(archivo)) cliente.push(archivo);
  }
}

console.log('\n── A · El nombre visible es Weë AI ──');
{
  /* El menú ☰ y la barra lateral leen su etiqueta de una sola fuente. */
  const menu = leer('constants/weeMenu.ts');
  /*
   * En el MENÚ la entrada se llama "Weë AI", como en todas partes.
   *
   * No es una excepción a la regla de la marca: es la misma regla. Las versales
   * son para cuando el área se anuncia como título —la miga de pan de sus
   * pantallas, el atajo de la hoja Crear—, y ahí siguen intactas, vigiladas por
   * las comprobaciones 2 y 3. En una lista de opciones, al lado de "Comunidades"
   * y "Guardados", es un destino más y se escribe como la marca.
   *
   * Entre el id y la etiqueta puede haber más campos —hoy el icono dibujado—.
   */
  /* Rediseño del 2026-11-15: el nombre VISIBLE del área es «WeëAI». Las pantallas de dentro conservan su rótulo hasta que se decida extenderlo. */
  check('1) la entrada del menú se llama WeëAI', /creator: \{ id: 'creator',[^}]*label: 'WeëAI' \}/.test(menu));
  /* Y no se ha colado el nombre viejo ni ninguna leyenda debajo. */
  check('1) sin la leyenda secundaria debajo del nombre',
    !/Tú eliges el resultado/.test(leer('components/DrawerMenu.tsx'))
    && !/creatorHint|creatorTitles/.test(leer('components/DrawerMenu.tsx')));
  /* Home 0+ (2026-11-24): WeëAI es una herramienta; en el ☰ y en la barra lateral es una FILA del catálogo, no una tarjeta. */
  check('1) y el ☰ y la barra lateral la pintan con la MISMA pieza: la fila «creator» del catálogo, que toma el nombre de su clave',
    /* Coordinación UX (dueño, 2026-11-28): «creator» es una fila más de WEE_MENU (bloque «Crear»), con su acción en los dos menús. */
    /'creator', 'projects', 'history', 'credits'/.test(leer('constants/weeMenu.ts')) && /creator: \{ onPress:/.test(leer('components/Sidebar.tsx')) && /creator: goWeeAi,/.test(leer('components/DrawerMenu.tsx'))
    && !/<TarjetaWeeAi/.test(leer('components/Sidebar.tsx')) && !/<TarjetaWeeAi/.test(leer('components/DrawerMenu.tsx'))
    && /t\('nav\.weeAi'\)/.test(leer('components/inicio/TarjetaWeeAi.tsx')) && /weeAi: 'WeëAI'/.test(leer('i18n/textos/es/nav.ts')) && /weeAi: 'WeëAI'/.test(leer('i18n/textos/en/nav.ts')));

  /* El marco de las pantallas: la miga de pan por defecto y el rótulo de arriba. */
  check('2) la miga de pan del marco dice Weë AI', new RegExp(`breadcrumb = '${NUEVO}'`).test(leer('components/creator/CreatorShell.tsx')));
  const conRotulo = ['screens/BrainChatScreen.tsx', 'screens/BusinessScreen.tsx', 'screens/CreatorFlowScreen.tsx', 'screens/ProjectsScreen.tsx', 'screens/WriterEditorScreen.tsx', 'screens/SpecialistScreen.tsx'];
  const sinRenombrar = conRotulo.filter((f) => !new RegExp(`🤖 ${NUEVO}`).test(leer(f)));
  check('2) y las pantallas que lo llevan encima, también', sinRenombrar.length === 0, sinRenombrar.join(' · '));

  /* Los atajos que llevan hasta ahí. */
  /* RTL (2026-11-04): el cheurón sale de dir.flecha.siguiente (› en LTR, ‹ en RTL); la marca se sigue mirando igual. */
  /* Leyes de UX §2.6 (decisión del dueño, 2026-11-27): el nombre sale de su clave (`nav.weeAi`, «WeëAI»), no escrito a mano con espacio. */
  check('3) el atajo de la hoja Crear', />\{t\('nav\.weeAi'\)\} \{dir\.flecha\.siguiente\}</.test(leer('components/CreateSheet.tsx')));
  /*
   * LA TARJETA DE LA COLUMNA DERECHA no lleva texto: lleva claves, desde la
   * fase 5C. Se mira la clave Y la frase, en los dos idiomas, porque el nombre
   * del sitio no se traduce.
   */
  check('3) la tarjeta de WeëAI (portada y menú; ya no se repite en la columna derecha), con su etiqueta para quien no ve',
    /accessibilityLabel=\{t\('nav\.openWeeAi'\)\}/.test(leer('components/inicio/TarjetaWeeAi.tsx'))
    && !/WeeCreator/.test(leer('components/RightSidebar.tsx'))
    && /\{t\('nav\.goToWeeAi'\)\}/.test(leer('screens/HistorialScreen.tsx'))
    && /openWeeAi: 'Abrir Weë AI'/.test(leer('i18n/textos/es/nav.ts'))
    && /goToWeeAi: 'Ir a Weë AI'/.test(leer('i18n/textos/es/nav.ts'))
    && /goToWeeAi: 'Go to Weë AI'/.test(leer('i18n/textos/en/nav.ts')));
  check('3) y la barra lateral de las pantallas de IA', new RegExp(`'grid-outline', '${NUEVO}', goCreator`).test(leer('components/creator/CreatorSidebar.tsx')));

  /* Lo que se lee en Ayuda, en Credits, al fallar algo y en lo que se publica. */
  /*
   * La Ayuda pasó al diccionario en la fase 6: la pantalla lleva claves y la
   * pregunta vive donde se traduce. Se mira ahí, y en los dos idiomas.
   */
  check('4) la Ayuda pregunta por Weë AI',
    leer('i18n/textos/es/help.ts').includes(`q3: '¿Cómo funciona ${NUEVO}?'`)
    && leer('i18n/textos/en/help.ts').includes(`q3: 'How does ${NUEVO} work?'`)
    && /question: 'help\.q3'/.test(leer('screens/HelpScreen.tsx')));
  /*
   * Las dos menciones pasaron al diccionario al migrar Credits: la pantalla ya
   * no lleva texto, lleva claves. Se cuentan donde están ahora, y en los dos
   * idiomas: el nombre del área no se traduce, así que tiene que aparecer igual
   * en español y en inglés.
   */
  check('4) los Credits hablan de Weë AI',
    (leer('i18n/textos/es/credits.ts').match(new RegExp(NUEVO, 'g')) || []).length === 2
    && (leer('i18n/textos/en/credits.ts').match(new RegExp(NUEVO, 'g')) || []).length === 2
    /*
     * 2026-11-04: la tienda es la de la demo YC (compra por importe). Ya no enseña «Precios de prueba…» ni la
     * letra pequeña de la recarga de prueba —la demo no los tiene—; en su sitio dice el lema de Weë AI. Las
     * dos menciones siguen contadas arriba en los diccionarios; aquí se fija lo que la pantalla dice ahora,
     * por su clave, y que las dos frases viejas no han vuelto a la tienda.
     */
    && /t\('weeai\.theMotto'\)/.test(leer('components/tienda/CompraPorImporte.tsx'))
    && !/t\('credits\.(testPrices|terms)'\)/.test(leer('components/tienda/CompraPorImporte.tsx') + leer('screens/CreditStoreScreen.tsx')));
  /* Los errores del servicio ya no llevan la frase dentro: llevan su clave, y
   * la frase —con la sección bien escrita— está en los dos diccionarios. */
  check('4) los errores del servicio, también',
    /* + Guest AI Gate (2026-10-07): `errAccountRequired` («Para crear contenido con Weë AI…») es la tercera. */
    ['es', 'en'].every((idioma) =>
      (leer('i18n/textos/' + idioma + '/weeai.ts').match(new RegExp("'[^'\n]*" + NUEVO + "[^'\n]*'", 'g')) || []).length === 3)
    && /return t\('weeai\.errNoAccount'\)/.test(leer('services/creatorService.ts'))
    && /return t\('weeai\.errOffline'\)/.test(leer('services/creatorService.ts')));
  /* Sale de su clave, en el idioma de quien publica; en español sigue diciendo lo mismo. */
  check('4) y lo que queda escrito al publicar una creación', /t\('composer\.aiProcessCreatedWith', \{ nombre \}\)/.test(leer('screens/CreatorFlowScreen.tsx'))
    && new RegExp(`aiProcessCreatedWith: 'Creado con \\{\\{nombre\\}\\} en ${NUEVO}'`).test(leer('i18n/textos/es/composer.ts')));

  /*
   * EL SERVIDOR TODAVÍA ESCRIBE "WEË AI", y aquí se escribe a mano.
   *
   * El apunte del historial de Credits —que sí se lee en la cartera— y el
   * prompt interno del asistente viven en `functions/src`, y el backend queda
   * fuera de la fase que unificó la marca en la interfaz. Se defiende lo que
   * hay hoy, no lo que debería haber: el día que se cambien, esto falla y avisa.
   */
  check('5) el apunte del historial de Credits dice WEË AI (servidor, pendiente)',
    /const description = `WEË AI · /.test(leer('functions/src/creator/index.ts')));
  check('5) y el asistente no se presenta con el nombre viejo',
    /el asistente de WEË AI/.test(leer('functions/src/creator/prompts.ts')));
}

console.log('\n── B · Ningún texto visible dice ya "Weë Creator" ──');
{
  /*
   * Se mira lo que puede llegar a una pantalla: cadenas entre comillas y texto
   * entre etiquetas. Los comentarios se saltan por su primera columna —hablan
   * del área, no de lo que se lee— y por eso esta prueba NO exige que el nombre
   * viejo desaparezca del código: exige que no se pinte.
   */
  const esComentario = (linea) => /^\s*(\/\/|\/\*|\*|\{\/\*|\*\/)/.test(linea);
  const VISIBLE = new RegExp(
    [`'[^']*${NOMBRE_VIEJO}[^']*'`, `"[^"]*${NOMBRE_VIEJO}[^"]*"`, '`[^`]*' + NOMBRE_VIEJO + '[^`]*`', `>[^<]*${NOMBRE_VIEJO}[^<]*<`].join('|')
  );
  const restos = [];
  for (const archivo of cliente) {
    leer(archivo).split('\n').forEach((linea, i) => {
      if (!esComentario(linea) && VISIBLE.test(linea)) restos.push(`${archivo}:${i + 1}`);
    });
  }
  check('6) ninguna pantalla, menú ni etiqueta del cliente lo dice', restos.length === 0, restos.join(' · '));

  /* Y lo mismo en lo que escribe el servidor y la persona acaba leyendo. */
  const servidor = ['functions/src/creator/index.ts', 'functions/src/creator/prompts.ts', 'functions/src/creator/templates.ts', 'functions/src/creator/brain.ts'];
  const enServidor = servidor.filter((f) => fs.existsSync(ruta(f))).filter((f) =>
    leer(f).split('\n').some((linea) => !esComentario(linea) && VISIBLE.test(linea))
  );
  check('7) ni lo que el servidor escribe para que se lea', enServidor.length === 0, enServidor.join(' · '));

  /*
   * Y el identificador tampoco se pinta. `WeeCreator` pegado vale como ruta y
   * como import —eso se queda—, pero no puede acabar leyéndose en una pantalla
   * ni anunciándose a quien no ve, así que se mira solo dónde se lee: el texto
   * entre etiquetas y las etiquetas de accesibilidad.
   */
  const PEGADO = /accessibilityLabel="[^"]*WeeCreator|accessibilityHint="[^"]*WeeCreator|>[^<{]*WeeCreator[^<]*</;
  const pintado = cliente.filter((f) => leer(f).split('\n').some((linea) => !esComentario(linea) && PEGADO.test(linea)));
  check('8) y `WeeCreator` no se pinta como texto de interfaz', pintado.length === 0, pintado.join(' · '));

  /*
   * CONTROL: la prueba sabría verlo. Si buscara mal, esta línea de mentira
   * pasaría desapercibida y el grupo entero sería decorativo.
   */
  check('8b) CONTROL: así detecta la prueba un nombre viejo visible, y no confunde la ruta con él',
    VISIBLE.test('        <Text style={styles.x}>Ir a Weë Creator</Text>') && VISIBLE.test("  label: 'Weë Creator',") &&
    !VISIBLE.test(' * Marco de las pantallas de Weë Creator.') && !VISIBLE.test("  navigation.navigate('WeeCreator');") &&
    PEGADO.test('        <Text style={styles.x}>WeeCreator</Text>') && !PEGADO.test("  navigation.navigate('WeeCreator');"));
}

console.log('\n── C · Los identificadores técnicos siguen donde estaban ──');
{
  /*
   * Renombrarlos no cambiaría nada de lo que se ve y sí rompería la navegación,
   * los imports y los datos que ya existen. Se quedan.
   */
  const pila = leer('navigation/MainStackNavigator.tsx');
  check('9) la ruta sigue llamándose WeeCreator, y sigue siendo una', (pila.match(/name="WeeCreator"/g) || []).length === 1 && /WeeCreator: \{ category\?: string \} \| undefined;/.test(pila));
  check('9) y la monta la misma pantalla de siempre', /import WeeCreatorScreen from '\.\.\/screens\/WeeCreatorScreen'/.test(pila) && /component=\{WeeCreatorScreen\}/.test(pila));
  check('10) el id del menú sigue siendo `creator`', /creator: \{ id: 'creator'/.test(leer('constants/weeMenu.ts')));
  check('11) las colecciones y la ruta del Storage no se tocan',
    /creatorJobs/.test(leer('firestore.rules')) && /creatorProjects/.test(leer('firestore.rules')) && /creatorInterests/.test(leer('firestore.rules')) && /creator-inputs/.test(leer('storage.rules')));
  check('12) y el servidor sigue en functions/src/creator', fs.existsSync(ruta('functions/src/creator/index.ts')) && /creatorChat|creatorRun/.test(leer('functions/src/index.ts')));
}

console.log('\n── D · Una sola experiencia, sin duplicados ──');
{
  const pila = leer('navigation/MainStackNavigator.tsx');
  const menu = leer('constants/weeMenu.ts');
  check('13) una sola pantalla para esta área', fs.readdirSync(ruta('screens')).filter((f) => /^Wee.*Creator.*Screen\.tsx$|^WeeAi.*Screen\.tsx$|^WeeAI.*Screen\.tsx$/i.test(f)).length === 1);
  check('14) una sola ruta, y ninguna nueva con el nombre nuevo', (pila.match(/name="WeeCreator"/g) || []).length === 1 && !/name="WeeAi"|name="WeeAI"|name="WeeAiScreen"/i.test(pila));
  /* La clave del nombre visible (`nav.weeAi`) no es una segunda entrada: se aparta antes de buscar ids nuevos. */
  check('15) una sola entrada de menú para el área', (menu.match(/^\s*creator: \{ id: 'creator'/gm) || []).length === 1 && !/weeAi|wee_ai|weeai/i.test(menu.replace(/'nav\.weeAi'/g, '')));
  /* Y las once experiencias siguen siendo once: Weë AI no es una más. */
  const experiencias = leer('constants/weeExperiences.ts');
  const cuantas = (experiencias.match(/^ {4}id: '/gm) || []).length;
  check('16) las experiencias siguen siendo once', cuantas === 11, String(cuantas));
  check('16) y ninguna de ellas se llama Weë AI',
    !new RegExp(`name: '${NUEVO}'`).test(experiencias) && !/WEË AI|Weë AI/.test(experiencias));
}

console.log(failures ? `\n${failures} comprobación(es) fallaron` : '\nWeë AI por delante; `creator` por detrás, intacto');
process.exit(failures ? 1 : 0);
