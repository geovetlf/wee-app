/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Tratamiento de «вы», como el resto del ruso de Weë. Sin plurales: ninguna clave cuenta nada.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Пожаловаться',
  subtitle: 'Расскажите, что не так с этим контентом.',
  chooseReason: 'Выберите причину',
  send: 'Отправить жалобу',
  sending: 'Отправляем жалобу…',
  reasonSpam: 'Спам',
  reasonHarassment: 'Травля или запугивание',
  reasonHate: 'Ненависть или дискриминация',
  reasonSexual: 'Сексуальный контент',
  reasonViolence: 'Насилие',
  reasonScam: 'Мошенничество или обман',
  reasonImpersonation: 'Выдача себя за другого',
  reasonIllegal: 'Незаконный контент',
  reasonSelfHarm: 'Самоповреждение или суицид',
  reasonOther: 'Другая причина',
  successTitle: 'Жалоба получена',
  successBody: 'Спасибо, что помогаете делать Weë безопаснее.',
  duplicateTitle: 'Вы уже жаловались на это',
  duplicateBody: 'Мы уже получили вашу жалобу на этот контент.',
  errorTitle: 'Не удалось отправить жалобу.',
  errorBody: 'Попробуйте ещё раз.',
  errorOffline: 'Нет соединения. Попробуйте ещё раз.',
  errorRateLimited: 'Вы отправили много жалоб подряд. Попробуйте позже.',
  errorUnavailable: 'Этот контент больше недоступен.',
  block: 'Заблокировать',
  unblock: 'Разблокировать',
  blockTitle: 'Заблокировать пользователя {{nombre}}?',
  blockBody: 'Вы больше не будете видеть публикации, комментарии, Weëls и сообщения этого человека в своём аккаунте — ни в одном из своих профилей. Он не получит уведомления, а разблокировать его можно в любой момент.',
  blockedNotice: 'Вы заблокировали этого человека: вы не увидите его публикации и сообщения.',
  blockFailed: 'Не удалось завершить блокировку. Попробуйте ещё раз.',
  reasonMinor: 'Касается несовершеннолетнего или подвергает его опасности',
  reasonRestrictedGoods: 'Продажа наркотиков, оружия или других запрещённых товаров',
  reasonFalseInfo: 'Ложная или вводящая в заблуждение информация',
  reasonIntellectualProperty: 'Использует чужое произведение или товарный знак без разрешения',
  hintMinor: 'Если несовершеннолетний в опасности прямо сейчас, сообщите также в органы власти вашей страны.',
  hintSelfHarm: 'Если кто-то в опасности прямо сейчас, позвоните также в экстренные службы вашей страны.',
  hintIntellectualProperty: 'Для музыки, видео, изображений или товарных знаков, использованных без разрешения. Правообладатель может попросить удалить материал.',
  hide: 'Не хочу это видеть',
  hideHint: 'Скрыто только для вас. Никто не получит уведомления.',
  hiddenNotice: 'Вы больше не увидите эту публикацию.',
  undoHide: 'Отменить',
  hideFailed: 'Не удалось скрыть. Попробуйте ещё раз.',
  hideSection: 'Скрыть раздел {{seccion}}',
  sectionHidden: 'Вы больше не увидите заголовки из раздела {{seccion}}. Это можно изменить в разделе «{{ajustes}}».',
};
