/*
 * HEBREO — Moderación: denunciar algo —una publicación, un comentario, un perfil— desde cualquier sitio de Weë.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Los motivos son categorías en lenguaje normal, no términos legales. La confirmación dice solo
 * que el reporte se RECIBIÓ («הדיווח התקבל»). «Denunciar» es «דיווח» (lo que usan las redes en
 * hebreo), no «תלונה». «Inténtalo nuevamente» pasa a impersonal («כדאי לנסות שוב»); «Has enviado
 * muchos reportes» a pasiva («נשלחו הרבה דיווחים»). Weë es femenino («Weë בטוחה»).
 */
export const moderation: typeof import('../es/moderation').moderation = {
  report: 'דיווח',
  subtitle: 'אפשר לספר לנו מה הבעיה בתוכן הזה.',
  chooseReason: 'בחירת סיבה',
  send: 'שליחת הדיווח',
  sending: 'שולחים את הדיווח…',
  reasonSpam: 'ספאם',
  reasonHarassment: 'הטרדה או בריונות',
  reasonHate: 'שנאה או אפליה',
  reasonSexual: 'תוכן מיני',
  reasonViolence: 'אלימות',
  reasonScam: 'הונאה או תרמית',
  reasonImpersonation: 'התחזות',
  reasonIllegal: 'תוכן לא חוקי',
  reasonSelfHarm: 'פגיעה עצמית או התאבדות',
  reasonOther: 'סיבה אחרת',
  successTitle: 'הדיווח התקבל',
  successBody: 'תודה שעזרת לנו לשמור על Weë בטוח.',
  duplicateTitle: 'כבר דיווחת על זה',
  duplicateBody: 'כבר קיבלנו את הדיווח שלך על התוכן הזה.',
  errorTitle: 'לא הצלחנו לשלוח את הדיווח שלך.',
  errorBody: 'כדאי לנסות שוב.',
  errorOffline: 'אין חיבור. כדאי לנסות שוב.',
  errorRateLimited: 'נשלחו הרבה דיווחים ברצף. כדאי לנסות שוב מאוחר יותר.',
  errorUnavailable: 'התוכן הזה כבר לא זמין.',
  block: 'חסימה',
  unblock: 'ביטול חסימה',
  blockTitle: 'לחסום את {{nombre}}?',
  blockBody: 'הפוסטים, התגובות, ה-Weëls וההודעות של המשתמש הזה לא יוצגו יותר בחשבון שלך, באף אחד מהפרופילים שלך. הוא לא יקבל הודעה על כך, ואפשר לבטל את החסימה מתי שרוצים.',
  blockedNotice: 'המשתמש הזה חסום: מה שהוא מפרסם וההודעות שלו לא יוצגו לך.',
  blockFailed: 'לא הצלחנו להשלים את החסימה. כדאי לנסות שוב.',
  reasonMinor: 'מעורב בו קטין או שהוא מסכן קטין',
  reasonRestrictedGoods: 'מכירת סמים, נשק או פריטים אסורים אחרים',
  reasonFalseInfo: 'מידע שקרי או מטעה',
  reasonIntellectualProperty: 'משתמש ביצירה או בסימן המסחרי של מישהו אחר בלי רשות',
  hintMinor: 'אם קטין בסכנה עכשיו, כדאי לפנות גם לרשויות במדינה שלך.',
  hintSelfHarm: 'אם מישהו בסכנה עכשיו, כדאי להתקשר גם לשירותי החירום במדינה שלך.',
  hintIntellectualProperty: 'למוזיקה, סרטונים, תמונות או סימנים מסחריים שנעשה בהם שימוש בלי רשות. בעל הזכויות יכול לבקש להסיר אותם.',
  hide: 'לא רוצה לראות את זה',
  hideHint: 'מוסתר רק בשבילך. אף אחד לא מקבל הודעה.',
  hiddenNotice: 'הפוסט הזה לא יוצג לך יותר.',
  undoHide: 'ביטול',
  hideFailed: 'לא הצלחנו להסתיר. כדאי לנסות שוב.',
  hideSection: 'הסתרת המדור {{seccion}}',
  sectionHidden: 'כותרות מהמדור {{seccion}} לא יוצגו לך יותר. אפשר לשנות את זה ב{{ajustes}}.',
};
