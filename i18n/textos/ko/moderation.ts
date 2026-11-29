/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * 해요체, como el resto del coreano de Weë. Ninguna partícula va pegada a un hueco:
 * aquí no hay huecos. «Weë를» usa la serie de vocal, que es la de la marca.
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: '신고',
  subtitle: '이 콘텐츠에 어떤 문제가 있는지 알려 주세요.',
  chooseReason: '사유를 선택해 주세요',
  send: '신고 보내기',
  sending: '신고를 보내는 중…',
  reasonSpam: '스팸',
  reasonHarassment: '괴롭힘 또는 따돌림',
  reasonHate: '혐오 또는 차별',
  reasonSexual: '성적인 콘텐츠',
  reasonViolence: '폭력',
  reasonScam: '사기 또는 기만',
  reasonImpersonation: '사칭',
  reasonIllegal: '불법 콘텐츠',
  reasonSelfHarm: '자해 또는 자살',
  reasonOther: '기타 사유',
  successTitle: '신고가 접수되었어요',
  successBody: 'Weë를 안전하게 지키는 데 도와주셔서 감사합니다.',
  duplicateTitle: '이미 신고하셨어요',
  duplicateBody: '이 콘텐츠에 대한 신고는 이미 접수되었어요.',
  errorTitle: '신고를 보내지 못했어요.',
  errorBody: '다시 시도해 주세요.',
  errorOffline: '연결되어 있지 않아요. 다시 시도해 주세요.',
  errorRateLimited: '짧은 시간에 신고를 많이 보내셨어요. 나중에 다시 시도해 주세요.',
  errorUnavailable: '이 콘텐츠는 더 이상 볼 수 없어요.',
  block: '차단',
  unblock: '차단 해제',
  blockTitle: '{{nombre}} 님을 차단할까요?',
  blockBody: '어느 프로필에서든 내 계정에서 이 사람의 게시물, 댓글, Weëls, 메시지가 더 이상 보이지 않아요. 상대방에게는 알림이 가지 않으며, 언제든 차단을 해제할 수 있어요.',
  blockedNotice: '이 사람을 차단했어요. 이 사람의 게시물과 메시지는 보이지 않아요.',
  blockFailed: '차단을 완료하지 못했어요. 다시 시도해 주세요.',
  reasonMinor: '미성년자가 관련되어 있거나 위험에 처해 있음',
  reasonRestrictedGoods: '마약, 무기 또는 기타 금지 품목 판매',
  reasonFalseInfo: '허위 또는 오해의 소지가 있는 정보',
  reasonIntellectualProperty: '다른 사람의 작품이나 브랜드를 허락 없이 사용함',
  hintMinor: '미성년자가 지금 위험에 처해 있다면 거주 국가의 관계 기관에도 알려 주세요.',
  hintSelfHarm: '누군가 지금 위험에 처해 있다면 거주 국가의 긴급 서비스에도 연락해 주세요.',
  hintIntellectualProperty: '허락 없이 사용된 음악, 동영상, 이미지 또는 브랜드에 해당합니다. 권리자는 삭제를 요청할 수 있습니다.',
  hide: '이 게시물 보지 않기',
  hideHint: '나에게만 숨겨집니다. 누구에게도 알리지 않습니다.',
  hiddenNotice: '이 게시물은 더 이상 표시되지 않습니다.',
  undoHide: '실행 취소',
  hideFailed: '숨기지 못했습니다. 다시 시도해 주세요.',
  hideSection: '{{seccion}} 섹션 숨기기',
  sectionHidden: '이제 {{seccion}}의 헤드라인이 표시되지 않습니다. {{ajustes}}에서 바꿀 수 있습니다.',
};
