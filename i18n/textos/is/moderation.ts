/*
 * ISLANDÉS (is · is-IS) — Moderación: denunciar una publicación, un comentario o un perfil.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Glosario § 4: «Tilkynna» (denunciar), «Tilkynning» (reporte), «Ruslefni», «Áreitni eða einelti»…
 * La confirmación dice solo que la tilkynning se RECIBIÓ. «Suplantación» = «Að villa á sér heimildir»
 * (pendiente, guía § 6). «Weë» queda invariable tras «halda … öruggu» con el sustantivo puente «forritinu».
 *
 * Traducción hecha por agentes de IA, SIN revisión humana nativa (2026-11-03).
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Tilkynna',
  subtitle: 'Segðu okkur hvað er að þessu efni.',
  chooseReason: 'Veldu ástæðu',
  send: 'Senda tilkynningu',
  sending: 'Sendir tilkynningu…',
  reasonSpam: 'Ruslefni',
  reasonHarassment: 'Áreitni eða einelti',
  reasonHate: 'Hatur eða mismunun',
  reasonSexual: 'Kynferðislegt efni',
  reasonViolence: 'Ofbeldi',
  reasonScam: 'Svindl eða svik',
  reasonImpersonation: 'Að villa á sér heimildir',
  reasonIllegal: 'Ólöglegt efni',
  reasonSelfHarm: 'Sjálfsskaði eða sjálfsvíg',
  reasonOther: 'Önnur ástæða',
  successTitle: 'Tilkynning móttekin',
  successBody: 'Takk fyrir að hjálpa okkur að halda forritinu Weë öruggu.',
  duplicateTitle: 'Þú hefur þegar tilkynnt þetta',
  duplicateBody: 'Við höfum þegar fengið tilkynningu þína um þetta efni.',
  errorTitle: 'Ekki tókst að senda tilkynninguna þína.',
  errorBody: 'Reyndu aftur.',
  errorOffline: 'Engin nettenging. Reyndu aftur.',
  errorRateLimited: 'Þú hefur sent margar tilkynningar í röð. Reyndu aftur síðar.',
  errorUnavailable: 'Þetta efni er ekki lengur tiltækt.',
  block: 'Loka á',
  unblock: 'Opna fyrir',
  blockTitle: 'Loka á {{nombre}}?',
  blockBody: 'Þú hættir að sjá færslur, athugasemdir, Weëls og skilaboð frá þessum aðila á reikningnum þínum, í hvaða prófíl sem er. Viðkomandi fær ekki tilkynningu og þú getur opnað fyrir hvenær sem þú vilt.',
  blockedNotice: 'Þú hefur lokað á þennan aðila: þú sérð hvorki færslur né skilaboð frá honum.',
  blockFailed: 'Ekki tókst að ljúka lokuninni. Reyndu aftur.',
  reasonMinor: 'Varðar barn eða stofnar barni í hættu',
  reasonRestrictedGoods: 'Sala á fíkniefnum, vopnum eða öðrum bönnuðum vörum',
  reasonFalseInfo: 'Rangar eða villandi upplýsingar',
  reasonIntellectualProperty: 'Notar verk eða vörumerki annars án leyfis',
  hintMinor: 'Ef barn er í hættu núna skaltu einnig láta yfirvöld í þínu landi vita.',
  hintSelfHarm: 'Ef einhver er í hættu núna skaltu einnig hringja í neyðarnúmerið í þínu landi.',
  hintIntellectualProperty: 'Fyrir tónlist, myndbönd, myndir eða vörumerki sem eru notuð án leyfis. Rétthafinn getur beðið um að það verði fjarlægt.',
  hide: 'Ég vil ekki sjá þetta',
  hideHint: 'Falið bara fyrir þér. Enginn fær tilkynningu.',
  hiddenNotice: 'Þú sérð ekki þessa færslu lengur.',
  undoHide: 'Afturkalla',
  hideFailed: 'Ekki tókst að fela þetta. Reyndu aftur.',
  hideSection: 'Fela hlutann {{seccion}}',
  sectionHidden: 'Þú sérð ekki lengur fyrirsagnir úr {{seccion}}. Þú getur breytt þessu í {{ajustes}}.',
};
