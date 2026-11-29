/*
 * JEMER — Moderación: denunciar algo —una publicación, un comentario, un perfil— desde
 * cualquier sitio de Weë. Es transversal, y por eso tiene módulo propio.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 * Los motivos están en lenguaje normal, no legal; la confirmación dice solo que el reporte
 * se RECIBIÓ.
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'រាយការណ៍',
  subtitle: 'ប្រាប់​យើង​ថា​មាន​អ្វី​កើតឡើង​ជាមួយ​មាតិកា​នេះ។',
  chooseReason: 'ជ្រើសរើស​ហេតុផល',
  send: 'ផ្ញើ​របាយការណ៍',
  sending: 'កំពុង​ផ្ញើ​របាយការណ៍…',
  reasonSpam: 'សារ​ឥតបានការ',
  reasonHarassment: 'ការបៀតបៀន ឬ​ការគំរាមកំហែង',
  reasonHate: 'ការស្អប់ខ្ពើម ឬ​ការរើសអើង',
  reasonSexual: 'មាតិកា​ផ្លូវភេទ',
  reasonViolence: 'អំពើហិង្សា',
  reasonScam: 'ការបោកប្រាស់ ឬ​ការឆបោក',
  reasonImpersonation: 'ការក្លែងបន្លំ​អត្តសញ្ញាណ',
  reasonIllegal: 'មាតិកា​ខុសច្បាប់',
  reasonSelfHarm: 'ការធ្វើបាប​ខ្លួនឯង ឬ​ការធ្វើអត្តឃាត',
  reasonOther: 'ហេតុផល​ផ្សេងទៀត',
  successTitle: 'បាន​ទទួល​របាយការណ៍',
  successBody: 'អរគុណ​ដែល​ជួយ​យើង​រក្សា Weë ឱ្យ​មាន​សុវត្ថិភាព។',
  duplicateTitle: 'អ្នក​បាន​រាយការណ៍​រួចហើយ',
  duplicateBody: 'យើង​បាន​ទទួល​របាយការណ៍​របស់អ្នក​អំពី​មាតិកា​នេះ​រួចហើយ។',
  errorTitle: 'យើង​មិនអាច​ផ្ញើ​របាយការណ៍​របស់អ្នក​បានទេ។',
  errorBody: 'សូម​ព្យាយាម​ម្តងទៀត។',
  errorOffline: 'គ្មាន​ការតភ្ជាប់។ សូម​ព្យាយាម​ម្តងទៀត។',
  errorRateLimited: 'អ្នក​បាន​ផ្ញើ​របាយការណ៍​ច្រើន​ពេក​ជាប់ៗគ្នា។ សូម​ព្យាយាម​ម្តងទៀត​នៅពេលក្រោយ។',
  errorUnavailable: 'មាតិកា​នេះ​លែង​មាន​ទៀត​ហើយ។',
  block: 'ទប់ស្កាត់',
  unblock: 'ឈប់​ទប់ស្កាត់',
  blockTitle: 'ទប់ស្កាត់ {{nombre}} ឬ?',
  blockBody: 'អ្នក​នឹង​លែង​ឃើញ​ការបង្ហោះ មតិ Weëls និង​សារ​របស់​គេ​ក្នុង​គណនី​របស់​អ្នក ពី​ប្រវត្តិរូប​ណា​មួយ​របស់​អ្នក។ គេ​មិន​ទទួល​បាន​ការ​ជូនដំណឹង​ទេ ហើយ​អ្នក​អាច​ឈប់​ទប់ស្កាត់​បាន​គ្រប់​ពេល។',
  blockedNotice: 'អ្នក​បាន​ទប់ស្កាត់​មនុស្ស​នេះ៖ អ្នក​នឹង​មិន​ឃើញ​អ្វី​ដែល​គេ​បង្ហោះ ឬ​សារ​របស់​គេ​ទេ។',
  blockFailed: 'យើង​មិន​អាច​បញ្ចប់​ការ​ទប់ស្កាត់​បាន​ទេ។ សូម​ព្យាយាម​ម្តង​ទៀត។',
  reasonMinor: 'ពាក់ព័ន្ធ ឬធ្វើឱ្យអនីតិជនមានគ្រោះថ្នាក់',
  reasonRestrictedGoods: 'ការលក់គ្រឿងញៀន អាវុធ ឬវត្ថុហាមឃាត់ផ្សេងទៀត',
  reasonFalseInfo: 'ព័ត៌មានមិនពិត ឬបំភាន់',
  reasonIntellectualProperty: 'ប្រើស្នាដៃ ឬម៉ាកសញ្ញារបស់អ្នកដទៃដោយគ្មានការអនុញ្ញាត',
  hintMinor: 'ប្រសិនបើអនីតិជនកំពុងមានគ្រោះថ្នាក់ឥឡូវនេះ សូមជូនដំណឹងដល់អាជ្ញាធរក្នុងប្រទេសរបស់អ្នកផងដែរ។',
  hintSelfHarm: 'ប្រសិនបើនរណាម្នាក់កំពុងមានគ្រោះថ្នាក់ឥឡូវនេះ សូមហៅសេវាសង្គ្រោះបន្ទាន់ក្នុងប្រទេសរបស់អ្នកផងដែរ។',
  hintIntellectualProperty: 'សម្រាប់តន្ត្រី វីដេអូ រូបភាព ឬម៉ាកសញ្ញាដែលប្រើដោយគ្មានការអនុញ្ញាត។ ម្ចាស់សិទ្ធិអាចស្នើសុំឱ្យដកចេញបាន។',
  hide: 'ខ្ញុំមិនចង់ឃើញរឿងនេះទេ',
  hideHint: 'លាក់សម្រាប់តែអ្នកប៉ុណ្ណោះ។ គ្មាននរណាម្នាក់ត្រូវបានជូនដំណឹងទេ។',
  hiddenNotice: 'អ្នកនឹងមិនឃើញការបង្ហោះនេះទៀតទេ។',
  undoHide: 'មិនធ្វើវិញ',
  hideFailed: 'យើងមិនអាចលាក់វាបានទេ។ សូមព្យាយាមម្តងទៀត។',
  hideSection: 'លាក់ផ្នែក {{seccion}}',
  sectionHidden: 'អ្នកនឹងមិនឃើញចំណងជើងពីផ្នែក {{seccion}} ទៀតទេ។ អ្នកអាចប្តូរវាបាននៅក្នុង {{ajustes}}។',
};
