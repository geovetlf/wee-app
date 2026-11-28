/*
 * Los cinco destinos de la barra inferior, en croata.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Tuteo («ti»). «Inicio» es «Početna», igual que `menu.home`. «Weë» no se
 * declina: «aplikacije Weë».
 */
export const nav: typeof import('../es/nav').nav = {
  home: 'Početna',
  search: 'Pretraži',
  create: 'Stvori',
  talk: 'WeeTalk',
  notifications: 'Obavijesti',
  notificationsUnread: 'Obavijesti: imaš nepročitanih obavijesti',
  current: 'trenutačni odjeljak',
  goTo: 'Idi na {{nombre}}',
  weeNavigation: 'Navigacija aplikacije Weë',
  goHome: 'Idi na početnu',
  myProfile: 'Idi na moj profil',
  openWeeAi: 'Otvori Weë AI',
  goToWeeAi: 'Idi na Weë AI',
  weeAiQuestion: 'Što želiš stvoriti danas?',
  weeAiPitch: 'Reci Weë što želiš. Weë se brine za AI.',
  brandSlogan: 'Zamisli · Stvori · Poveži se',
  documentTitle: 'Weë - {{eslogan}}',
  /* Rediseño del 2026-11-15: los destinos nuevos de la barra. WeëAI es marca. Sin revisión nativa. */
  weeAi: 'WeëAI',
  messages: 'Poruke',
  myWee: 'Moj Weë',
  holdForFaces: 'Drži pritisnuto za promjenu lica',
};
