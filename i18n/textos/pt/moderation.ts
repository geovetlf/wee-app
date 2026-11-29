/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Portugués de BRASIL: «você», «denúncia», «golpe».
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Denunciar',
  subtitle: 'Conte para a gente o que está acontecendo com este conteúdo.',
  chooseReason: 'Selecione um motivo',
  send: 'Enviar denúncia',
  sending: 'Enviando denúncia…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Assédio ou intimidação',
  reasonHate: 'Ódio ou discriminação',
  reasonSexual: 'Conteúdo sexual',
  reasonViolence: 'Violência',
  reasonScam: 'Golpe ou fraude',
  reasonImpersonation: 'Falsidade de identidade',
  reasonIllegal: 'Conteúdo ilegal',
  reasonSelfHarm: 'Automutilação ou suicídio',
  reasonOther: 'Outro motivo',
  successTitle: 'Denúncia recebida',
  successBody: 'Obrigado por ajudar a manter o Weë seguro.',
  duplicateTitle: 'Você já tinha denunciado isto',
  duplicateBody: 'Já recebemos a sua denúncia sobre este conteúdo.',
  errorTitle: 'Não conseguimos enviar a sua denúncia.',
  errorBody: 'Tente novamente.',
  errorOffline: 'Sem conexão. Tente novamente.',
  errorRateLimited: 'Você enviou muitas denúncias seguidas. Tente mais tarde.',
  errorUnavailable: 'Este conteúdo não está mais disponível.',
  block: 'Bloquear',
  unblock: 'Desbloquear',
  blockTitle: 'Bloquear {{nombre}}?',
  blockBody: 'Você deixará de ver as publicações, os comentários, os Weëls e as mensagens dessa pessoa na sua conta, com qualquer um dos seus perfis. Ela não é avisada, e você pode desbloquear quando quiser.',
  blockedNotice: 'Você bloqueou esta pessoa: não verá o que ela publicar nem as mensagens dela.',
  blockFailed: 'Não conseguimos concluir o bloqueio. Tente novamente.',
  reasonMinor: 'Envolve ou coloca em risco um menor de idade',
  reasonRestrictedGoods: 'Venda de drogas, armas ou outros itens proibidos',
  reasonFalseInfo: 'Informação falsa ou enganosa',
  reasonIntellectualProperty: 'Usa a obra ou a marca de outra pessoa sem permissão',
  hintMinor: 'Se um menor estiver em perigo agora, avise também as autoridades do seu país.',
  hintSelfHarm: 'Se alguém estiver em perigo agora, ligue também para os serviços de emergência do seu país.',
  hintIntellectualProperty: 'Serve para música, vídeos, imagens ou marcas usadas sem permissão. Quem tem os direitos pode pedir a remoção.',
  hide: 'Não quero ver isto',
  hideHint: 'Fica oculto só para você. Ninguém é avisado.',
  hiddenNotice: 'Você não verá mais esta publicação.',
  undoHide: 'Desfazer',
  hideFailed: 'Não conseguimos ocultar. Tente novamente.',
  hideSection: 'Ocultar a seção {{seccion}}',
  sectionHidden: 'Você não verá mais manchetes de {{seccion}}. Dá para mudar isso em {{ajustes}}.',
};
