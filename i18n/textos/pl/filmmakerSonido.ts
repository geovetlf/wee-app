import { ConPlurales } from '../ru/plurales';

/* Traducido al polaco desde el español (2026-11-27), SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Dostosuj głos i dźwięki',
  subCharacter: 'Wszystkie sceny tej postaci będą używać tego głosu. Możesz go zmieniać scena po scenie.',
  subScene: 'Ta scena używa głosu postaci. Zmień go tylko tutaj, jeśli chcesz.',
  subShot: 'Ten kadr używa głosu swojej sceny. Zmień go tylko tutaj, jeśli chcesz.',
  forName: 'Dla: {{nombre}}',

  layerVoice: 'Głos',
  layerMusic: 'Muzyka',
  layerEffects: 'Efekty dźwiękowe',

  voiceAuto: 'Domyślny głos',
  voiceAutoNote: 'Weë wybiera głos, który najlepiej pasuje.',
  voiceInherit: 'Użyj głosu {{origen}}',
  voiceInheritNow: 'Teraz brzmi: {{voz}}',
  originCharacter: 'postaci',
  originScene: 'sceny',
  originAuto: 'Weë',
  selected: 'Wybrany',

  filterLanguage: 'Język',
  filterTone: 'Ton',
  filterAll: 'Wszystkie',
  langEs: 'Hiszpański',
  langEn: 'Angielski',
  langPt: 'Portugalski',
  langFr: 'Francuski',
  toneWarm: 'Ciepły',
  toneDeep: 'Niski',
  toneClear: 'Czysty',
  toneSoft: 'Łagodny',
  toneNarrator: 'Narrator',
  voiceCount_one: '{{contador}} głos',
  voiceCount_few: '{{contador}} głosy',
  voiceCount_many: '{{contador}} głosów',
  voiceCount_other: '{{contador}} głosu',
  noMatch: 'Nie ma żadnego głosu w tym języku i tonie.',
  clearFilters: 'Wyczyść filtry',

  exampleTag: 'Przykład',
  exampleNote: 'To przykładowe głosy: prawdziwy katalog jeszcze nie trafił do aplikacji.',
  sampleListen: 'Posłuchaj próbki: {{voz}}',
  sampleClosed: 'Zamknięte: odsłuchanie próbki zużywa Credits, a jego cena nie jest jeszcze potwierdzona.',

  uploadTitle: 'Prześlij plik z tonem głosu',
  uploadClosed: 'Zamknięte, dopóki nie zostanie dozwolone przesyłanie dźwięku i używanie własnego głosu za zgodą. Weë na razie nie klonuje głosów.',
  musicClosed: 'Zamknięte: Weë Music nie jest jeszcze podłączone.',
  effectsClosed: 'Zamknięte: efekty dźwiękowe nie mają jeszcze dostawcy ani zmierzonej ceny.',

  priceTitle: 'Cena',
  priceUnknown: 'Cena do potwierdzenia',
  priceNote: 'Koszt w Credits pojawi się tutaj, gdy zostanie zmierzony.',
  done: 'Gotowe',
};
