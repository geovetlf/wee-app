/*
 * Moderación en croata: denunciar algo —una publicación, un comentario, un
 * perfil— desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Tuteo («ti»). Los motivos son categorías en lenguaje normal, no términos
 * legales. La confirmación dice solo lo que es verdad: que el reporte se
 * RECIBIÓ. Las frases que en español llevan participio con género («Ya lo
 * habías denunciado», «Has enviado») se dicen sin él.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Prijavi',
  subtitle: 'Reci nam što nije u redu s ovim sadržajem.',
  chooseReason: 'Odaberi razlog',
  send: 'Pošalji prijavu',
  sending: 'Slanje prijave…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Uznemiravanje ili zastrašivanje',
  reasonHate: 'Mržnja ili diskriminacija',
  reasonSexual: 'Seksualni sadržaj',
  reasonViolence: 'Nasilje',
  reasonScam: 'Prijevara ili obmana',
  reasonImpersonation: 'Lažno predstavljanje',
  reasonIllegal: 'Nezakonit sadržaj',
  reasonSelfHarm: 'Samoozljeđivanje ili samoubojstvo',
  reasonOther: 'Drugi razlog',
  successTitle: 'Prijava zaprimljena',
  successBody: 'Hvala što nam pomažeš održati Weë sigurnim.',
  duplicateTitle: 'Već prijavljeno',
  duplicateBody: 'Tvoju prijavu ovog sadržaja već smo zaprimili.',
  errorTitle: 'Nismo mogli poslati tvoju prijavu.',
  errorBody: 'Pokušaj ponovno.',
  errorOffline: 'Nema veze s internetom. Pokušaj ponovno.',
  errorRateLimited: 'Previše prijava zaredom. Pokušaj ponovno kasnije.',
  errorUnavailable: 'Ovaj sadržaj više nije dostupan.',
  block: 'Blokiraj',
  unblock: 'Odblokiraj',
  blockTitle: 'Blokirati korisnika {{nombre}}?',
  blockBody: 'Više nećeš vidjeti njegove objave, komentare, Weëls i poruke na svojem računu, ni s jednog od svojih profila. Ne dobiva obavijest, a blokadu možeš ukloniti kad god želiš.',
  blockedNotice: 'Ova je osoba blokirana: nećeš vidjeti što objavljuje ni njezine poruke.',
  blockFailed: 'Nismo uspjeli dovršiti blokiranje. Pokušaj ponovno.',
  reasonMinor: 'Tiče se maloljetnika ili ga ugrožava',
  reasonRestrictedGoods: 'Prodaja droge, oružja ili drugih zabranjenih stvari',
  reasonFalseInfo: 'Lažne ili obmanjujuće informacije',
  reasonIntellectualProperty: 'Koristi tuđe djelo ili žig bez dopuštenja',
  hintMinor: 'Ako je maloljetnik u opasnosti upravo sada, obavijesti i nadležna tijela u svojoj zemlji.',
  hintSelfHarm: 'Ako je netko u opasnosti upravo sada, nazovi i hitne službe u svojoj zemlji.',
  hintIntellectualProperty: 'Za glazbu, videozapise, slike ili žigove korištene bez dopuštenja. Nositelj prava može zatražiti uklanjanje.',
  hide: 'Ne želim ovo vidjeti',
  hideHint: 'Skriveno samo za tebe. Nitko ne dobiva obavijest.',
  hiddenNotice: 'Više nećeš vidjeti ovu objavu.',
  undoHide: 'Poništi',
  hideFailed: 'Nismo uspjeli sakriti. Pokušaj ponovno.',
  hideSection: 'Sakrij odjeljak {{seccion}}',
  sectionHidden: 'Više nećeš vidjeti naslove iz odjeljka {{seccion}}. To možeš promijeniti u {{ajustes}}.',
};
