import type { Firestore } from 'firebase-admin/firestore';
import { metadatosSeguros } from '../auditoria';
import { ms, reg } from './comun';

/**
 * LAS PUERTAS DE WEË, EN UNA PANTALLA (solo lectura). Cada una es un documento de Firestore que enciende o apaga algo en
 * producción. La consola enseña si existe, si está abierta y sus valores SIMPLES (sin nada que parezca una credencial:
 * `metadatosSeguros`). Cambiarlas sigue siendo cosa del dueño fuera de la consola (P1: con historial en `adminAudit`).
 */
export const PUERTAS = Object.freeze([
  { id: 'runtime', ruta: ['aiSettings', 'runtime'] },
  { id: 'autonomia', ruta: ['aiSettings', 'autonomia'] },
  { id: 'identityTransform', ruta: ['aiSettings', 'identityTransform'] },
  { id: 'moderacionIa', ruta: ['aiSettings', 'moderacionIa'] },
  { id: 'iaGlobal', ruta: ['aiSettings', 'global'] },
  { id: 'motoresDeTitulares', ruta: ['contentEngine', 'global'] },
  { id: 'limitesDeIdentidad', ruta: ['identitySettings', 'limites'] },
  { id: 'boost', ruta: ['boostSettings', 'global'] },
] as const);

const CAMPOS_DE_APERTURA = ['abierta', 'abierto', 'activa', 'enabled', 'open'];

export const crearConfig = ({ db }: { db: Firestore }) => ({
  async puertas() {
    const docs = await Promise.all(PUERTAS.map((p) => db.collection(p.ruta[0]).doc(p.ruta[1]).get()));
    return {
      items: PUERTAS.map((p, i) => {
        const d = reg(docs[i].data());
        const campo = CAMPOS_DE_APERTURA.find((c) => typeof d[c] === 'boolean');
        return {
          id: p.id,
          ruta: p.ruta.join('/'),
          existe: docs[i].exists,
          /* Una puerta que no existe está CERRADA: es el valor por defecto de todas. */
          abierta: campo ? d[campo] === true : false,
          valores: metadatosSeguros(Object.fromEntries(Object.entries(d).filter(([k, v]) => k !== 'updatedAt' && (typeof v !== 'object' || v === null)))),
          actualizadoEn: ms(d.updatedAt),
        };
      }),
      fuente: 'aiSettings, contentEngine, identitySettings, boostSettings',
    };
  },
});
