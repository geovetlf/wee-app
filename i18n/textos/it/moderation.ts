/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Tratamiento informal (tu) y apóstrofo tipográfico ’.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Segnala',
  subtitle: 'Raccontaci cosa succede con questo contenuto.',
  chooseReason: 'Scegli un motivo',
  send: 'Invia segnalazione',
  sending: 'Invio della segnalazione…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Molestie o intimidazioni',
  reasonHate: 'Odio o discriminazione',
  reasonSexual: 'Contenuto sessuale',
  reasonViolence: 'Violenza',
  reasonScam: 'Truffa o frode',
  reasonImpersonation: 'Furto d’identità',
  reasonIllegal: 'Contenuto illegale',
  reasonSelfHarm: 'Autolesionismo o suicidio',
  reasonOther: 'Altro motivo',
  successTitle: 'Segnalazione ricevuta',
  successBody: 'Grazie per aiutarci a mantenere Weë sicuro.',
  duplicateTitle: 'L’avevi già segnalato',
  duplicateBody: 'Abbiamo già ricevuto la tua segnalazione su questo contenuto.',
  errorTitle: 'Non siamo riusciti a inviare la tua segnalazione.',
  errorBody: 'Riprova.',
  errorOffline: 'Nessuna connessione. Riprova.',
  errorRateLimited: 'Hai inviato molte segnalazioni di seguito. Riprova più tardi.',
  errorUnavailable: 'Questo contenuto non è più disponibile.',
  block: 'Blocca',
  unblock: 'Sblocca',
  blockTitle: 'Bloccare {{nombre}}?',
  blockBody: 'Non vedrai più i suoi post, commenti, Weëls e messaggi nel tuo account, con nessuno dei tuoi profili. Non riceve alcun avviso e puoi annullare quando vuoi.',
  blockedNotice: 'Hai bloccato questa persona: non vedrai ciò che pubblica né i suoi messaggi.',
  blockFailed: 'Non siamo riusciti a completare il blocco. Riprova.',
  reasonMinor: 'Coinvolge o mette in pericolo un minore',
  reasonRestrictedGoods: 'Vendita di droghe, armi o altri articoli vietati',
  reasonFalseInfo: 'Informazioni false o ingannevoli',
  reasonIntellectualProperty: 'Usa l’opera o il marchio di un’altra persona senza permesso',
  hintMinor: 'Se un minore è in pericolo in questo momento, avvisa anche le autorità del tuo paese.',
  hintSelfHarm: 'Se qualcuno è in pericolo in questo momento, chiama anche i servizi di emergenza del tuo paese.',
  hintIntellectualProperty: 'Per musica, video, immagini o marchi usati senza permesso. Chi detiene i diritti può chiederne la rimozione.',
  hide: 'Non voglio vedere questo',
  hideHint: 'Nascosto solo per te. Nessuno viene avvisato.',
  hiddenNotice: 'Non vedrai più questo post.',
  undoHide: 'Annulla',
  hideFailed: 'Non siamo riusciti a nasconderlo. Riprova.',
  hideSection: 'Nascondi la sezione {{seccion}}',
  sectionHidden: 'Non vedrai più i titoli di {{seccion}}. Puoi cambiarlo in {{ajustes}}.',
};
