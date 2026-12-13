import type { Firestore } from 'firebase-admin/firestore';
import { argumento, DIA_MS, inicioDelDiaUtc, ms, reg, ultimosDias } from './comun';
import { COLECCION_DE_ESTADISTICAS, idDelDia, recalcular } from './estadisticas';
import { CATALOGO_DE_LOCALES } from './idiomas';
import { crearLimiteDeRecalculo } from './limites';

/**
 * CUENTAS Y COMUNIDAD, SOLO AGREGADOS, Y SOLO DE LO PRECALCULADO (auditoría correctiva A5).
 *
 * `resumen` no consulta `accounts`, `users`, `posts` ni `econtacts`: lee `communityStats/totales` y los
 * `communityStats/daily_*` de las últimas 8 semanas (un `getAll` de 56 documentos). Los escribe `estadisticas.ts`
 * (programado cada hora, o `comunidad.recalcular`). Si aún no hay estadísticas: `estadisticas.existe: false` y las cifras
 * AUSENTES, nunca ceros que parezcan datos. Un día sin calcular sale `null`, no `0`.
 *
 * Nada identifica a nadie: los Perfiles Weë se cuentan, nunca se dice de qué cuenta es cada uno.
 */
type Mapa = Record<string, number>;
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const nONulo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const sumarMapa = (a: Mapa, b: unknown) => { for (const [k, v] of Object.entries(reg(b))) a[k] = (a[k] ?? 0) + n(v); };

