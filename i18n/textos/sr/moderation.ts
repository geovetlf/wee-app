/*
 * SERBIO (ћирилица) — moderación: denunciar algo —una publicación, un comentario, un
 * perfil— desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Los motivos son categorías en lenguaje normal, no términos legales. La
 * confirmación dice solo que el reporte se RECIBIÓ. Las frases que en español
 * llevan participio («habías denunciado», «has enviado») se dicen en pasiva para
 * no fijar el género de la persona.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Пријави',
  subtitle: 'Реци нам шта није у реду с овим садржајем.',
  chooseReason: 'Изабери разлог',
  send: 'Пошаљи пријаву',
  sending: 'Слање пријаве…',
  reasonSpam: 'Спам',
  reasonHarassment: 'Узнемиравање или малтретирање',
  reasonHate: 'Мржња или дискриминација',
  reasonSexual: 'Сексуални садржај',
  reasonViolence: 'Насиље',
  reasonScam: 'Превара или обмана',
  reasonImpersonation: 'Лажно представљање',
  reasonIllegal: 'Незаконит садржај',
  reasonSelfHarm: 'Самоповређивање или самоубиство',
  reasonOther: 'Други разлог',
  successTitle: 'Пријава је примљена',
  successBody: 'Хвала што нам помажеш да апликација Weë остане безбедна.',
  duplicateTitle: 'Ово је већ пријављено',
  duplicateBody: 'Већ смо примили твоју пријаву за овај садржај.',
  errorTitle: 'Нисмо могли да пошаљемо твоју пријаву.',
  errorBody: 'Покушај поново.',
  errorOffline: 'Нема везе са интернетом. Покушај поново.',
  errorRateLimited: 'Послато је много пријава заредом. Покушај касније.',
  errorUnavailable: 'Овај садржај више није доступан.',
  block: 'Блокирај',
  unblock: 'Одблокирај',
  blockTitle: 'Блокирати корисника {{nombre}}?',
  blockBody: 'Више нећеш видети његове објаве, коментаре, Weëls и поруке на свом налогу, ни са једног од својих профила. Не добија обавештење, а блокаду можеш да уклониш кад год пожелиш.',
  blockedNotice: 'Ова особа је блокирана: нећеш видети шта објављује ни њене поруке.',
  blockFailed: 'Нисмо успели да довршимо блокирање. Покушај поново.',
  reasonMinor: 'Тиче се малолетника или га угрожава',
  reasonRestrictedGoods: 'Продаја дроге, оружја или других забрањених ствари',
  reasonFalseInfo: 'Лажне или обмањујуће информације',
  reasonIntellectualProperty: 'Користи туђе дело или жиг без дозволе',
  hintMinor: 'Ако је малолетник у опасности управо сада, обавести и надлежне органе у својој земљи.',
  hintSelfHarm: 'Ако је неко у опасности управо сада, позови и хитне службе у својој земљи.',
  hintIntellectualProperty: 'За музику, видео-снимке, слике или жигове коришћене без дозволе. Носилац права може да затражи уклањање.',
  hide: 'Не желим да видим ово',
  hideHint: 'Скривено само за тебе. Нико не добија обавештење.',
  hiddenNotice: 'Више нећеш видети ову објаву.',
  undoHide: 'Опозови',
  hideFailed: 'Нисмо успели да сакријемо. Покушај поново.',
  hideSection: 'Сакриј одељак {{seccion}}',
  sectionHidden: 'Више нећеш видети наслове из одељка {{seccion}}. То можеш да промениш у {{ajustes}}.',
};
