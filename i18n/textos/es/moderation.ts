/*
 * Moderación: denunciar algo —una publicación, un comentario, un perfil— desde
 * cualquier sitio de Weë. Es transversal, y por eso tiene módulo propio.
 *
 * Los motivos son categorías internas para ordenar lo que nos cuentan, dichas en
 * lenguaje normal: no son términos legales. Y la confirmación dice solo lo que
 * es verdad: que el reporte se RECIBIÓ. Ni que se revisó, ni que se quitó nada.
 *
 * Este archivo es el MOLDE: de él sale el tipo que tiene que cumplir el resto
 * de los idiomas. Añadir una clave aquí y olvidarla en inglés no compila.
 */
export const moderation = {
  report: 'Denunciar',
  subtitle: 'Cuéntanos qué sucede con este contenido.',
  chooseReason: 'Selecciona un motivo',
  send: 'Enviar reporte',
  sending: 'Enviando reporte…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Acoso o intimidación',
  reasonHate: 'Odio o discriminación',
  reasonSexual: 'Contenido sexual',
  reasonViolence: 'Violencia',
  reasonScam: 'Estafa o fraude',
  reasonImpersonation: 'Suplantación de identidad',
  reasonIllegal: 'Contenido ilegal',
  reasonSelfHarm: 'Autolesiones o suicidio',
  reasonOther: 'Otro motivo',
  successTitle: 'Reporte recibido',
  successBody: 'Gracias por ayudarnos a mantener Weë seguro.',
  duplicateTitle: 'Ya lo habías denunciado',
  duplicateBody: 'Ya recibimos tu reporte sobre este contenido.',
  errorTitle: 'No pudimos enviar tu reporte.',
  errorBody: 'Inténtalo nuevamente.',
  errorOffline: 'No hay conexión. Inténtalo nuevamente.',
  errorRateLimited: 'Has enviado muchos reportes seguidos. Inténtalo más tarde.',
  errorUnavailable: 'Este contenido ya no está disponible.',
  block: 'Bloquear',
  unblock: 'Desbloquear',
  blockTitle: '¿Bloquear a {{nombre}}?',
  blockBody: 'Dejarás de ver sus publicaciones, comentarios, Weëls y mensajes en tu cuenta, con cualquiera de tus perfiles. No se le avisa y puedes desbloquear cuando quieras.',
  blockedNotice: 'Has bloqueado a esta persona: no verás lo que publique ni sus mensajes.',
  blockFailed: 'No pudimos completar el bloqueo. Inténtalo nuevamente.',
  reasonMinor: 'Involucra o pone en riesgo a un menor',
  reasonRestrictedGoods: 'Venta de drogas, armas u otros artículos prohibidos',
  reasonFalseInfo: 'Información falsa o engañosa',
  reasonIntellectualProperty: 'Usa la obra o la marca de otra persona sin permiso',
  hintMinor: 'Si un menor corre peligro ahora mismo, avisa también a las autoridades de tu país.',
  hintSelfHarm: 'Si alguien corre peligro ahora mismo, llama también a los servicios de emergencia de tu país.',
  hintIntellectualProperty: 'Sirve para música, videos, imágenes o marcas usadas sin permiso. Quien tiene los derechos puede pedir que se retire.',
  hide: 'No quiero ver esto',
  hideHint: 'Se oculta solo para ti. No se avisa a nadie.',
  hiddenNotice: 'Ya no verás esta publicación.',
  undoHide: 'Deshacer',
  hideFailed: 'No pudimos ocultarla. Inténtalo nuevamente.',
  hideSection: 'Ocultar la sección {{seccion}}',
  sectionHidden: 'Ya no verás titulares de {{seccion}}. Puedes cambiarlo en {{ajustes}}.',
};
