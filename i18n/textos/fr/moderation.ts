/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Tratamiento informal (tu) y apóstrofo tipográfico ’. Sin ? ! ni : para no
 * depender del espacio fino que pide la tipografía francesa.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Signaler',
  subtitle: 'Dis-nous ce qui se passe avec ce contenu.',
  chooseReason: 'Choisis un motif',
  send: 'Envoyer le signalement',
  sending: 'Envoi du signalement…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Harcèlement ou intimidation',
  reasonHate: 'Haine ou discrimination',
  reasonSexual: 'Contenu sexuel',
  reasonViolence: 'Violence',
  reasonScam: 'Arnaque ou fraude',
  reasonImpersonation: 'Usurpation d’identité',
  reasonIllegal: 'Contenu illégal',
  reasonSelfHarm: 'Automutilation ou suicide',
  reasonOther: 'Autre motif',
  successTitle: 'Signalement reçu',
  successBody: 'Merci de nous aider à garder Weë sûr.',
  duplicateTitle: 'Tu l’avais déjà signalé',
  duplicateBody: 'Nous avons déjà reçu ton signalement sur ce contenu.',
  errorTitle: 'Nous n’avons pas pu envoyer ton signalement.',
  errorBody: 'Réessaie.',
  errorOffline: 'Pas de connexion. Réessaie.',
  errorRateLimited: 'Tu as envoyé beaucoup de signalements à la suite. Réessaie plus tard.',
  errorUnavailable: 'Ce contenu n’est plus disponible.',
  block: 'Bloquer',
  unblock: 'Débloquer',
  blockTitle: 'Bloquer {{nombre}} ?',
  blockBody: 'Tu ne verras plus ses publications, commentaires, Weëls et messages sur ton compte, avec aucun de tes profils. La personne n’est pas prévenue et tu peux la débloquer quand tu veux.',
  blockedNotice: 'Tu as bloqué cette personne : tu ne verras ni ce qu’elle publie ni ses messages.',
  blockFailed: 'Impossible de terminer le blocage. Réessaie.',
  reasonMinor: 'Implique ou met en danger un mineur',
  reasonRestrictedGoods: 'Vente de drogues, d’armes ou d’autres articles interdits',
  reasonFalseInfo: 'Information fausse ou trompeuse',
  reasonIntellectualProperty: 'Utilise l’œuvre ou la marque de quelqu’un d’autre sans autorisation',
  hintMinor: 'Si un mineur est en danger en ce moment, préviens aussi les autorités de ton pays.',
  hintSelfHarm: 'Si quelqu’un est en danger en ce moment, appelle aussi les services d’urgence de ton pays.',
  hintIntellectualProperty: 'Pour la musique, les vidéos, les images ou les marques utilisées sans autorisation. Le titulaire des droits peut demander le retrait.',
  hide: 'Je ne veux pas voir ça',
  hideHint: 'Masqué pour toi seulement. Personne n’est prévenu.',
  hiddenNotice: 'Tu ne verras plus cette publication.',
  undoHide: 'Annuler',
  hideFailed: 'Nous n’avons pas pu la masquer. Réessaie.',
  hideSection: 'Masquer la rubrique {{seccion}}',
  sectionHidden: 'Tu ne verras plus les titres de {{seccion}}. Tu peux changer ça dans {{ajustes}}.',
};
