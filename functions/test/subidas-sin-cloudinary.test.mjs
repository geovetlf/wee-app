/*
 * SUBIDAS SIN CLOUDINARY (fix/subidas-sin-cloudinary, 2026-12-13). Sin emuladores ni red.
 *
 * El dueño no podía crear su Perfil Weë con foto («No se pudo crear el perfil Weë»): la app de `main` subía la foto a
 * Cloudinary, cuya cuenta está deshabilitada y retirada para siempre. Esta suite fija que eso no vuelve:
 *
 *   · A — ningún archivo de la app habla con Cloudinary (ni sube, ni transforma, ni importa `cloudinaryService`);
 *   · B — `storageService` no escribe por su cuenta: todo pasa por la ÚNICA puerta, `subirMedio` (subidaDeMedios.ts);
 *   · C — la puerta deriva la carpeta de la INTENCIÓN y de la CARA, una carpeta por cara, nunca la de la cuenta, y no
 *         acepta un identificador con separadores de ruta;
 *   · D — el proveedor se elige por configuración; hoy solo existe el Storage de Weë y uno desconocido no rompe nada;
 *   · E — las lecturas (miniatura, feed, avatar) no transforman nada y un vídeo nunca se pinta como imagen;
 *   · F — `storage.rules`: las cuatro carpetas públicas de imágenes no se listan y no aceptan SVG.
 *
 * Las reglas se EJECUTAN en `fronteras-storage.emulator.mjs` (sección E); aquí solo se fija su forma.
 */
import { crearCargador, archivosDeLaApp, leer, sinComentarios } from './filmmaker-cliente.mjs';

let fallos = 0;
const check = (nombre, ok, detalle = '') => {
  if (!ok) fallos++;
  console.log(`${ok ? '✔' : '✘'} ${nombre}${detalle ? ` — ${detalle}` : ''}`);
};

console.log('\n── A · La app no habla con Cloudinary ──');
{
  const archivos = archivosDeLaApp();
  const conCloudinary = archivos.filter((f) => /cloudinary/i.test(sinComentarios(leer(f))) && f !== 'services/mediaUrl.ts');
  check('1) ningún archivo de la app nombra a Cloudinary fuera de los comentarios', conCloudinary.length === 0, conCloudinary.join(' '));
  check('2) `services/cloudinaryService.ts` ya no existe', !archivos.includes('services/cloudinaryService.ts'));
  const conApi = archivos.filter((f) => /api\.cloudinary\.com|upload_preset|hidetok-simple/.test(leer(f)));
  check('3) ni la API, ni el preset sin firmar, en ningún sitio', conApi.length === 0, conApi.join(' '));
}

