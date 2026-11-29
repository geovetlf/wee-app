/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Tratamiento informal (du), como el resto del alemán de Weë.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Melden',
  subtitle: 'Erzähl uns, was mit diesem Inhalt los ist.',
  chooseReason: 'Wähle einen Grund',
  send: 'Meldung senden',
  sending: 'Meldung wird gesendet…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Belästigung oder Mobbing',
  reasonHate: 'Hass oder Diskriminierung',
  reasonSexual: 'Sexuelle Inhalte',
  reasonViolence: 'Gewalt',
  reasonScam: 'Betrug oder Täuschung',
  reasonImpersonation: 'Identitätsdiebstahl',
  reasonIllegal: 'Illegale Inhalte',
  reasonSelfHarm: 'Selbstverletzung oder Suizid',
  reasonOther: 'Anderer Grund',
  successTitle: 'Meldung erhalten',
  successBody: 'Danke, dass du hilfst, Weë sicher zu halten.',
  duplicateTitle: 'Das hast du bereits gemeldet',
  duplicateBody: 'Deine Meldung zu diesem Inhalt liegt uns schon vor.',
  errorTitle: 'Wir konnten deine Meldung nicht senden.',
  errorBody: 'Versuch es noch einmal.',
  errorOffline: 'Keine Verbindung. Versuch es noch einmal.',
  errorRateLimited: 'Du hast viele Meldungen hintereinander gesendet. Versuch es später noch einmal.',
  errorUnavailable: 'Dieser Inhalt ist nicht mehr verfügbar.',
  block: 'Blockieren',
  unblock: 'Blockierung aufheben',
  blockTitle: '{{nombre}} blockieren?',
  blockBody: 'Du siehst dann keine Beiträge, Kommentare, Weëls und Nachrichten dieser Person mehr in deinem Konto, mit keinem deiner Profile. Die Person wird nicht benachrichtigt, und du kannst die Blockierung jederzeit aufheben.',
  blockedNotice: 'Du hast diese Person blockiert: Du siehst weder ihre Beiträge noch ihre Nachrichten.',
  blockFailed: 'Die Blockierung konnte nicht abgeschlossen werden. Versuch es noch einmal.',
  reasonMinor: 'Betrifft oder gefährdet eine minderjährige Person',
  reasonRestrictedGoods: 'Verkauf von Drogen, Waffen oder anderen verbotenen Artikeln',
  reasonFalseInfo: 'Falsche oder irreführende Informationen',
  reasonIntellectualProperty: 'Nutzt das Werk oder die Marke einer anderen Person ohne Erlaubnis',
  hintMinor: 'Wenn ein Kind oder eine jugendliche Person gerade in Gefahr ist, informiere auch die Behörden in deinem Land.',
  hintSelfHarm: 'Wenn gerade jemand in Gefahr ist, ruf auch den Notruf in deinem Land an.',
  hintIntellectualProperty: 'Für Musik, Videos, Bilder oder Marken, die ohne Erlaubnis genutzt werden. Wer die Rechte hat, kann die Entfernung verlangen.',
  hide: 'Das will ich nicht sehen',
  hideHint: 'Nur für dich ausgeblendet. Niemand wird benachrichtigt.',
  hiddenNotice: 'Du siehst diesen Beitrag nicht mehr.',
  undoHide: 'Rückgängig',
  hideFailed: 'Wir konnten den Beitrag nicht ausblenden. Versuch es noch einmal.',
  hideSection: 'Rubrik {{seccion}} ausblenden',
  sectionHidden: 'Du siehst keine Schlagzeilen aus {{seccion}} mehr. Ändern kannst du das unter {{ajustes}}.',
};
