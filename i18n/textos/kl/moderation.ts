/*
 * GROENLANDÉS / KALAALLISUT (kl · kl-GL) — Moderación: denunciar algo desde cualquier sitio.
 * Traducción hecha por agentes de IA, SIN revisión humana nativa (2026-11-03).
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Kalaallisut, NO danés: ni palabras ni estructuras danesas. Glosario y moldes en
 * docs/I18N-GROENLANDES.md. Denunciar = «Naammagittaalliuutigiuk», reporte =
 * «Naammagittaalliuut» (guía §4.7). La confirmación dice solo que el reporte se RECIBIÓ.
 * «Spam» se deja como préstamo internacional (guía §4.7, pendiente de confirmación nativa).
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Naammagittaalliuutigiuk',
  subtitle: 'Imaq una pillugu suna pisoqarnersoq oqaluttuarisigut.',
  chooseReason: 'Pissutaa toqqaruk',
  send: 'Naammagittaalliuut nassiuguk',
  sending: 'Naammagittaalliuut nassiunneqarpoq…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Ajornartorsiortitsineq qunusaarinerluunniit',
  reasonHate: 'Uumiginninneq assigiinngisitsinerluunniit',
  reasonSexual: 'Atoqatigiinnermut tunngasoq',
  reasonViolence: 'Nakuuserneq',
  reasonScam: 'Peqquserlunneq',
  reasonImpersonation: 'Inuup allap atianik atuineq',
  reasonIllegal: 'Inatsisinik unioqqutitsisoq',
  reasonSelfHarm: 'Imminut ajoqusersorneq imminornerluunniit',
  reasonOther: 'Pissut alla',
  successTitle: 'Naammagittaalliuut tigusaavoq',
  successBody: 'Qujanaq ikiuinerit pillugu. Taamaalilluni Weë isumannaatsuujuarsinnaavoq.',
  duplicateTitle: 'Tamanna naammagittaalliuutigereersimavat',
  duplicateBody: 'Imaq una pillugu naammagittaalliuutit tigureerparput.',
  errorTitle: 'Naammagittaalliuutip nassiunnera iluatsinngilaq.',
  errorBody: 'Misileqqiguk.',
  errorOffline: 'Attaveqanngilaq. Misileqqiguk.',
  errorRateLimited: 'Naammagittaalliuutit amerlavallaaqisut ataatsikkut nassiussimavatit. Kingusinnerusukkut misileqqiguk.',
  errorUnavailable: 'Imaq una atorneqarsinnaajunnaarpoq.',
  block: 'Matuguk',
  unblock: 'Ammaqqiguk',
  blockTitle: '{{nombre}} matussaviuk?',
  blockBody: 'Kontomini, profilitit sorliugaluarpataluunniit, inuup taassuma saqqummiussai, oqaaseqaatai, Weëls nalunaarutaalu takusinnaajunnaassavatit. Ilisimatinneqarnavianngilaq, piumasaraangakkullu ammaqqissinnaavat.',
  blockedNotice: 'Inuk una matuvat: saqqummiussai nalunaarutaalu takunavianngilatit.',
  blockFailed: 'Matuineq naammassisinnaanngilarput. Misileqqiguk.',
  reasonMinor: 'Meeraq pineqarpoq imaluunniit navianartorsiortinneqarpoq',
  reasonRestrictedGoods: 'Ikiaroornartunik, sakkunik allanilluunniit inerteqqutaasunik tuniniaaneq',
  reasonFalseInfo: 'Paasissutissat eqqunngitsut imaluunniit eqqornerunngitsut',
  reasonIntellectualProperty: 'Allap suliaa imaluunniit ilisarnaataa akuersissuteqanngikkaluarluni atorneqarpoq',
  hintMinor: 'Meeraq maanna navianartorsiorpat, aamma nunami illit oqartussat ilisimatikkit.',
  hintSelfHarm: 'Kina maanna navianartorsiorpat, aamma nunami illit ikiorsiisarfiat sianerfigiuk.',
  hintIntellectualProperty: 'Nipilersornernut, videonut, assinut ilisarnaatinulluunniit akuersissuteqanngikkaluarluni atorneqartunut. Pisinnaatitaaffeqartoq peersitsinissamik qinnuteqarsinnaavoq.',
  hide: 'Una takorusunngilara',
  hideHint: 'Illit kisimi takusinnaajunnaarpat. Kinaluunniit ilisimatinneqanngilaq.',
  hiddenNotice: 'Allaaserisaq una takujunnaassavat.',
  undoHide: 'Utertiguk',
  hideFailed: 'Toqqorsinnaanngilarput. Misileqqiguk.',
  hideSection: 'Immikkoortoq {{seccion}} toqqoruk',
  sectionHidden: 'Immikkoortoq {{seccion}} qulequtaasa takujunnaassavatit. Allanngortissaguit takuuk: {{ajustes}}.',
};
