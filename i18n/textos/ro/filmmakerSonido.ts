/* PROVISIONAL: inglés SIN traducir y SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
import { ConPlurales } from '../ru/plurales';

export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Personalizează vocea și sunetele',
  subCharacter: 'Toate scenele lui vor folosi această voce. O poți schimba scenă cu scenă.',
  subScene: 'Această scenă folosește vocea personajului. Schimb-o doar aici, dacă vrei.',
  subShot: 'Acest cadru folosește vocea scenei sale. Schimb-o doar aici, dacă vrei.',
  forName: 'Pentru {{nombre}}',

  layerVoice: 'Voce',
  layerMusic: 'Muzică',
  layerEffects: 'Efecte sonore',

  voiceAuto: 'Voce implicită',
  voiceAutoNote: 'Weë alege vocea care i se potrivește cel mai bine.',
  voiceInherit: 'Folosește aceeași voce ca {{origen}}',
  voiceInheritNow: 'Vocea actuală: {{voz}}',
  originCharacter: 'personajul',
  originScene: 'scena',
  originAuto: 'Weë',
  selected: 'Aleasă',

  filterLanguage: 'Limbă',
  filterTone: 'Ton',
  filterAll: 'Toate',
  langEs: 'Spaniolă',
  langEn: 'Engleză',
  langPt: 'Portugheză',
  langFr: 'Franceză',
  toneWarm: 'Caldă',
  toneDeep: 'Gravă',
  toneClear: 'Clară',
  toneSoft: 'Blândă',
  toneNarrator: 'Narator',
  voiceCount_one: '{{contador}} voce',
  voiceCount_few: '{{contador}} voci',
  voiceCount_other: '{{contador}} de voci',
  noMatch: 'Nu există nicio voce cu această limbă și acest ton.',
  clearFilters: 'Șterge filtrele',

  exampleTag: 'Exemplu',
  exampleNote: 'Aceste voci sunt de exemplu: catalogul real nu a ajuns încă în aplicație.',
  sampleListen: 'Ascultă o mostră: {{voz}}',
  sampleClosed: 'Închis: ascultarea unei mostre consumă Credits, iar prețul ei urmează să fie confirmat.',

  uploadTitle: 'Încarcă un fișier cu un ton de voce',
  uploadClosed: 'Închis până se autorizează încărcarea audio și folosirea propriei voci cu consimțământ. Deocamdată, Weë nu clonează voci.',
  musicClosed: 'Închis: Weë Music nu e încă conectat.',
  effectsClosed: 'Închis: efectele sonore nu au încă furnizor și nici preț măsurat.',

  priceTitle: 'Preț',
  priceUnknown: 'Preț de confirmat',
  priceNote: 'Costul în Credits va apărea aici când va fi măsurat.',
  done: 'Gata',
};
