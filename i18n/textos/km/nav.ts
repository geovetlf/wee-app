/*
 * JEMER — los cinco destinos de la barra inferior.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * `home` = «ទំព័រដើម», el mismo que `menu.home`.
 */
export const nav: typeof import('../es/nav').nav = {
  home: 'ទំព័រដើម',
  search: 'ស្វែងរក',
  create: 'បង្កើត',
  talk: 'WeeTalk',
  notifications: 'ការជូនដំណឹង',
  notificationsUnread: 'ការ​ជូន​ដំណឹង អ្នក​មាន​ការ​ជូន​ដំណឹង​មិន​ទាន់​អាន',
  current: 'ផ្នែក​បច្ចុប្បន្ន',
  goTo: 'ទៅកាន់ {{nombre}}',
  weeNavigation: 'ការរុករក​របស់ Weë',
  goHome: 'ទៅ​ទំព័រដើម',
  myProfile: 'ទៅ​ប្រវត្តិរូប​របស់ខ្ញុំ',
  openWeeAi: 'បើក Weë AI',
  goToWeeAi: 'ទៅកាន់ Weë AI',
  weeAiQuestion: 'តើ​អ្នក​ចង់​បង្កើត​អ្វី​ថ្ងៃនេះ?',
  weeAiPitch: 'ប្រាប់ Weë នូវ​អ្វី​ដែល​អ្នក​ចង់បាន។ Weë នឹង​ទទួល​បន្ទុក AI។',
  brandSlogan: 'ស្រមៃ · បង្កើត · តភ្ជាប់',
  documentTitle: 'Weë - {{eslogan}}',
  /* Rediseño del 2026-11-15: los destinos nuevos de la barra. WeëAI es marca. Sin revisión nativa. */
  weeAi: 'WeëAI',
  messages: 'សារ',
  myWee: 'Weë របស់​ខ្ញុំ',
  holdForFaces: 'ចុចឱ្យជាប់ដើម្បីប្តូរមុខ',
};
