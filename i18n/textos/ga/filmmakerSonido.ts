import { ConPlurales } from './plurales';
/* PROVISIONAL: traducido al irlandés desde el español (2026-11-27), SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'Saincheap guth agus fuaimeanna',
  subCharacter: 'Úsáidfidh a radhairc go léir an guth seo. Beidh tú in ann é a athrú radharc ar radharc.',
  subScene: 'Úsáideann an radharc seo guth an charachtair. Athraigh anseo amháin é más mian leat.',
  subShot: 'Úsáideann an fráma seo guth a radhairc. Athraigh anseo amháin é más mian leat.',
  forName: 'Do {{nombre}}',

  layerVoice: 'Guth',
  layerMusic: 'Ceol',
  layerEffects: 'Maisíochtaí fuaime',

  voiceAuto: 'Weë does it for me',
  voiceAutoNote: 'Roghnaíonn Weë an guth is fearr a oireann.',
  voiceInherit: 'Úsáid guth {{origen}}',
  voiceInheritNow: 'Ag seinm anois: {{voz}}',
  originCharacter: 'an charachtair',
  originScene: 'an radhairc',
  originAuto: 'Weë',
  selected: 'Roghnaithe',

  filterLanguage: 'Teanga',
  filterTone: 'Ton',
  filterAll: 'Gach ceann',
  langEs: 'Spáinnis',
  langEn: 'Béarla',
  langPt: 'Portaingéilis',
  langFr: 'Fraincis',
  toneWarm: 'Te',
  toneDeep: 'Domhain',
  toneClear: 'Soiléir',
  toneSoft: 'Bog',
  toneNarrator: 'Scéalaí',
  voiceCount_one: '{{contador}} guth',
  voiceCount_two: '{{contador}} ghuth',
  voiceCount_few: '{{contador}} ghuth',
  voiceCount_many: '{{contador}} nguth',
  voiceCount_other: '{{contador}} guth',
  noMatch: 'Níl aon ghuth leis an teanga agus an ton sin.',
  clearFilters: 'Bain na scagairí',

  exampleTag: 'Sampla',
  exampleNote: 'Is guthanna samplacha iad seo: níl an fíorchatalóg san aip fós.',
  sampleListen: 'Éist le sampla de {{voz}}',
  sampleClosed: 'Dúnta: caitheann éisteacht le sampla Credits agus níl a phraghas deimhnithe fós.',

  uploadTitle: 'Uaslódáil comhad le ton gutha',
  uploadClosed: 'Dúnta go dtí go n-údaraítear fuaim a uaslódáil agus do ghuth féin a úsáid le toiliú. Ní chlónálann Weë guthanna faoi láthair.',
  musicClosed: 'Dúnta: níl Weë Music ceangailte fós.',
  effectsClosed: 'Dúnta: níl soláthraí ná praghas tomhaiste ag na maisíochtaí fuaime fós.',

  priceTitle: 'Praghas',
  priceUnknown: 'Praghas le deimhniú',
  priceNote: 'Taispeánfar an costas in Credits anseo nuair a bheidh sé tomhaiste.',
  done: 'Déanta',
};
