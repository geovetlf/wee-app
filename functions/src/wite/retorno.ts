import { onRequest } from 'firebase-functions/v2/https';
import { confirmar } from './verificacion';

/**
 * WITE · LA VUELTA DESDE BYTEPLUS (`CallbackURL` de la prueba de vida, 2026-11-26).
 *
 * BytePlus redirige el navegador de la persona aquí con `?bytedToken=…&resultCode=…`. No viene firmado: el `resultCode`
 * solo decide si vale la pena preguntar; lo que vale es el grupo que devuelve BytePlus a `GetVisualValidateResult`
 * (`wite/verificacion.ts → confirmar`). La app se entera sola: escucha su documento `realPersonVerifications/{cuenta}`.
 *
 * La página no lleva texto (solo ✓ / ✕ y la marca), para no meter frases fuera del sistema de idiomas de la app: la
 * persona ya está viendo en Weë qué pasó. Sin secretos montados: las llaves AK/SK son un llavero dormido (secrets.ts);
 * activarlas = montarlas aquí y en `generateVideo`.
 */
const pagina = (ok: boolean): string => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Weë</title>
<style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fff;font-family:system-ui,sans-serif;color:#1F2937}
.c{text-align:center}.i{font-size:72px;color:${ok ? '#F5B731' : '#9CA3AF'}}.m{font-weight:700;font-size:28px;margin-top:8px}</style></head>
<body><div class="c"><div class="i" aria-hidden="true">${ok ? '✓' : '✕'}</div><div class="m">Weë</div></div>
<script>setTimeout(function(){try{window.close()}catch(e){}},1500)</script></body></html>`;

export const witeVerificacion = onRequest({ region: 'us-central1', timeoutSeconds: 30, memory: '256MiB' }, async (request, response) => {
  if (request.method !== 'GET') {
    response.status(405).send('');
    return;
  }
  const resultado = await confirmar(request.query.bytedToken, request.query.resultCode).catch(() => 'desconocida' as const);
  response.set('Cache-Control', 'no-store');
  response.set('Referrer-Policy', 'no-referrer');
  response.status(200).type('html').send(pagina(resultado === 'verificada'));
});
