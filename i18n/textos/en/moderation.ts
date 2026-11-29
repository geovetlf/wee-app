/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Y además es el último escalón del respaldo, así que no puede tener huecos.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Report',
  subtitle: 'Tell us what is happening with this content.',
  chooseReason: 'Choose a reason',
  send: 'Send report',
  sending: 'Sending report…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Harassment or bullying',
  reasonHate: 'Hate or discrimination',
  reasonSexual: 'Sexual content',
  reasonViolence: 'Violence',
  reasonScam: 'Scam or fraud',
  reasonImpersonation: 'Impersonation',
  reasonIllegal: 'Illegal content',
  reasonSelfHarm: 'Self-harm or suicide',
  reasonOther: 'Something else',
  successTitle: 'Report received',
  successBody: 'Thanks for helping keep Weë safe.',
  duplicateTitle: 'You already reported this',
  duplicateBody: 'We already have your report about this content.',
  errorTitle: 'We could not send your report.',
  errorBody: 'Please try again.',
  errorOffline: 'No connection. Please try again.',
  errorRateLimited: 'You have sent many reports in a row. Try again later.',
  errorUnavailable: 'This content is no longer available.',
  block: 'Block',
  unblock: 'Unblock',
  blockTitle: 'Block {{nombre}}?',
  blockBody: 'You will stop seeing their posts, comments, Weëls and messages on your account, from any of your profiles. They are not notified, and you can unblock them whenever you want.',
  blockedNotice: 'You have blocked this person: you will not see what they post or their messages.',
  blockFailed: 'We could not complete the block. Please try again.',
  reasonMinor: 'Involves or endangers a minor',
  reasonRestrictedGoods: 'Selling drugs, weapons or other prohibited items',
  reasonFalseInfo: 'False or misleading information',
  reasonIntellectualProperty: 'Uses someone else’s work or brand without permission',
  hintMinor: 'If a minor is in danger right now, also contact the authorities in your country.',
  hintSelfHarm: 'If someone is in danger right now, also call the emergency services in your country.',
  hintIntellectualProperty: 'For music, videos, images or brands used without permission. The rights holder can ask for it to be removed.',
  hide: 'I don’t want to see this',
  hideHint: 'Hidden only for you. Nobody is notified.',
  hiddenNotice: 'You won’t see this post anymore.',
  undoHide: 'Undo',
  hideFailed: 'We could not hide it. Please try again.',
  hideSection: 'Hide the {{seccion}} section',
  sectionHidden: 'You won’t see headlines from {{seccion}} anymore. You can change this in {{ajustes}}.',
};
