/*
 * Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Portugués de PORTUGAL: trato de «tu», «burla» y «ligação», no «golpe» ni «conexão».
 *
 * La confirmación dice solo lo que es verdad: que el reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Denunciar',
  subtitle: 'Conta-nos o que se passa com este conteúdo.',
  chooseReason: 'Seleciona um motivo',
  send: 'Enviar denúncia',
  sending: 'A enviar denúncia…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Assédio ou intimidação',
  reasonHate: 'Ódio ou discriminação',
  reasonSexual: 'Conteúdo sexual',
  reasonViolence: 'Violência',
  reasonScam: 'Burla ou fraude',
  reasonImpersonation: 'Usurpação de identidade',
  reasonIllegal: 'Conteúdo ilegal',
  reasonSelfHarm: 'Automutilação ou suicídio',
  reasonOther: 'Outro motivo',
  successTitle: 'Denúncia recebida',
  successBody: 'Obrigado por ajudares a manter o Weë seguro.',
  duplicateTitle: 'Já tinhas denunciado isto',
  duplicateBody: 'Já recebemos a tua denúncia sobre este conteúdo.',
  errorTitle: 'Não conseguimos enviar a tua denúncia.',
  errorBody: 'Tenta novamente.',
  errorOffline: 'Sem ligação. Tenta novamente.',
  errorRateLimited: 'Enviaste muitas denúncias seguidas. Tenta mais tarde.',
  errorUnavailable: 'Este conteúdo já não está disponível.',
  block: 'Bloquear',
  unblock: 'Desbloquear',
  blockTitle: 'Bloquear {{nombre}}?',
  blockBody: 'Vais deixar de ver as publicações, os comentários, os Weëls e as mensagens desta pessoa na tua conta, com qualquer um dos teus perfis. Ela não é avisada e podes desbloquear quando quiseres.',
  blockedNotice: 'Bloqueaste esta pessoa: não vais ver o que ela publicar nem as mensagens dela.',
  blockFailed: 'Não conseguimos concluir o bloqueio. Tenta novamente.',
  reasonMinor: 'Envolve ou põe em risco um menor',
  reasonRestrictedGoods: 'Venda de drogas, armas ou outros artigos proibidos',
  reasonFalseInfo: 'Informação falsa ou enganadora',
  reasonIntellectualProperty: 'Usa a obra ou a marca de outra pessoa sem autorização',
  hintMinor: 'Se um menor estiver em perigo agora, avisa também as autoridades do teu país.',
  hintSelfHarm: 'Se alguém estiver em perigo agora, liga também para os serviços de emergência do teu país.',
  hintIntellectualProperty: 'Serve para música, vídeos, imagens ou marcas usadas sem autorização. Quem tem os direitos pode pedir a remoção.',
  hide: 'Não quero ver isto',
  hideHint: 'Fica oculto só para ti. Ninguém é avisado.',
  hiddenNotice: 'Já não vais ver esta publicação.',
  undoHide: 'Anular',
  hideFailed: 'Não conseguimos ocultar. Tenta novamente.',
  hideSection: 'Ocultar a secção {{seccion}}',
  sectionHidden: 'Já não vais ver títulos de {{seccion}}. Podes mudar isto em {{ajustes}}.',
};
