/*
 * VIETNAMITA — Denunciar: la hoja única para todo lo denunciable.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Báo cáo',
  subtitle: 'Hãy cho chúng tôi biết nội dung này có vấn đề gì.',
  chooseReason: 'Chọn một lý do',
  send: 'Gửi báo cáo',
  sending: 'Đang gửi báo cáo…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Quấy rối hoặc bắt nạt',
  reasonHate: 'Thù ghét hoặc phân biệt đối xử',
  reasonSexual: 'Nội dung tình dục',
  reasonViolence: 'Bạo lực',
  reasonScam: 'Lừa đảo hoặc gian lận',
  reasonImpersonation: 'Mạo danh',
  reasonIllegal: 'Nội dung bất hợp pháp',
  reasonSelfHarm: 'Tự gây thương tích hoặc tự tử',
  reasonOther: 'Lý do khác',
  successTitle: 'Đã nhận báo cáo',
  successBody: 'Cảm ơn bạn đã giúp giữ cho Weë an toàn.',
  duplicateTitle: 'Bạn đã báo cáo nội dung này rồi',
  duplicateBody: 'Chúng tôi đã nhận được báo cáo của bạn về nội dung này.',
  errorTitle: 'Không thể gửi báo cáo của bạn.',
  errorBody: 'Vui lòng thử lại.',
  errorOffline: 'Không có kết nối. Vui lòng thử lại.',
  errorRateLimited: 'Bạn đã gửi quá nhiều báo cáo liên tiếp. Vui lòng thử lại sau.',
  errorUnavailable: 'Nội dung này không còn khả dụng.',
  block: 'Chặn',
  unblock: 'Bỏ chặn',
  blockTitle: 'Chặn {{nombre}}?',
  blockBody: 'Bạn sẽ không còn thấy bài đăng, bình luận, Weëls và tin nhắn của người này trong tài khoản của bạn, từ bất kỳ hồ sơ nào của bạn. Người đó không được thông báo và bạn có thể bỏ chặn bất cứ lúc nào.',
  blockedNotice: 'Bạn đã chặn người này: bạn sẽ không thấy những gì họ đăng hay tin nhắn của họ.',
  blockFailed: 'Không thể hoàn tất việc chặn. Hãy thử lại.',
};
