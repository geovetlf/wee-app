/*
 * FILIPINO — Moderación: denunciar una publicación, un comentario o un perfil desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * «Denunciar» es «I-report» y el reporte, «report» (glosario 11.2 y 11.6), como en Facebook en filipino. Los motivos
 * son los de la fila «Motivo de denuncia» del glosario 11.6, en lenguaje corriente: «Pangha-harass o pambu-bully»,
 * «Poot o diskriminasyon», «Sekswal na content», «Scam o panloloko», «Pagpapanggap bilang ibang tao», «Pananakit sa
 * sarili o pagpapakamatay»… y «Spam», que se escribe igual porque es también la palabra filipina. La confirmación
 * dice solo que el report se RECIBIÓ —«Natanggap ang report» (guía § 10)—, nunca que se revisará ni que se quitará
 * nada, y el agradecimiento va sin «po», con «ligtas» y «Weë» con su marcador de cosa («ang Weë»). Cuando Weë habla
 * de sí mismo usa el «kami» exclusivo (§ 2): «Natanggap na namin…», «Sabihin sa amin…». Los errores siguen el patrón
 * «Hindi ma-…» / «Subukan ulit» (§ 3.4) y la falta de conexión, la frase de la guía (§ 10). «Seguidos» es «nang
 * sunod-sunod», con «nang» de modo (§ 5.3).
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'I-report',
  subtitle: 'Sabihin sa amin kung ano ang problema sa content na ito.',
  chooseReason: 'Pumili ng dahilan',
  send: 'Ipadala ang report',
  sending: 'Ipinapadala ang report…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Pangha-harass o pambu-bully',
  reasonHate: 'Poot o diskriminasyon',
  reasonSexual: 'Sekswal na content',
  reasonViolence: 'Karahasan',
  reasonScam: 'Scam o panloloko',
  reasonImpersonation: 'Pagpapanggap bilang ibang tao',
  reasonIllegal: 'Ilegal na content',
  reasonSelfHarm: 'Pananakit sa sarili o pagpapakamatay',
  reasonOther: 'Iba pang dahilan',
  successTitle: 'Natanggap ang report',
  successBody: 'Salamat sa pagtulong na panatilihing ligtas ang Weë.',
  duplicateTitle: 'Na-report mo na ito',
  duplicateBody: 'Natanggap na namin ang report mo tungkol sa content na ito.',
  errorTitle: 'Hindi maipadala ang report mo.',
  errorBody: 'Subukan ulit.',
  errorOffline: 'Walang koneksyon sa internet. Subukan ulit.',
  errorRateLimited: 'Masyadong maraming report ang naipadala mo nang sunod-sunod. Subukan ulit mamaya.',
  errorUnavailable: 'Hindi na available ang content na ito.',
  block: 'I-block',
  unblock: 'I-unblock',
  blockTitle: 'I-block si {{nombre}}?',
  blockBody: 'Hindi mo na makikita ang mga post, komento, Weëls at mensahe niya sa account mo, mula sa alinman sa mga profile mo. Hindi siya aabisuhan, at puwede mo siyang i-unblock kahit kailan.',
  blockedNotice: 'Na-block mo ang taong ito: hindi mo makikita ang mga ipino-post niya o ang mga mensahe niya.',
  blockFailed: 'Hindi namin natapos ang pag-block. Subukan ulit.',
  reasonMinor: 'May kinalaman o naglalagay sa panganib sa isang batang wala pang 18',
  reasonRestrictedGoods: 'Pagbebenta ng droga, armas, o iba pang ipinagbabawal na bagay',
  reasonFalseInfo: 'Mali o nakalilinlang na impormasyon',
  reasonIntellectualProperty: 'Ginagamit ang gawa o brand ng iba nang walang pahintulot',
  hintMinor: 'Kung may batang nasa panganib ngayon, ipaalam din sa mga awtoridad sa bansa mo.',
  hintSelfHarm: 'Kung may taong nasa panganib ngayon, tumawag din sa emergency services sa bansa mo.',
  hintIntellectualProperty: 'Para sa musika, video, larawan, o brand na ginamit nang walang pahintulot. Puwedeng hilingin ng may-ari ng karapatan na alisin ito.',
  hide: 'Ayokong makita ito',
  hideHint: 'Nakatago para sa iyo lang. Walang inaabisuhan.',
  hiddenNotice: 'Hindi mo na makikita ang post na ito.',
  undoHide: 'I-undo',
  hideFailed: 'Hindi namin ito naitago. Subukan ulit.',
  hideSection: 'Itago ang seksyong {{seccion}}',
  sectionHidden: 'Hindi mo na makikita ang mga headline mula sa {{seccion}}. Puwede mo itong baguhin sa {{ajustes}}.',
};
