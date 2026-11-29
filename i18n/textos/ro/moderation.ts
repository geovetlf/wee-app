/*
 * RUMANO — Moderación: denunciar algo —una publicación, un comentario, un perfil— desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Los motivos son categorías en lenguaje normal, no términos legales. La
 * confirmación dice solo que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Raportează',
  subtitle: 'Spune-ne ce se întâmplă cu acest conținut.',
  chooseReason: 'Alege un motiv',
  send: 'Trimite raportul',
  sending: 'Se trimite raportul…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Hărțuire sau intimidare',
  reasonHate: 'Ură sau discriminare',
  reasonSexual: 'Conținut sexual',
  reasonViolence: 'Violență',
  reasonScam: 'Înșelătorie sau fraudă',
  reasonImpersonation: 'Uzurpare de identitate',
  reasonIllegal: 'Conținut ilegal',
  reasonSelfHarm: 'Autovătămare sau sinucidere',
  reasonOther: 'Alt motiv',
  successTitle: 'Raport primit',
  successBody: 'Îți mulțumim că ne ajuți să păstrăm Weë un loc sigur.',
  duplicateTitle: 'Ai raportat deja acest conținut',
  duplicateBody: 'Am primit deja raportul tău despre acest conținut.',
  errorTitle: 'Nu am putut trimite raportul tău.',
  errorBody: 'Încearcă din nou.',
  errorOffline: 'Nu există conexiune. Încearcă din nou.',
  errorRateLimited: 'Ai trimis multe rapoarte într-un timp scurt. Încearcă mai târziu.',
  errorUnavailable: 'Acest conținut nu mai este disponibil.',
  block: 'Blochează',
  unblock: 'Deblochează',
  blockTitle: 'Blochezi utilizatorul {{nombre}}?',
  blockBody: 'Nu vei mai vedea postările, comentariile, Weëls și mesajele acestei persoane în contul tău, de pe niciunul dintre profilurile tale. Persoana nu este anunțată și poți debloca oricând vrei.',
  blockedNotice: 'Ai blocat această persoană: nu vei vedea ce publică și nici mesajele ei.',
  blockFailed: 'Nu am putut finaliza blocarea. Încearcă din nou.',
  reasonMinor: 'Implică sau pune în pericol un minor',
  reasonRestrictedGoods: 'Vânzare de droguri, arme sau alte articole interzise',
  reasonFalseInfo: 'Informații false sau înșelătoare',
  reasonIntellectualProperty: 'Folosește opera sau marca altcuiva fără permisiune',
  hintMinor: 'Dacă un minor este în pericol chiar acum, anunță și autoritățile din țara ta.',
  hintSelfHarm: 'Dacă cineva este în pericol chiar acum, sună și la serviciile de urgență din țara ta.',
  hintIntellectualProperty: 'Pentru muzică, videoclipuri, imagini sau mărci folosite fără permisiune. Titularul drepturilor poate cere eliminarea.',
  hide: 'Nu vreau să văd asta',
  hideHint: 'Ascuns doar pentru tine. Nimeni nu este anunțat.',
  hiddenNotice: 'Nu vei mai vedea această postare.',
  undoHide: 'Anulează',
  hideFailed: 'Nu am reușit să o ascundem. Încearcă din nou.',
  hideSection: 'Ascunde secțiunea {{seccion}}',
  sectionHidden: 'Nu vei mai vedea titluri din {{seccion}}. Poți schimba asta în {{ajustes}}.',
};
