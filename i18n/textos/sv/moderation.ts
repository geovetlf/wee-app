/*
 * SUECO — Moderación: denunciar una publicación, un comentario o un perfil desde cualquier sitio
 * de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * «Denunciar» es «Anmäl» y el reporte, «anmälan» (pl. anmälningar), como en Meta, TikTok y Bluesky
 * (glosario 9.2). La confirmación dice solo que la anmälan se RECIBIÓ —«Anmälan har tagits
 * emot»—: nunca que se revisará ni que se quitará nada. Los motivos van en lenguaje corriente,
 * como en Instagram y TikTok; «Spam» se escribe igual que en español porque es también la palabra
 * sueca. `successBody` no pone un adjetivo junto a Weë (no se sabe su género): «göra Weë till en
 * trygg plats». Los errores siguen el patrón «Det gick inte att …» / «Försök igen» de la guía.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Anmäl',
  subtitle: 'Berätta vad som är fel med det här innehållet.',
  chooseReason: 'Välj en anledning',
  send: 'Skicka anmälan',
  sending: 'Skickar anmälan…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Trakasserier eller mobbning',
  reasonHate: 'Hat eller diskriminering',
  reasonSexual: 'Sexuellt innehåll',
  reasonViolence: 'Våld',
  reasonScam: 'Bluff eller bedrägeri',
  reasonImpersonation: 'Identitetsstöld',
  reasonIllegal: 'Olagligt innehåll',
  reasonSelfHarm: 'Självskada eller självmord',
  reasonOther: 'Annan anledning',
  successTitle: 'Anmälan har tagits emot',
  successBody: 'Tack för att du hjälper oss att göra Weë till en trygg plats.',
  duplicateTitle: 'Du har redan anmält det här',
  duplicateBody: 'Vi har redan tagit emot din anmälan om det här innehållet.',
  errorTitle: 'Det gick inte att skicka anmälan.',
  errorBody: 'Försök igen.',
  errorOffline: 'Ingen internetanslutning. Försök igen.',
  errorRateLimited: 'Du har skickat många anmälningar i rad. Försök igen senare.',
  errorUnavailable: 'Det här innehållet är inte längre tillgängligt.',
  block: 'Blockera',
  unblock: 'Avblockera',
  blockTitle: 'Vill du blockera {{nombre}}?',
  blockBody: 'Du slutar se personens inlägg, kommentarer, Weëls och meddelanden på ditt konto, oavsett vilken av dina profiler du använder. Personen får inget meddelande och du kan avblockera när du vill.',
  blockedNotice: 'Du har blockerat den här personen: du ser inte det personen publicerar eller personens meddelanden.',
  blockFailed: 'Vi kunde inte slutföra blockeringen. Försök igen.',
  reasonMinor: 'Gäller eller utsätter en minderårig för fara',
  reasonRestrictedGoods: 'Försäljning av droger, vapen eller andra förbjudna varor',
  reasonFalseInfo: 'Falsk eller vilseledande information',
  reasonIntellectualProperty: 'Använder någon annans verk eller varumärke utan tillstånd',
  hintMinor: 'Om en minderårig är i fara just nu, kontakta också myndigheterna i ditt land.',
  hintSelfHarm: 'Om någon är i fara just nu, ring också larmnumret i ditt land.',
  hintIntellectualProperty: 'För musik, videor, bilder eller varumärken som används utan tillstånd. Den som har rättigheterna kan begära att det tas bort.',
  hide: 'Jag vill inte se det här',
  hideHint: 'Döljs bara för dig. Ingen meddelas.',
  hiddenNotice: 'Du ser inte det här inlägget längre.',
  undoHide: 'Ångra',
  hideFailed: 'Vi kunde inte dölja det. Försök igen.',
  hideSection: 'Dölj avsnittet {{seccion}}',
  sectionHidden: 'Du ser inte längre rubriker från {{seccion}}. Du kan ändra det under {{ajustes}}.',
};
