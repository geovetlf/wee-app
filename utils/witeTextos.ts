import type { EstadoDeWite } from '../services/witeService';

/**
 * WITE · lo que la app ENSEÑA de un trabajo (docs/WITE.md), en un solo sitio.
 *
 * Lo usan las dos puertas de WITE en la app: la pantalla «Transforma tu video / tu foto» (`TransformarIdentidadScreen`)
 * y el paso «Ponerte como <tu Perfil Weë>» del compositor de Weëls (`components/crear/PonerteComoPerfilWee`). Son
 * claves i18n, no frases: quien pinta resuelve con `t()`.
 */

/** Las etapas que el trabajo recorre de verdad hoy, en orden (functions/src/wite/modelo.ts · CAMINO_ACTUAL). */
export const ETAPAS_DE_WITE: readonly { estado: EstadoDeWite; clave: string }[] = [
  { estado: 'QUEUED', clave: 'weels.witeStatusQueued' },
  { estado: 'ANALYZING', clave: 'weels.witeStatusAnalyzing' },
  { estado: 'TRANSFORMING', clave: 'weels.witeStatusTransforming' },
  { estado: 'QUALITY_CHECK', clave: 'weels.witeStatusQuality' },
];

/* Estados del contrato que hoy hace el modelo DENTRO de la transformación: cuentan como «transformando». */
export const ORDEN_DE_WITE: Partial<Record<EstadoDeWite, number>> = {
  QUEUED: 0, ANALYZING: 1, TRACKING: 2, TRANSFORMING: 2, AUDIO_PROCESSING: 2, COMPOSITING: 2, RENDERING: 2, QUALITY_CHECK: 3, COMPLETED: 4,
};

/** Del motivo que contesta el servidor al texto que se enseña. Lo desconocido, el genérico. */
export const claveDelMotivoDeWite = (motivo?: string, code?: string, esFoto = false): string => {
  if (motivo === 'needs_photo' || (esFoto && (motivo === 'too_big' || motivo === 'bad_format'))) return 'weels.witePhotoFormat';
  if (motivo === 'not_available' || motivo === 'video_disabled') return 'weels.witeErrNotAvailable';
  if (motivo === 'price_changed') return 'weels.witeErrPriceChanged';
  if (motivo === 'character_not_allowed' || motivo === 'character_without_reference') return 'weels.witeErrCharacter';
  if (motivo === 'needs_consent') return 'weels.witeErrConsent';
  if (motivo === 'too_short' || motivo === 'too_long' || motivo === 'price_pending') return 'weels.witeVideoLength';
  if (motivo === 'too_big' || motivo === 'bad_format' || motivo === 'needs_video') return 'weels.witeVideoFormat';
  if (motivo === 'demo_not_publishable') return 'weels.witeDemoNotice';
  if (motivo === 'mode_unavailable') return 'weels.witeErrMode';
  if (motivo === 'face_not_accepted') return 'weels.witeErrFaceNotAccepted';
  if (motivo === 'face_not_verified') return 'weels.witeVerifyTitle';
  if (/real|face|portrait|rostro/i.test(`${motivo ?? ''}`)) return 'weels.witeErrRealFace';
  if (code === 'RATE_LIMITED') return 'weels.witeErrLimit';
  if (code === 'INSUFFICIENT_CREDITS' || motivo === 'insufficient_credits') return 'weels.witeNoBalance';
  return 'weels.witeErrGeneric';
};
