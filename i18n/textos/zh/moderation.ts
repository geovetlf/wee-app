/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Chino SIMPLIFICADO, continental: «举报», «内容», «网络».
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: '举报',
  subtitle: '告诉我们这条内容有什么问题。',
  chooseReason: '请选择原因',
  send: '提交举报',
  sending: '正在提交举报…',
  reasonSpam: '垃圾信息',
  reasonHarassment: '骚扰或欺凌',
  reasonHate: '仇恨或歧视',
  reasonSexual: '色情内容',
  reasonViolence: '暴力',
  reasonScam: '诈骗或欺诈',
  reasonImpersonation: '冒充他人',
  reasonIllegal: '违法内容',
  reasonSelfHarm: '自残或自杀',
  reasonOther: '其他原因',
  successTitle: '已收到举报',
  successBody: '感谢你帮助我们维护 Weë 的安全。',
  duplicateTitle: '你已经举报过了',
  duplicateBody: '我们已经收到你对这条内容的举报。',
  errorTitle: '举报未能提交。',
  errorBody: '请再试一次。',
  errorOffline: '没有网络连接，请再试一次。',
  errorRateLimited: '你连续提交了很多举报，请稍后再试。',
  errorUnavailable: '这条内容已无法查看。',
  block: '屏蔽',
  unblock: '取消屏蔽',
  blockTitle: '要屏蔽 {{nombre}} 吗？',
  blockBody: '无论使用你的哪个主页，你的账号都不会再看到此人的帖子、评论、Weëls 和消息。对方不会收到通知，你可以随时取消屏蔽。',
  blockedNotice: '你已屏蔽此人：你不会看到此人发布的内容和消息。',
  blockFailed: '未能完成屏蔽，请重试。',
  reasonMinor: '涉及未成年人或使其处于危险中',
  reasonRestrictedGoods: '出售毒品、武器或其他违禁物品',
  reasonFalseInfo: '虚假或误导性信息',
  reasonIntellectualProperty: '未经许可使用他人的作品或品牌',
  hintMinor: '如果有未成年人正处于危险中，也请联系你所在国家的有关部门。',
  hintSelfHarm: '如果有人正处于危险中，也请拨打你所在国家的紧急服务电话。',
  hintIntellectualProperty: '适用于未经许可使用的音乐、视频、图片或品牌。权利人可以要求删除。',
  hide: '我不想看到这个',
  hideHint: '只对你隐藏，不会通知任何人。',
  hiddenNotice: '你将不会再看到这条帖子。',
  undoHide: '撤销',
  hideFailed: '无法隐藏，请再试一次。',
  hideSection: '隐藏“{{seccion}}”版块',
  sectionHidden: '你将不会再看到“{{seccion}}”的头条。可以在{{ajustes}}中更改。',
};
