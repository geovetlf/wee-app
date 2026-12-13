/*
 * MALAYO — Moderación: denunciar algo —una publicación, un comentario, un perfil— desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Los motivos están en lenguaje normal, no son términos legales. La confirmación dice solo que el
 * reporte se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Laporkan',
  subtitle: 'Beritahu kami apa yang berlaku dengan kandungan ini.',
  chooseReason: 'Pilih sebab',
  send: 'Hantar laporan',
  sending: 'Menghantar laporan…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Gangguan atau ugutan',
  reasonHate: 'Kebencian atau diskriminasi',
  reasonSexual: 'Kandungan seksual',
  reasonViolence: 'Keganasan',
  reasonScam: 'Penipuan',
  reasonImpersonation: 'Penyamaran identiti',
  reasonIllegal: 'Kandungan yang menyalahi undang-undang',
  reasonSelfHarm: 'Mencederakan diri atau bunuh diri',
  reasonOther: 'Sebab lain',
  successTitle: 'Laporan diterima',
  successBody: 'Terima kasih kerana membantu kami memastikan Weë selamat.',
  duplicateTitle: 'Anda telah melaporkannya',
  duplicateBody: 'Kami telah menerima laporan anda tentang kandungan ini.',
  errorTitle: 'Kami tidak dapat menghantar laporan anda.',
  errorBody: 'Sila cuba lagi.',
  errorOffline: 'Tiada sambungan. Sila cuba lagi.',
  errorRateLimited: 'Anda telah menghantar terlalu banyak laporan berturut-turut. Cuba lagi nanti.',
  errorUnavailable: 'Kandungan ini tidak lagi tersedia.',
  block: 'Sekat',
  unblock: 'Nyahsekat',
  blockTitle: 'Sekat {{nombre}}?',
  blockBody: 'Anda tidak akan melihat lagi siaran, komen, Weëls dan mesej orang ini dalam akaun anda, daripada mana-mana profil anda. Orang itu tidak dimaklumkan dan anda boleh menyahsekat bila-bila masa.',
  blockedNotice: 'Anda telah menyekat orang ini: anda tidak akan melihat siaran atau mesejnya.',
  blockFailed: 'Kami tidak dapat melengkapkan sekatan. Cuba lagi.',
  reasonMinor: 'Melibatkan atau membahayakan kanak-kanak bawah umur',
  reasonRestrictedGoods: 'Penjualan dadah, senjata atau barangan terlarang lain',
  reasonFalseInfo: 'Maklumat palsu atau mengelirukan',
  reasonIntellectualProperty: 'Menggunakan karya atau jenama orang lain tanpa kebenaran',
  hintMinor: 'Jika kanak-kanak bawah umur dalam bahaya sekarang, maklumkan juga kepada pihak berkuasa di negara anda.',
  hintSelfHarm: 'Jika seseorang dalam bahaya sekarang, hubungi juga perkhidmatan kecemasan di negara anda.',
  hintIntellectualProperty: 'Untuk muzik, video, imej atau jenama yang digunakan tanpa kebenaran. Pemegang hak boleh meminta supaya ia dialih keluar.',
  hide: 'Saya tidak mahu lihat ini',
  hideHint: 'Disembunyikan untuk anda sahaja. Tiada sesiapa dimaklumkan.',
  hiddenNotice: 'Anda tidak akan melihat siaran ini lagi.',
  undoHide: 'Buat asal',
  hideFailed: 'Kami tidak dapat menyembunyikannya. Sila cuba lagi.',
  hideSection: 'Sembunyikan bahagian {{seccion}}',
  sectionHidden: 'Anda tidak akan melihat tajuk berita daripada {{seccion}} lagi. Anda boleh mengubahnya dalam {{ajustes}}.',
};
