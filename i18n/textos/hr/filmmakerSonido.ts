import { ConPlurales } from '../ru/plurales';
/* PROVISIONAL: traducido al croata desde el español (2026-11-27, PR #50), SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Prilagodi glas i zvukove',
  subCharacter: 'Sve njegove scene koristit će ovaj glas. Moći ćeš ga mijenjati scenu po scenu.',
  subScene: 'Ova scena koristi glas lika. Promijeni ga samo ovdje ako želiš.',
  subShot: 'Ovaj kadar koristi glas svoje scene. Promijeni ga samo ovdje ako želiš.',
  forName: 'Za: {{nombre}}',

  layerVoice: 'Glas',
  layerMusic: 'Glazba',
  layerEffects: 'Zvučni efekti',

  voiceAuto: 'Zadani glas',
  voiceAutoNote: 'Weë bira glas koji mu najbolje pristaje.',
  voiceInherit: 'Koristi glas: {{origen}}',
  voiceInheritNow: 'Sada se čuje: {{voz}}',
  originCharacter: 'lik',
  originScene: 'scena',
  originAuto: 'Weë',
  selected: 'Odabran',

  filterLanguage: 'Jezik',
  filterTone: 'Ton',
  filterAll: 'Svi',
  langEs: 'Španjolski',
  langEn: 'Engleski',
  langPt: 'Portugalski',
  langFr: 'Francuski',
  toneWarm: 'Topao',
  toneDeep: 'Dubok',
  toneClear: 'Jasan',
  toneSoft: 'Mek',
  toneNarrator: 'Pripovjedač',
  voiceCount_one: '{{contador}} glas',
  voiceCount_few: '{{contador}} glasa',
  voiceCount_other: '{{contador}} glasova',
  noMatch: 'Nema nijednog glasa s tim jezikom i tonom.',
  clearFilters: 'Ukloni filtre',

  exampleTag: 'Primjer',
  exampleNote: 'Ovo su ogledni glasovi: pravi katalog još nije stigao u aplikaciju.',
  sampleListen: 'Poslušaj uzorak: {{voz}}',
  sampleClosed: 'Zatvoreno: slušanje uzorka troši Credits, a cijena još nije potvrđena.',

  uploadTitle: 'Prenesi datoteku s tonom glasa',
  uploadClosed: 'Zatvoreno dok se ne odobri prenošenje zvuka i korištenje vlastitog glasa uz privolu. Weë zasad ne klonira glasove.',
  musicClosed: 'Zatvoreno: Weë Music još nije povezan.',
  effectsClosed: 'Zatvoreno: zvučni efekti još nemaju pružatelja ni izmjerenu cijenu.',

  priceTitle: 'Cijena',
  priceUnknown: 'Cijena će se potvrditi',
  priceNote: 'Trošak u Credits pojavit će se ovdje kad bude izmjeren.',
  done: 'Gotovo',
};
