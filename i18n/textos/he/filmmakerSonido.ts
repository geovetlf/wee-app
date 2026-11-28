import { ConPlurales } from './plurales';
/* PROVISIONAL: inglés SIN traducir y SIN revisión nativa (ver CLAVES-I18N). */
/*
 * WEË FILMMAKER — "Customize voice and sounds". Typed against Spanish: a missing key does not compile.
 */
export const filmmakerSonido: ConPlurales<typeof import('../es/filmmakerSonido').filmmakerSonido> = {
  title: 'התאמת קול וצלילים',
  subCharacter: 'כל הסצנות שלה ישתמשו בקול הזה. אפשר לשנות אותו סצנה אחר סצנה.',
  subScene: 'הסצנה הזו משתמשת בקול של הדמות. אפשר לשנות אותו רק כאן, אם רוצים.',
  subShot: 'השוט הזה משתמש בקול של הסצנה שלו. אפשר לשנות אותו רק כאן, אם רוצים.',
  forName: 'עבור {{nombre}}',

  layerVoice: 'קול',
  layerMusic: 'מוזיקה',
  layerEffects: 'אפקטים קוליים',

  voiceAuto: 'קול ברירת מחדל',
  voiceAutoNote: 'Weë בוחר את הקול שהכי מתאים.',
  voiceInherit: 'שימוש בקול של {{origen}}',
  voiceInheritNow: 'נשמע עכשיו: {{voz}}',
  originCharacter: 'הדמות',
  originScene: 'הסצנה',
  originAuto: 'Weë',
  selected: 'נבחר',

  filterLanguage: 'שפה',
  filterTone: 'גוון',
  filterAll: 'הכול',
  langEs: 'ספרדית',
  langEn: 'אנגלית',
  langPt: 'פורטוגזית',
  langFr: 'צרפתית',
  toneWarm: 'חם',
  toneDeep: 'עמוק',
  toneClear: 'צלול',
  toneSoft: 'רך',
  toneNarrator: 'קריין',
  voiceCount_one: 'קול אחד',
  voiceCount_two: 'שני קולות',
  voiceCount_other: '{{contador}} קולות',
  noMatch: 'אין קול בשפה ובגוון האלה.',
  clearFilters: 'ניקוי המסננים',

  exampleTag: 'דוגמה',
  exampleNote: 'הקולות האלה הם דוגמה: הקטלוג האמיתי עוד לא הגיע לאפליקציה.',
  sampleListen: 'השמעת דוגמה של {{voz}}',
  sampleClosed: 'סגור: השמעת דוגמה צורכת Credits והמחיר שלה עוד לא אושר.',

  uploadTitle: 'העלאת קובץ עם גוון קול',
  uploadClosed: 'סגור עד שיאושרו העלאת אודיו ושימוש בקול שלך בהסכמה. Weë לא משכפל קולות כרגע.',
  musicClosed: 'סגור: Weë Music עדיין לא מחובר.',
  effectsClosed: 'סגור: לאפקטים הקוליים עדיין אין ספק ולא מחיר שנמדד.',

  priceTitle: 'מחיר',
  priceUnknown: 'המחיר עוד לא אושר',
  priceNote: 'העלות ב-Credits תופיע כאן כשתימדד.',
  done: 'סיום',
};
