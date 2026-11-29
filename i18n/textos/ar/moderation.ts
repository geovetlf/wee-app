/*
 * ÁRABE — Moderación: denunciar una publicación, un comentario o un perfil
 * desde cualquier sitio de Weë. Tipado contra el español.
 *
 * Los motivos son categorías en lenguaje normal, no términos legales, y la
 * confirmación dice solo que el reporte se RECIBIÓ («تم استلام البلاغ»).
 * «Spam» se dice «رسائل غير مرغوب فيها», que es el término asentado en las
 * interfaces en árabe; «سبام» se entiende pero no se escribe.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'إبلاغ',
  subtitle: 'أخبرنا بما يحدث مع هذا المحتوى.',
  chooseReason: 'اختر سببًا',
  send: 'إرسال البلاغ',
  sending: 'جارٍ إرسال البلاغ…',
  reasonSpam: 'محتوى غير مرغوب فيه',
  reasonHarassment: 'مضايقة أو تنمّر',
  reasonHate: 'كراهية أو تمييز',
  reasonSexual: 'محتوى جنسي',
  reasonViolence: 'عنف',
  reasonScam: 'احتيال أو نصب',
  reasonImpersonation: 'انتحال شخصية',
  reasonIllegal: 'محتوى غير قانوني',
  reasonSelfHarm: 'إيذاء النفس أو الانتحار',
  reasonOther: 'سبب آخر',
  successTitle: 'تم استلام البلاغ',
  successBody: 'شكرًا لمساعدتنا في الحفاظ على أمان Weë.',
  duplicateTitle: 'سبق أن أبلغت عنه',
  duplicateBody: 'سبق أن استلمنا بلاغك عن هذا المحتوى.',
  errorTitle: 'تعذّر إرسال بلاغك.',
  errorBody: 'يُرجى المحاولة مرة أخرى.',
  errorOffline: 'لا يوجد اتصال. يُرجى المحاولة مرة أخرى.',
  errorRateLimited: 'لقد أرسلت بلاغات كثيرة متتالية. يُرجى المحاولة لاحقًا.',
  errorUnavailable: 'لم يعد هذا المحتوى متاحًا.',
  block: 'حظر',
  unblock: 'إلغاء الحظر',
  blockTitle: 'هل تريد حظر {{nombre}}؟',
  blockBody: 'لن ترى بعد الآن منشوراته وتعليقاته و Weëls ورسائله في حسابك، من أيٍّ من ملفيك. لن يصله أي إشعار، ويمكنك إلغاء الحظر متى شئت.',
  blockedNotice: 'لقد حظرت هذا الشخص: لن ترى ما ينشره ولا رسائله.',
  blockFailed: 'تعذّر إتمام الحظر. حاول مرة أخرى.',
  reasonMinor: 'يتعلق بقاصر أو يعرّضه للخطر',
  reasonRestrictedGoods: 'بيع مخدرات أو أسلحة أو أشياء محظورة أخرى',
  reasonFalseInfo: 'معلومات خاطئة أو مضللة',
  reasonIntellectualProperty: 'يستخدم عمل شخص آخر أو علامته التجارية دون إذن',
  hintMinor: 'إذا كان قاصر في خطر الآن، فأبلغ أيضًا السلطات في بلدك.',
  hintSelfHarm: 'إذا كان شخص في خطر الآن، فاتصل أيضًا بخدمات الطوارئ في بلدك.',
  hintIntellectualProperty: 'للموسيقى أو الفيديوهات أو الصور أو العلامات التجارية المستخدمة دون إذن. يمكن لصاحب الحقوق أن يطلب إزالتها.',
  hide: 'لا أريد رؤية هذا',
  hideHint: 'مخفي عنك فقط. لا يُبلَّغ أحد.',
  hiddenNotice: 'لن ترى هذا المنشور بعد الآن.',
  undoHide: 'تراجع',
  hideFailed: 'تعذّر إخفاؤه. يُرجى المحاولة مرة أخرى.',
  hideSection: 'إخفاء قسم {{seccion}}',
  sectionHidden: 'لن ترى عناوين من قسم {{seccion}} بعد الآن. يمكنك تغيير ذلك من {{ajustes}}.',
};
