/*
 * FINÉS — Moderación: denunciar algo desde cualquier sitio de Weë. Tipado
 * contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * «Denunciar» es «Ilmianna» (glosario) y el reporte es «ilmoitus». «Spam» se
 * queda en inglés, como en el español y el inglés. La confirmación dice solo lo
 * que es verdad: que el reporte se RECIBIÓ («vastaanotettu»).
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Ilmianna',
  subtitle: 'Kerro, mitä tässä sisällössä on vialla.',
  chooseReason: 'Valitse syy',
  send: 'Lähetä ilmoitus',
  sending: 'Lähetetään ilmoitusta…',
  reasonSpam: 'Roskasisältö',
  reasonHarassment: 'Häirintä tai kiusaaminen',
  reasonHate: 'Vihapuhe tai syrjintä',
  reasonSexual: 'Seksuaalinen sisältö',
  reasonViolence: 'Väkivalta',
  reasonScam: 'Huijaus tai petos',
  reasonImpersonation: 'Toisena henkilönä esiintyminen',
  reasonIllegal: 'Laiton sisältö',
  reasonSelfHarm: 'Itsensä vahingoittaminen tai itsemurha',
  reasonOther: 'Muu syy',
  successTitle: 'Ilmoitus vastaanotettu',
  successBody: 'Kiitos, että autat pitämään Weë-yhteisön turvallisena.',
  duplicateTitle: 'Olet jo ilmiantanut tämän',
  duplicateBody: 'Olemme jo saaneet ilmoituksesi tästä sisällöstä.',
  errorTitle: 'Ilmoitustasi ei voitu lähettää.',
  errorBody: 'Yritä uudelleen.',
  errorOffline: 'Ei yhteyttä. Yritä uudelleen.',
  errorRateLimited: 'Olet lähettänyt monta ilmoitusta peräkkäin. Yritä myöhemmin uudelleen.',
  errorUnavailable: 'Tämä sisältö ei ole enää saatavilla.',
  block: 'Estä',
  unblock: 'Poista esto',
  blockTitle: 'Estetäänkö {{nombre}}?',
  blockBody: 'Et enää näe hänen julkaisujaan, kommenttejaan, Weëls-videoitaan etkä viestejään tililläsi, millään profiilillasi. Hänelle ei ilmoiteta, ja voit poistaa eston milloin haluat.',
  blockedNotice: 'Olet estänyt tämän henkilön: et näe hänen julkaisujaan etkä viestejään.',
  blockFailed: 'Eston viimeistely epäonnistui. Yritä uudelleen.',
  reasonMinor: 'Koskee alaikäistä tai vaarantaa hänet',
  reasonRestrictedGoods: 'Huumeiden, aseiden tai muiden kiellettyjen tuotteiden myynti',
  reasonFalseInfo: 'Väärää tai harhaanjohtavaa tietoa',
  reasonIntellectualProperty: 'Käyttää toisen teosta tai tavaramerkkiä ilman lupaa',
  hintMinor: 'Jos alaikäinen on vaarassa juuri nyt, ilmoita myös oman maasi viranomaisille.',
  hintSelfHarm: 'Jos joku on vaarassa juuri nyt, soita myös oman maasi hätänumeroon.',
  hintIntellectualProperty: 'Musiikille, videoille, kuville tai tavaramerkeille, joita käytetään ilman lupaa. Oikeuksien haltija voi pyytää poistoa.',
  hide: 'En halua nähdä tätä',
  hideHint: 'Piilotettu vain sinulta. Kenellekään ei ilmoiteta.',
  hiddenNotice: 'Et näe tätä julkaisua enää.',
  undoHide: 'Kumoa',
  hideFailed: 'Piilottaminen ei onnistunut. Yritä uudelleen.',
  hideSection: 'Piilota osio {{seccion}}',
  sectionHidden: 'Et näe enää otsikoita osiosta {{seccion}}. Voit muuttaa tämän kohdassa {{ajustes}}.',
};