console.log('\n── B · Una sola puerta de subida ──');
{
  const servicio = sinComentarios(leer('services/storageService.ts'));
  check('4) storageService no llama a uploadBytes: escribe por `subirMedio`', !/uploadBytes/.test(servicio) && /subirMedio\(/.test(servicio));
  check('5) ni compone rutas del Storage', !/['`]images\/|['`]videos\/|weetalk\//.test(servicio));
  check('6) sigue avisando de empezar y terminar, y nada más (Fase 11)', /onEstado\?\.\('subiendo'\)/.test(servicio) && /onEstado\?\.\('terminado'\)/.test(servicio) && !/onProgress\?\.\(\d+\)/.test(servicio));
  check('7) lo público sale sin metadatos y con el lado limitado', /uriSinMetadatos\(imageUri, lado\)/.test(servicio) && /blobSinMetadatos\(blob, lado\)/.test(servicio));
  check('8) y no acepta SVG como imagen', /TIPOS_DE_IMAGEN = \[[^\]]*\]/.test(servicio) && !/svg/.test(servicio.match(/TIPOS_DE_IMAGEN = \[[^\]]*\]/)?.[0] ?? 'svg'));
  const otros = archivosDeLaApp().filter((f) => !['services/storageService.ts', 'services/subidaDeMedios.ts'].includes(f))
    .filter((f) => /images\/(posts|profile|communities|comments)\/|videos\/posts\//.test(sinComentarios(leer(f))));
  check('9) ninguna pantalla ni servicio escribe en las carpetas públicas por su lado', otros.length === 0, otros.join(' '));
}

const subidas = [];
const dobleStorage = {
  ref: (_s, ruta) => ({ ruta }),
  uploadBytes: async (r, archivo, meta) => { subidas.push({ ruta: r.ruta, archivo, meta }); },
  getDownloadURL: async (r) => `https://firebasestorage.googleapis.com/v0/b/demo/o/${encodeURIComponent(r.ruta)}?alt=media&token=t`,
};
const cargar = crearCargador({ dobles: { 'firebase/storage': dobleStorage, '../config/firebase': { storage: {} } } });
const S = await cargar('services/subidaDeMedios.ts');

console.log('\n── C · La carpeta sale de la intención y de la cara ──');
{
  const r = (destino, cara, conversationId) => S.rutaEnElStorage({ destino, cara, conversationId });
  check('10) avatar y portada del Perfil Weë heredado, en SU carpeta', r('perfil', 'hidi_uAna') === 'images/profile/hidi_uAna');
  check('11) un alter ego, en la suya', r('perfil', 'ent_0123456789abcdefghjkmnpqrs') === 'images/profile/ent_0123456789abcdefghjkmnpqrs');
  check('12) el Perfil Real, en la de la cuenta', r('publicacion', 'uAna') === 'images/posts/uAna');
  check('13) vídeo, comunidad y comentario', r('video', 'uAna') === 'videos/posts/uAna' && r('comunidad', 'uAna') === 'images/communities/uAna' && r('comentario', 'uAna') === 'images/comments/uAna');
  check('14) WeeTalk, por cara y conversación', r('conversacion', 'hidi_uAna', 'c1') === 'users/hidi_uAna/weetalk/c1');
  const lanza = (f) => { try { f(); return false; } catch { return true; } };
  check('15) una cara con separadores de ruta no se sube', lanza(() => r('perfil', 'uAna/../uBea')) && lanza(() => r('perfil', '')) && lanza(() => r('perfil', 'a b')));
  check('16) ni una conversación que falta o trae una ruta', lanza(() => r('conversacion', 'uAna')) && lanza(() => r('conversacion', 'uAna', 'c1/x')));
  check('17) un destino desconocido no se inventa carpeta', lanza(() => r('otra', 'uAna')));

  const url = await S.subirMedio({ destino: 'perfil', cara: 'hidi_uAna', archivo: new Blob(['x'], { type: 'image/jpeg' }), contentType: 'image/jpeg', extension: 'jpg', cacheControl: 'public, max-age=31536000, immutable' });
  const ultima = subidas.at(-1);
  check('18) la subida va al Storage de Weë, a la carpeta de la cara, con nombre único', /^images\/profile\/hidi_uAna\/\d+-[a-z0-9]+\.jpg$/.test(ultima?.ruta ?? ''), ultima?.ruta);
  check('19) con su tipo y su caché', ultima?.meta?.contentType === 'image/jpeg' && /immutable/.test(ultima?.meta?.cacheControl ?? ''));
  check('20) y devuelve la dirección del Storage, no de un tercero', url.startsWith('https://firebasestorage.googleapis.com/'));
  let malo = false;
  try { await S.subirMedio({ destino: 'video', cara: 'uAna', archivo: new Blob(['x']), contentType: 'video/mp4', extension: 'mp4/../x' }); } catch { malo = true; }
  check('21) una extensión con ruta no se sube', malo);
}

console.log('\n── D · El proveedor se elige por configuración ──');
{
  check('22) por defecto, el Storage de Weë', S.proveedorDeSubida(undefined).id === 'firebase' && S.PROVEEDOR_POR_DEFECTO === 'firebase');
  const aviso = console.warn; let avisos = 0; console.warn = () => { avisos++; };
  const desconocido = S.proveedorDeSubida('cloudinary');
  console.warn = aviso;
  check('23) uno desconocido (p. ej. «cloudinary») no rompe las subidas: el de arranque, con aviso', desconocido.id === 'firebase' && avisos === 1);
  check('24) la configuración se lee de EXPO_PUBLIC_MEDIA_PROVIDER, nunca en una pantalla',
    /process\.env\.EXPO_PUBLIC_MEDIA_PROVIDER/.test(leer('services/subidaDeMedios.ts'))
    && archivosDeLaApp().filter((f) => f !== 'services/subidaDeMedios.ts').every((f) => !/EXPO_PUBLIC_MEDIA_PROVIDER|proveedorDeSubida\(/.test(leer(f))));
}

console.log('\n── E · Lecturas sin transformaciones ──');
{
  const U = await cargar('services/mediaUrl.ts');
  const f = 'https://firebasestorage.googleapis.com/v0/b/demo/o/images%2Fposts%2FuAna%2F1.jpg?alt=media&token=t';
  check('25) miniatura, feed y avatar devuelven la dirección guardada', U.miniaturaDeImagen(f, 120) === f && U.imagenDeFeed(f, 900) === f && U.imagenDeAvatar(f, 80) === f);
  check('26) un vídeo no tiene fotograma hasta que el Media Cloud lo genere', U.fotogramaDeVideo('https://firebasestorage.googleapis.com/v0/b/demo/o/videos%2Fposts%2FuAna%2F1.mp4', 300) === undefined);
  const compartible = sinComentarios(leer('components/ShareablePostCard.tsx'));
  check('27) la tarjeta para compartir no pasa la dirección del vídeo a una imagen', !/uri:\s*[^}]*videoUrl\s*\}/.test(compartible.replace(/fotogramaDeVideo\(post\.videoUrl\)/g, '')));
}

console.log('\n── F · storage.rules ──');
{
  const reglas = leer('storage.rules');
  const bloque = (carpeta) => reglas.match(new RegExp(`match /images/${carpeta}/\\{userId\\}/\\{fileName\\} \\{[\\s\\S]*?\\n    \\}`))?.[0] ?? '';
  const carpetas = ['posts', 'profile', 'communities', 'comments'];
  check('28) las cuatro carpetas públicas de imágenes se leen por dirección y no se listan',
    carpetas.every((c) => /allow get: if true;/.test(bloque(c)) && /allow list: if false;/.test(bloque(c)) && !/allow read: if true/.test(bloque(c))));
  check('29) y solo aceptan tipos de imagen que se pintan como imagen (sin SVG)',
    carpetas.every((c) => /contentType\.matches\(TIPOS_DE_IMAGEN_PUBLICA\(\)\)/.test(bloque(c)))
    && /return 'image\/\(jpeg\|png\|webp\|gif\|heic\|heif\)';/.test(reglas) && !/image\/\.\*/.test(reglas.replace(/^\s*\/\/.*$/gm, '').split('match /users/{userId}/face-swap')[0]));
  check('30) cada carpeta exige la cara de la sesión', carpetas.every((c) => /esCaraDeLaSesion\(userId\)/.test(bloque(c))));
}

console.log(fallos ? `\n${fallos} comprobación(es) fallaron` : '\nSubidas: sin Cloudinary, por una sola puerta y a la carpeta de cada cara');
process.exit(fallos ? 1 : 0);
