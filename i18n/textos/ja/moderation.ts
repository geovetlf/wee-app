/*
 * JAPONÉS — Moderación: denunciar una publicación, un comentario o un perfil desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * «Denunciar» es 報告 (glosario), como en las redes japonesas. La confirmación
 * dice solo que el reporte se recibió —受け付けました—: nunca que se revisará
 * ni que se quitará nada. Los motivos van en lenguaje corriente, no legal.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: '報告',
  subtitle: 'このコンテンツにどのような問題があるか教えてください。',
  chooseReason: '理由を選んでください',
  send: '報告を送信',
  sending: '報告を送信中…',
  reasonSpam: 'スパム',
  reasonHarassment: '嫌がらせやいじめ',
  reasonHate: 'ヘイトや差別',
  reasonSexual: '性的なコンテンツ',
  reasonViolence: '暴力',
  reasonScam: '詐欺や不正行為',
  reasonImpersonation: 'なりすまし',
  reasonIllegal: '違法なコンテンツ',
  reasonSelfHarm: '自傷行為や自殺',
  reasonOther: 'その他の理由',
  successTitle: '報告を受け付けました',
  successBody: 'Weëの安全を守るためのご協力、ありがとうございます。',
  duplicateTitle: 'すでに報告済みです',
  duplicateBody: 'このコンテンツについての報告は、すでに受け付けています。',
  errorTitle: '報告を送信できませんでした。',
  errorBody: 'もう一度お試しください。',
  errorOffline: 'インターネットに接続されていません。もう一度お試しください。',
  errorRateLimited: '短時間での報告が多すぎます。しばらくしてから、もう一度お試しください。',
  errorUnavailable: 'このコンテンツは、もう利用できません。',
  block: 'ブロック',
  unblock: 'ブロックを解除',
  blockTitle: '{{nombre}}さんをブロックしますか？',
  blockBody: 'あなたのアカウントでは、どのプロフィールからも、この人の投稿・コメント・Weëls・メッセージが表示されなくなります。相手には通知されず、いつでもブロックを解除できます。',
  blockedNotice: 'この人をブロックしています。この人の投稿やメッセージは表示されません。',
  blockFailed: 'ブロックを完了できませんでした。もう一度お試しください。',
  reasonMinor: '未成年者が関わっている、または危険にさらされている',
  reasonRestrictedGoods: '薬物、武器、その他の禁止品の販売',
  reasonFalseInfo: '虚偽または誤解を招く情報',
  reasonIntellectualProperty: '他人の作品やブランドを無断で使用している',
  hintMinor: '未成年者がいま危険な状態にある場合は、お住まいの国の当局にも連絡してください。',
  hintSelfHarm: '誰かがいま危険な状態にある場合は、お住まいの国の緊急通報窓口にも連絡してください。',
  hintIntellectualProperty: '無断で使われた音楽、動画、画像、ブランドが対象です。権利者は削除を求めることができます。',
  hide: 'これを表示しない',
  hideHint: 'あなたにだけ非表示になります。誰にも通知されません。',
  hiddenNotice: 'この投稿は今後表示されません。',
  undoHide: '元に戻す',
  hideFailed: '非表示にできませんでした。もう一度お試しください。',
  hideSection: '{{seccion}}セクションを非表示にする',
  sectionHidden: '今後、{{seccion}}の見出しは表示されません。{{ajustes}}で変更できます。',
};
