/*
 * IRLANDÉS — Moderación: denunciar algo desde cualquier sitio de Weë.
 *
 * Los motivos son categorías en lenguaje normal, no términos legales. La confirmación dice solo
 * que el reporte se RECIBIÓ.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Tuairiscigh',
  subtitle: 'Inis dúinn cad atá cearr leis an ábhar seo.',
  chooseReason: 'Roghnaigh cúis',
  send: 'Seol an tuairisc',
  sending: 'Ag seoladh na tuairisce…',
  reasonSpam: 'Turscar',
  reasonHarassment: 'Ciapadh nó imeaglú',
  reasonHate: 'Fuath nó idirdhealú',
  reasonSexual: 'Ábhar gnéasach',
  reasonViolence: 'Foréigean',
  reasonScam: 'Caimiléireacht nó calaois',
  reasonImpersonation: 'Pearsanú duine eile',
  reasonIllegal: 'Ábhar neamhdhleathach',
  reasonSelfHarm: 'Féindochar nó féinmharú',
  reasonOther: 'Cúis eile',
  successTitle: 'Tuairisc faighte',
  successBody: 'Go raibh maith agat as cabhrú linn Weë a choinneáil sábháilte.',
  duplicateTitle: 'Thuairiscigh tú é seo cheana',
  duplicateBody: 'Fuaireamar do thuairisc faoin ábhar seo cheana.',
  errorTitle: 'Níorbh fhéidir linn do thuairisc a sheoladh.',
  errorBody: 'Bain triail eile as.',
  errorOffline: 'Níl aon nasc ann. Bain triail eile as.',
  errorRateLimited: 'Sheol tú an iomarca tuairiscí as a chéile. Bain triail eile as ar ball.',
  errorUnavailable: 'Níl an t-ábhar seo ar fáil a thuilleadh.',
  block: 'Cuir bac',
  unblock: 'Bain an bac',
  blockTitle: 'Bac a chur ar {{nombre}}?',
  blockBody: 'Ní fheicfidh tú poist, tráchtanna, Weëls ná teachtaireachtaí an duine sin a thuilleadh i do chuntas, ó aon cheann de do phróifílí. Ní chuirtear é in iúl don duine sin, agus is féidir leat an bac a bhaint uair ar bith.',
  blockedNotice: 'Tá bac curtha agat ar an duine seo: ní fheicfidh tú poist ná teachtaireachtaí an duine sin.',
  blockFailed: 'Níorbh fhéidir linn an bac a chur i bhfeidhm. Bain triail eile as.',
  reasonMinor: 'Baineann sé le mionaoiseach nó cuireann sé mionaoiseach i mbaol',
  reasonRestrictedGoods: 'Drugaí, airm nó earraí toirmiscthe eile á ndíol',
  reasonFalseInfo: 'Faisnéis bhréagach nó mhíthreorach',
  reasonIntellectualProperty: 'Úsáideann sé saothar nó branda duine eile gan chead',
  hintMinor: 'Má tá mionaoiseach i mbaol anois, cuir na húdaráis i do thír ar an eolas freisin.',
  hintSelfHarm: 'Má tá duine i mbaol anois, glaoigh ar na seirbhísí éigeandála i do thír freisin.',
  hintIntellectualProperty: 'Do cheol, físeáin, íomhánna nó brandaí a úsáidtear gan chead. Is féidir le sealbhóir na gceart iarraidh go mbainfí é.',
  hide: 'Níl mé ag iarraidh é seo a fheiceáil',
  hideHint: 'I bhfolach duitse amháin. Ní chuirtear aon duine ar an eolas.',
  hiddenNotice: 'Ní fheicfidh tú an postáil seo níos mó.',
  undoHide: 'Cealaigh',
  hideFailed: 'Níorbh fhéidir linn é a chur i bhfolach. Bain triail eile as.',
  hideSection: 'Folaigh an chuid {{seccion}}',
  sectionHidden: 'Ní fheicfidh tú ceannlínte ó {{seccion}} níos mó. Is féidir é seo a athrú in {{ajustes}}.',
};
