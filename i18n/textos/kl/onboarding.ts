/*
 * GROENLANDÉS / KALAALLISUT (kl · kl-GL) — El alta guiada y la creación del Perfil Weë.
 * Traducción hecha por agentes de IA, SIN revisión humana nativa (2026-11-03).
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Kalaallisut, NO danés: ni palabras ni estructuras danesas. Glosario y moldes en
 * docs/I18N-GROENLANDES.md. «Bienvenido a Weë» se dice «Weë: tikilluarit» para no
 * declinar la marca. Lo que falta: «<cosa poseída> amigaataavoq» («Atit amigaataavoq»).
 * «Opcional» = «pisariaqanngilaq» (no hace falta). «Avatar» = «profilimut assi».
 * El nombre, la biografía y el país que elige la persona no pasan por aquí.
 */
export const onboarding: typeof import('../es/onboarding').onboarding = {
  welcome: 'Weë: tikilluarit',
  welcomeSubtitle: 'Kinaanerit oqaluttuarisigut. Tamatuma kingorna Profili Weë pilersissinnaavat: AI atorlugu pilersitsinissamut kinaassutsit.',
  yourName: 'Atit',
  yourNameHint: 'Ateq una profilinni tamanut takuneqarsinnaasumi takutinneqassaaq.',
  yourNamePlaceholder: 'Atit tamakkiisoq',
  birthDate: 'Inunngorfik',
  birthDateHint: 'Weë atorniarukku ukioqassaatit minnerpaamik: {{edad}}.',
  gender: 'Suiaassuseq',
  genderOptional: 'Suiaassuseq (toqqarneqarsinnaavoq)',
  genderMale: 'Angut',
  genderFemale: 'Arnaq',
  genderOther: 'Alla',
  country: 'Nuna',
  pickCountry: 'Nunat toqqaruk',
  searchCountry: 'Nunamik ujarlerit…',
  customiseProfile: 'Profilit ilusilersoruk',
  yourAvatar: 'Profilimut assit',
  yourAvatarHint: 'Attoruk: profilimut assi piareersimasoq toqqaruk imaluunniit nammineq assit ikkuguk',
  bioPlaceholder: 'Illit pillutit oqaluttuarisigut… (pisariaqanngilaq)',
  saving: 'Toqqorneqarpoq…',
  completed: 'Naammassivoq!',
  complete: 'Naammassiguk',
  continueStep: 'Ingerlaqqigit',
  nameMissingTitle: 'Atit amigaataavoq',
  nameMissing: 'Ingerlaqqinniaruit atit allaguk.',
  nameShortTitle: 'Ateq naatsuallaarpoq',
  nameShort: 'Atit minnerpaamik naqinnernik 2-nik imaqassaaq.',
  birthMissingTitle: 'Inunngorfiit amigaataavoq',
  birthMissing: 'Ulloq, qaammat ukiorlu toqqakkit.',
  underAgeTitle: 'Minnerpaamik ukiut: {{edad}}',
  birthInvalidTitle: 'Ulloq kukkusoq',
  birthInvalid: 'Ulloq taanna ullorsiummi peqanngilaq.',
  genderMissingTitle: 'Suiaassutsit amigaataavoq',
  genderMissing: 'Ingerlaqqinniaruit periarfissaq ataaseq toqqaruk.',
  countryMissingTitle: 'Nunat amigaataavoq',
  countryMissing: 'Ingerlaqqinniaruit nunat toqqaruk.',
  saveFailedTitle: 'Profilip toqqornera iluatsinngilaq',
  saveFailed: 'Misileqqiguk.',
  weeTitle: 'Profili Weë pilersiguk',
  weeIntro: 'Profili una kinaassutsinnit piviusumit immikkoorpoq. Profili Weë atorlugu saqqummiussatit iliuusitillu profilinnut pingaarnermut atassuserneqassanngillat.',
  weePhoto: 'Profilimut assi',
  weePhotoHint: 'Attoruk: assi imaluunniit profilimut assi piareersimasoq toqqaruk',
  weeName: 'Alter egop ateqa',
  weeNamePlaceholder: 'Assersuut: Lina Shade',
  weeBioPlaceholder: 'Ilinnut allatut kinaassutsit nassuiaruk…',
  weeCreatedTitle: 'Profili Weë pilersinneqarpoq',
  weeCreated: 'Profili Weë piareerpoq. Qulaani profilit akornanni allanngortitsisinnaavutit.',
  weeCreateFailed: 'Profili Weë pilersinneqarsinnaanngilaq',
  birthDay: 'Ulloq',
  birthMonth: 'Qaammat',
  birthYear: 'Ukioq',
  stepOf: 'Alloriarneq {{paso}} / {{total}}',
  customiseProfileHint: 'Profilimut assi toqqaruk nassuiaammillu ilanngussigit (pisariaqanngilaq)',
  bioLabel: 'Nassuiaat (pisariaqanngilaq)',
  weeNameCounter: '{{usados}}/{{maximo}} - Minnerpaamik naqinnerit {{minimo}}',
  weeBio: 'Imminut oqaluttuarineq (pisariaqanngilaq)',
};
