/*
 * BOSNIO — Moderación: denunciar algo —una publicación, un comentario, un perfil— desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Los motivos son categorías en lenguaje normal, no términos legales. La
 * confirmación dice solo que la denuncia («prijava») se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Prijavi',
  subtitle: 'Reci nam šta nije u redu s ovim sadržajem.',
  chooseReason: 'Odaberi razlog',
  send: 'Pošalji prijavu',
  sending: 'Slanje prijave…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Uznemiravanje ili zastrašivanje',
  reasonHate: 'Mržnja ili diskriminacija',
  reasonSexual: 'Seksualni sadržaj',
  reasonViolence: 'Nasilje',
  reasonScam: 'Prevara',
  reasonImpersonation: 'Lažno predstavljanje',
  reasonIllegal: 'Nezakonit sadržaj',
  reasonSelfHarm: 'Samopovređivanje ili samoubistvo',
  reasonOther: 'Drugi razlog',
  successTitle: 'Prijava primljena',
  successBody: 'Hvala što nam pomažeš da Weë ostane siguran.',
  duplicateTitle: 'Ovo je već prijavljeno',
  duplicateBody: 'Tvoju prijavu ovog sadržaja već smo primili.',
  errorTitle: 'Nismo mogli poslati tvoju prijavu.',
  errorBody: 'Pokušaj ponovo.',
  errorOffline: 'Nema veze s internetom. Pokušaj ponovo.',
  errorRateLimited: 'Previše prijava zaredom. Pokušaj kasnije.',
  errorUnavailable: 'Ovaj sadržaj više nije dostupan.',
  block: 'Blokiraj',
  unblock: 'Odblokiraj',
  blockTitle: 'Blokirati korisnika {{nombre}}?',
  blockBody: 'Više nećeš vidjeti njegove objave, komentare, Weëls i poruke na svom računu, ni sa jednog od svojih profila. Ne dobija obavještenje, a blokadu možeš ukloniti kad god želiš.',
  blockedNotice: 'Ova osoba je blokirana: nećeš vidjeti šta objavljuje ni njene poruke.',
  blockFailed: 'Nismo uspjeli dovršiti blokiranje. Pokušaj ponovo.',
};
