/**
 * GÉNERO OPCIONAL Y EDAD MÍNIMA 18 EN EL REGISTRO (decisiones del dueño, 2026-11-27; la de 18 años, del 2026-11-11).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const leer = (p) => fs.readFileSync(path.resolve(here, '../../', p), 'utf8');
let failures = 0;
const check = (name, cond, extra = '') => { if (cond) console.log(`✔ ${name}`); else { failures++; console.log(`✘ ${name}${extra ? ` — ${extra}` : ''}`); } };

const pantalla = leer('screens/OnboardingScreen.tsx');
check('1) el registro ya no exige el género para seguir', !/if \(!gender\) \{[\s\S]{0,120}genderMissing/.test(pantalla));
check('2) la etiqueta dice que es opcional y cada opción se puede quitar tocándola otra vez',
  /t\('onboarding\.genderOptional'\)/.test(pantalla) && (pantalla.match(/setGender\(\(v\) => \(v === '(male|female|other)' \? null : '\1'\)\)/g) || []).length === 3);
check('3) sin género elegido no se guarda nada de género (guardarDatosPrivados descarta null)',
  /filter\(\(\[, v\]\) => v !== undefined && v !== null && v !== ''\)/.test(leer('services/firestoreService.ts')));
check('4) la edad mínima sigue siendo 18', /EDAD_MINIMA\s*=\s*18/.test(leer('utils/edadMinima.ts')));
const idiomas = fs.readdirSync(path.resolve(here, '../../i18n/textos'));
const faltan = idiomas.filter((l) => !/\bgenderOptional:/.test(leer(`i18n/textos/${l}/onboarding.ts`)));
check(`5) «Género (opcional)» en los ${idiomas.length} idiomas`, idiomas.length === 42 && faltan.length === 0, faltan.join(','));

/* P0-1 de la auditoría UX (2026-11-27): entrar con Google, o con Apple la primera vez, saltaba el registro. */
const nav = leer('navigation/MainStackNavigator.tsx');
check('6) la puerta del registro mira el Perfil Real, no la cara activa',
  nav.includes('const perfilDelRegistro = realProfile ?? userProfile;'));
check('7) no basta con el nombre del proveedor: sin país (que solo pone el registro) hay registro',
  nav.includes('const needsOnboarding = user && perfilDelRegistro && (!hasValidDisplayName || !tienePais);')
  && nav.includes("tienePais = typeof perfilDelRegistro?.country === 'string' && perfilDelRegistro.country !== ''"));
check('8) con la cara Weë puesta y sin registro, se vuelve al Perfil Real antes de registrarse',
  nav.includes("switchIdentity('real')"));
check('9) el registro sigue guardando país y fecha (cuenta privada antes que el perfil)',
  pantalla.includes('country: selectedCountry?.code')
  && pantalla.indexOf('guardarDatosPrivados') < pantalla.indexOf('await updateProfile(updateData)'));

console.log(failures ? `\n✘ ${failures} fallo(s)` : '\n✔ Registro: género opcional y 18 años, en orden');
process.exit(failures ? 1 : 0);
