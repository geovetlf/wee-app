import { ConPlurales } from '../ru/plurales';
/* PROVISIONAL: traducido al serbio desde el español (2026-11-27, PR #50), SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Прилагоди глас и звукове',
  subCharacter: 'Све његове сцене користиће овај глас. Моћи ћеш га мењати сцену по сцену.',
  subScene: 'Ова сцена користи глас лика. Промени га само овде ако желиш.',
  subShot: 'Овај кадар користи глас своје сцене. Промени га само овде ако желиш.',
  forName: 'За: {{nombre}}',

  layerVoice: 'Глас',
  layerMusic: 'Музика',
  layerEffects: 'Звучни ефекти',

  voiceAuto: 'Подразумевани глас',
  voiceAutoNote: 'Weë бира глас који му најбоље пристаје.',
  voiceInherit: 'Користи глас: {{origen}}',
  voiceInheritNow: 'Сада се чује: {{voz}}',
  originCharacter: 'лик',
  originScene: 'сцена',
  originAuto: 'Weë',
  selected: 'Изабран',

  filterLanguage: 'Језик',
  filterTone: 'Тон',
  filterAll: 'Сви',
  langEs: 'Шпански',
  langEn: 'Енглески',
  langPt: 'Португалски',
  langFr: 'Француски',
  toneWarm: 'Топао',
  toneDeep: 'Дубок',
  toneClear: 'Јасан',
  toneSoft: 'Мек',
  toneNarrator: 'Наратор',
  voiceCount_one: '{{contador}} глас',
  voiceCount_few: '{{contador}} гласа',
  voiceCount_other: '{{contador}} гласова',
  noMatch: 'Нема ниједног гласа са тим језиком и тоном.',
  clearFilters: 'Уклони филтере',

  exampleTag: 'Пример',
  exampleNote: 'Ово су гласови за пример: прави каталог још није стигао у апликацију.',
  sampleListen: 'Послушај узорак: {{voz}}',
  sampleClosed: 'Затворено: слушање узорка троши Credits, а цена још није потврђена.',

  uploadTitle: 'Отпреми фајл са тоном гласа',
  uploadClosed: 'Затворено док се не одобри отпремање звука и коришћење сопственог гласа уз сагласност. Weë за сада не клонира гласове.',
  musicClosed: 'Затворено: Weë Music још није повезан.',
  effectsClosed: 'Затворено: звучни ефекти још немају провајдера ни измерену цену.',

  priceTitle: 'Цена',
  priceUnknown: 'Цена ће бити потврђена',
  priceNote: 'Трошак у Credits појавиће се овде када буде измерен.',
  done: 'Готово',
};
