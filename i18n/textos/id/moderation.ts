/*
 * INDONESIO — Moderación: denunciar algo —una publicación, un comentario, un perfil— desde cualquier
 * sitio de Weë. Es transversal, y por eso tiene módulo propio.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Los motivos son categorías en lenguaje normal, no términos legales. La confirmación dice solo que el
 * reporte se RECIBIÓ («Laporan diterima»). «Laporkan» es el verbo del botón y «laporan» el sustantivo.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'Laporkan',
  subtitle: 'Ceritakan apa yang terjadi dengan konten ini.',
  chooseReason: 'Pilih alasan',
  send: 'Kirim laporan',
  sending: 'Mengirim laporan…',
  reasonSpam: 'Spam',
  reasonHarassment: 'Pelecehan atau intimidasi',
  reasonHate: 'Kebencian atau diskriminasi',
  reasonSexual: 'Konten seksual',
  reasonViolence: 'Kekerasan',
  reasonScam: 'Penipuan atau kecurangan',
  reasonImpersonation: 'Peniruan identitas',
  reasonIllegal: 'Konten ilegal',
  reasonSelfHarm: 'Melukai diri sendiri atau bunuh diri',
  reasonOther: 'Alasan lain',
  successTitle: 'Laporan diterima',
  successBody: 'Terima kasih telah membantu kami menjaga Weë tetap aman.',
  duplicateTitle: 'Anda sudah pernah melaporkannya',
  duplicateBody: 'Kami sudah menerima laporan Anda tentang konten ini.',
  errorTitle: 'Kami tidak dapat mengirim laporan Anda.',
  errorBody: 'Coba lagi.',
  errorOffline: 'Tidak ada koneksi. Coba lagi.',
  errorRateLimited: 'Anda mengirim terlalu banyak laporan berturut-turut. Coba lagi nanti.',
  errorUnavailable: 'Konten ini sudah tidak tersedia.',
  block: 'Blokir',
  unblock: 'Buka blokir',
  blockTitle: 'Blokir {{nombre}}?',
  blockBody: 'Anda tidak akan lagi melihat postingan, komentar, Weëls, dan pesan dari orang ini di akun Anda, dari profil mana pun. Orang tersebut tidak diberi tahu, dan Anda bisa membuka blokir kapan saja.',
  blockedNotice: 'Anda telah memblokir orang ini: Anda tidak akan melihat postingan maupun pesannya.',
  blockFailed: 'Kami tidak dapat menyelesaikan pemblokiran. Coba lagi.',
  reasonMinor: 'Melibatkan atau membahayakan anak di bawah umur',
  reasonRestrictedGoods: 'Penjualan narkoba, senjata, atau barang terlarang lainnya',
  reasonFalseInfo: 'Informasi palsu atau menyesatkan',
  reasonIntellectualProperty: 'Memakai karya atau merek orang lain tanpa izin',
  hintMinor: 'Jika anak di bawah umur sedang dalam bahaya, beri tahu juga pihak berwenang di negara Anda.',
  hintSelfHarm: 'Jika seseorang sedang dalam bahaya, hubungi juga layanan darurat di negara Anda.',
  hintIntellectualProperty: 'Untuk musik, video, gambar, atau merek yang dipakai tanpa izin. Pemegang hak dapat meminta agar konten dihapus.',
  hide: 'Saya tidak mau melihat ini',
  hideHint: 'Disembunyikan hanya untuk Anda. Tidak ada yang diberi tahu.',
  hiddenNotice: 'Anda tidak akan melihat postingan ini lagi.',
  undoHide: 'Urungkan',
  hideFailed: 'Kami tidak dapat menyembunyikannya. Coba lagi.',
  hideSection: 'Sembunyikan bagian {{seccion}}',
  sectionHidden: 'Anda tidak akan melihat judul berita dari {{seccion}} lagi. Anda dapat mengubahnya di {{ajustes}}.',
};
