/*
 * ALEMÁN SUIZO (de-CH) — Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Variante del alemán base (de/moderation.ts). Aquí el alemán base no tiene ß, comillas
 * ni léxico que cambie en Suiza, así que las frases son las mismas.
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
};
