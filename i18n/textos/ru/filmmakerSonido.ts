import { ConPlurales } from './plurales';
/* PROVISIONAL: traducido al ruso desde el español (2026-11-27), SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Настроить голос и звуки',
  subCharacter: 'Во всех его сценах будет звучать этот голос. Его можно будет менять для каждой сцены.',
  subScene: 'В этой сцене звучит голос персонажа. Если хотите, измените его только здесь.',
  subShot: 'В этом кадре звучит голос его сцены. Если хотите, измените его только здесь.',
  forName: 'Для: {{nombre}}',

  layerVoice: 'Голос',
  layerMusic: 'Музыка',
  layerEffects: 'Звуковые эффекты',

  voiceAuto: 'Weë does it for me',
  voiceAutoNote: 'Weë выберет голос, который подходит лучше всего.',
  voiceInherit: 'Использовать голос {{origen}}',
  voiceInheritNow: 'Сейчас звучит: {{voz}}',
  originCharacter: 'персонажа',
  originScene: 'сцены',
  originAuto: 'Weë',
  selected: 'Выбран',

  filterLanguage: 'Язык',
  filterTone: 'Тон',
  filterAll: 'Все',
  langEs: 'Испанский',
  langEn: 'Английский',
  langPt: 'Португальский',
  langFr: 'Французский',
  toneWarm: 'Тёплый',
  toneDeep: 'Низкий',
  toneClear: 'Чистый',
  toneSoft: 'Мягкий',
  toneNarrator: 'Рассказчик',
  voiceCount_one: '{{contador}} голос',
  voiceCount_few: '{{contador}} голоса',
  voiceCount_many: '{{contador}} голосов',
  voiceCount_other: '{{contador}} голоса',
  noMatch: 'Нет голосов с таким языком и тоном.',
  clearFilters: 'Сбросить фильтры',

  exampleTag: 'Пример',
  exampleNote: 'Это примеры голосов: настоящий каталог в приложении ещё не появился.',
  sampleListen: 'Прослушать образец: {{voz}}',
  sampleClosed: 'Закрыто: прослушивание образца расходует Credits, а его цена ещё не подтверждена.',

  uploadTitle: 'Загрузить файл с тембром голоса',
  uploadClosed: 'Закрыто, пока не будет разрешено загружать аудио и использовать ваш собственный голос с согласия. Weë пока не клонирует голоса.',
  musicClosed: 'Закрыто: Weë Music ещё не подключена.',
  effectsClosed: 'Закрыто: у звуковых эффектов пока нет поставщика и измеренной цены.',

  priceTitle: 'Цена',
  priceUnknown: 'Цена уточняется',
  priceNote: 'Стоимость в Credits появится здесь, когда будет измерена.',
  done: 'Готово',
};
