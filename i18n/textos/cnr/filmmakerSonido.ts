import { ConPlurales } from '../ru/plurales';
/* PROVISIONAL: traducido al montenegrino desde el español (2026-11-27, PR #50), SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Prilagodi glas i zvukove',
  subCharacter: 'Sve njegove scene koristiće ovaj glas. Moći ćeš ga mijenjati scenu po scenu.',
  subScene: 'Ova scena koristi glas lika. Promijeni ga samo ovdje ako želiš.',
  subShot: 'Ovaj kadar koristi glas svoje scene. Promijeni ga samo ovdje ako želiš.',
  forName: 'Za: {{nombre}}',

  layerVoice: 'Glas',
  layerMusic: 'Muzika',
  layerEffects: 'Zvučni efekti',

  voiceAuto: 'Podrazumijevani glas',
  voiceAutoNote: 'Weë bira glas koji mu najbolje pristaje.',
  voiceInherit: 'Koristi glas: {{origen}}',
  voiceInheritNow: 'Sada se čuje: {{voz}}',
  originCharacter: 'lik',
  originScene: 'scena',
  originAuto: 'Weë',
  selected: 'Izabran',

  filterLanguage: 'Jezik',
  filterTone: 'Ton',
  filterAll: 'Svi',
  langEs: 'Španski',
  langEn: 'Engleski',
  langPt: 'Portugalski',
  langFr: 'Francuski',
  toneWarm: 'Topao',
  toneDeep: 'Dubok',
  toneClear: 'Jasan',
  toneSoft: 'Mek',
  toneNarrator: 'Narator',
  voiceCount_one: '{{contador}} glas',
  voiceCount_few: '{{contador}} glasa',
  voiceCount_other: '{{contador}} glasova',
  noMatch: 'Nema nijednog glasa sa tim jezikom i tonom.',
  clearFilters: 'Ukloni filtere',

  exampleTag: 'Primjer',
  exampleNote: 'Ovo su glasovi za primjer: pravi katalog još nije stigao u aplikaciju.',
  sampleListen: 'Poslušaj uzorak: {{voz}}',
  sampleClosed: 'Zatvoreno: slušanje uzorka troši Credits, a cijena još nije potvrđena.',

  uploadTitle: 'Otpremi fajl sa tonom glasa',
  uploadClosed: 'Zatvoreno dok se ne odobri otpremanje zvuka i korišćenje sopstvenog glasa uz saglasnost. Weë za sada ne klonira glasove.',
  musicClosed: 'Zatvoreno: Weë Music još nije povezan.',
  effectsClosed: 'Zatvoreno: zvučni efekti još nemaju provajdera ni izmjerenu cijenu.',

  priceTitle: 'Cijena',
  priceUnknown: 'Cijena će biti potvrđena',
  priceNote: 'Trošak u Credits pojaviće se ovdje kada bude izmjeren.',
  done: 'Gotovo',
};
