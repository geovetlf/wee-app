/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * TAIWÁN, NO UNA CONVERSIÓN: «檢舉», «訊息», «網路連線», «霸凌» y «送出», no lo que
 * saldría de pasar el continental carácter a carácter.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: '檢舉',
  subtitle: '告訴我們這則內容有什麼問題。',
  chooseReason: '請選擇原因',
  send: '送出檢舉',
  sending: '正在送出檢舉…',
  reasonSpam: '垃圾訊息',
  reasonHarassment: '騷擾或霸凌',
  reasonHate: '仇恨或歧視',
  reasonSexual: '色情內容',
  reasonViolence: '暴力',
  reasonScam: '詐騙或詐欺',
  reasonImpersonation: '冒充他人',
  reasonIllegal: '違法內容',
  reasonSelfHarm: '自殘或自殺',
  reasonOther: '其他原因',
  successTitle: '已收到檢舉',
  successBody: '謝謝你協助我們維護 Weë 的安全。',
  duplicateTitle: '你已經檢舉過了',
  duplicateBody: '我們已經收到你對這則內容的檢舉。',
  errorTitle: '檢舉未能送出。',
  errorBody: '請再試一次。',
  errorOffline: '沒有網路連線，請再試一次。',
  errorRateLimited: '你連續送出了很多檢舉，請稍後再試。',
  errorUnavailable: '這則內容已無法查看。',
  block: '封鎖',
  unblock: '解除封鎖',
  blockTitle: '要封鎖 {{nombre}} 嗎？',
  blockBody: '無論使用你的哪個個人檔案，你的帳號都不會再看到這個人的貼文、留言、Weëls 和訊息。對方不會收到通知，你可以隨時解除封鎖。',
  blockedNotice: '你已封鎖這個人：你不會看到這個人發布的內容和訊息。',
  blockFailed: '無法完成封鎖，請再試一次。',
  reasonMinor: '涉及未成年人或使其陷入危險',
  reasonRestrictedGoods: '販售毒品、武器或其他違禁物品',
  reasonFalseInfo: '不實或誤導性資訊',
  reasonIntellectualProperty: '未經許可使用他人的作品或品牌',
  hintMinor: '如果有未成年人正處於危險中，也請聯絡你所在國家的相關機關。',
  hintSelfHarm: '如果有人正處於危險中，也請撥打你所在國家的緊急求助電話。',
  hintIntellectualProperty: '適用於未經許可使用的音樂、影片、圖片或品牌。權利人可以要求移除。',
  hide: '我不想看到這個',
  hideHint: '只對你隱藏，不會通知任何人。',
  hiddenNotice: '你將不會再看到這則貼文。',
  undoHide: '復原',
  hideFailed: '無法隱藏，請再試一次。',
  hideSection: '隱藏「{{seccion}}」版面',
  sectionHidden: '你將不會再看到「{{seccion}}」的頭條。可以在{{ajustes}}中變更。',
};