export const crearComunidad = ({ db, ahora = Date.now, limite = crearLimiteDeRecalculo({ db }) }: { db: Firestore; ahora?: () => number; limite?: (dias: number, ahora: number) => Promise<unknown> }) => ({
  async resumen() {
    const t = ahora();
    const hoy0 = inicioDelDiaUtc(t);
    const dias30 = ultimosDias(t, 30);
    /* Semanas de lunes a domingo (UTC): la actual y las 7 anteriores. */
    const lunes = hoy0 - ((new Date(hoy0).getUTCDay() + 6) % 7) * DIA_MS;
    const inicios = Array.from({ length: 8 }, (_, i) => lunes - (7 - i) * 7 * DIA_MS);
    const desde = Math.min(inicios[0], hoy0 - 29 * DIA_MS);
    const todos = ultimosDias(t, Math.round((hoy0 - desde) / DIA_MS) + 1);

    const col = db.collection(COLECCION_DE_ESTADISTICAS);
    const refs = [col.doc('totales'), ...todos.map((d) => col.doc(idDelDia(d)))];
    const snaps = await db.getAll(...refs);
    const totales = snaps[0].exists ? snaps[0].data() as Record<string, unknown> : null;
    const porDia = new Map<string, Record<string, unknown>>();
    snaps.slice(1).forEach((s, i) => { if (s.exists) porDia.set(todos[i], s.data() as Record<string, unknown>); });

    if (!totales) return { estadisticas: { existe: false as const, calculadoEn: null, parcial: null }, fuente: COLECCION_DE_ESTADISTICAS };

    const sumaDe = (campo: string, ultimos: number) => dias30.slice(-ultimos).reduce((a, d) => a + n(porDia.get(d)?.[campo]), 0);
    const delDia = (d: string, campo: string) => (porDia.has(d) ? n(porDia.get(d)?.[campo]) : null);
    const paises = reg(totales.paises), idiomas = reg(totales.idiomas);
    const conUsuarios = new Set(Object.keys(idiomas).filter((k) => n(idiomas[k]) > 0));
    const titulares7 = sumaDe('titularesMirados', 7), conWeel7 = sumaDe('titularesConWeel', 7);
    const parcialDias = [...porDia.values()].some((x) => x.parcial === true);

    return {
      estadisticas: { existe: true as const, calculadoEn: ms(totales.calculadoEn), parcial: totales.parcial === true || parcialDias, cobertura: reg(totales.cobertura), diasCalculados: porDia.size },
      cuentas: { total: nONulo(totales.cuentas), altasHoy: delDia(dias30[29], 'altas'), altas7d: sumaDe('altas', 7), altas30d: sumaDe('altas', 30) },
      altasPorDia: dias30.map((dia) => ({ dia, altas: delDia(dia, 'altas') })),
      perfiles: { reales: nONulo(totales.perfilesReales), wee: nONulo(totales.perfilesWee) },
      econtacts: { aceptados: nONulo(totales.econtactsAceptados), pendientes: nONulo(totales.econtactsPendientes) },
      paises: {
        items: Object.entries(paises).map(([pais, cuentas]) => ({ pais, cuentas: n(cuentas) })).sort((a, b) => b.cuentas - a.cuentas),
        sinPais: n(totales.sinPais), examinados: n(totales.examinados), parcial: totales.parcial === true,
      },
      idiomas: {
        items: Object.entries(idiomas).map(([locale, usuarios]) => ({ locale, usuarios: n(usuarios) })).sort((a, b) => b.usuarios - a.usuarios || a.locale.localeCompare(b.locale)),
        sinIdioma: n(totales.sinIdioma), examinados: n(totales.examinados), parcial: totales.parcial === true,
        catalogo: [...CATALOGO_DE_LOCALES],
        sinUsuarios: CATALOGO_DE_LOCALES.filter((l) => !conUsuarios.has(l)),
      },
      paisIdioma: {
        items: Object.entries(reg(totales.paisIdioma)).flatMap(([pais, porLocale]) => Object.entries(reg(porLocale)).map(([locale, usuarios]) => ({ pais, locale, usuarios: n(usuarios) })))
          .sort((a, b) => b.usuarios - a.usuarios || a.pais.localeCompare(b.pais)),
      },
      idiomasPorSemana: {
        semanas: inicios.map((inicio) => {
          const items: Mapa = {};
          let sinIdioma = 0;
          for (let k = 0; k < 7; k++) {
            const d = porDia.get(new Date(inicio + k * DIA_MS).toISOString().slice(0, 10));
            if (!d) continue;
            sumarMapa(items, d.idiomas);
            sinIdioma += n(d.sinIdioma);
          }
          return { inicio: new Date(inicio).toISOString().slice(0, 10), items: Object.entries(items).map(([locale, altas]) => ({ locale, altas })).sort((a, b) => b.altas - a.altas), sinIdioma };
        }),
      },
      actividad: {
        publicaciones: nONulo(totales.publicaciones), publicaciones7d: sumaDe('publicaciones', 7),
        weels: nONulo(totales.weels), weels7d: sumaDe('weels', 7),
        titulares: nONulo(totales.titulares), titulares7d: sumaDe('titulares', 7),
        weelsSobreTitulares: sumaDe('weelsQueResponden', 7),
        /* De los titulares de los últimos 7 días, cuántos tienen algún Weël que los comenta (al calcular cada día). */
        titularesConWeel: { examinados: titulares7, conWeel: conWeel7, porcentaje: titulares7 ? conWeel7 / titulares7 : null },
      },
      porDia: dias30.map((dia) => ({ dia, publicaciones: delDia(dia, 'publicaciones'), weels: delDia(dia, 'weels') })),
      fuente: COLECCION_DE_ESTADISTICAS,
    };
  },

  /**
   * Recalcula a mano un rango corto (por defecto 30 días, máximo 60). Solo el dueño (`stats.recompute`), con autenticación
   * reciente, y dentro del tope de frecuencia y de coste (`limites.ts`, B-5): primero se valida la entrada, después se
   * gasta el cupo y solo entonces se cuenta.
   */
  async recalcular(d: Record<string, unknown>) {
    const dias = d.dias === undefined ? 30 : (typeof d.dias === 'number' && Number.isInteger(d.dias) && d.dias >= 1 && d.dias <= 60 ? d.dias : null);
    if (dias === null) throw argumento('dias: entre 1 y 60');
    const t = ahora();
    await limite(dias, t);
    return recalcular(db, dias, t);
  },
});
