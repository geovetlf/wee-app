/*
 * ALEMÁN — la Ayuda: las nueve preguntas frecuentes, el contacto y lo legal.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Tratamiento informal (du). Lo legal va con el término exacto
 * ("Nutzungsbedingungen", "Datenschutzerklärung"); los nombres de Weë y los
 * emojis de cada pregunta se copian tal cual. "Cómo lo hice" se dice como en
 * el Ẅall: "So ist es entstanden".
 */
export const help: typeof import('../es/help').help = {
  title: 'Hilfe',
  intro: 'Hier findest du die Antworten auf die häufigsten Fragen. Wenn etwas unklar ist, sag es uns: Weë wird mit seiner Community besser.',
  faqTitle: 'Häufige Fragen',
  contact: 'Kontakt',
  contactBody: 'Sehr bald hast du hier einen direkten Draht zum Weë Team. Bis dahin teile deine Ideen und Probleme in einem Beitrag: Die Community und das Team lesen mit.',
  askQuestion: 'Eine Frage stellen',
  legalTitle: 'Nutzungsbedingungen und Datenschutz',
  legalBody: 'Deine Daten gehören dir. Weë nutzt deine E-Mail-Adresse und dein Profil nur, damit die App funktioniert: anmelden, deine Beiträge, deine Credits und deine Kreationen anzeigen. Wir verkaufen deine Daten nicht.',
  legalPending: 'Die vollständigen Nutzungsbedingungen und die Datenschutzerklärung werden vor dem Start auf wee.zone veröffentlicht. Weë ist im Aufbau: Manche Funktionen nutzen Testdaten, und wir sagen klar, wo das passiert.',
  footer: 'Weë · WORLD OF EXPRESSION & EVOLUTION · Version 1.0.0',
  q1: 'Was ist Weë?',
  a1: 'Weë (WORLD OF EXPRESSION & EVOLUTION) ist das soziale Netzwerk für Menschen, die mit Künstlicher Intelligenz erschaffen: Hier entdeckst, lernst, erschaffst, teilst und verbindest du dich. Die KI ist der Motor; die Community ist das Herz.',
  q2: 'Was ist der Unterschied zwischen Realem Profil und Weë Profil?',
  a2: 'Dein Reales Profil ist deine gewohnte Identität, und die App ist weiß. Dein Weë Profil ist deine Identität zum Erschaffen mit KI: ein eigener Avatar und ein eigener Name für deine Kreationen, und damit wird die App dunkel, damit du immer weißt, als wer du gerade unterwegs bist. Du wechselst zwischen beiden über das Menü ☰ oder den Knopf in der Kopfzeile.',
  q3: 'Wie funktioniert Weë AI?',
  a3_one: 'Sag Weë mit deinen eigenen Worten, was du erreichen willst. Weë stellt dir ein paar einfache Fragen (du kannst immer "Ich weiß nicht" antworten), bereitet einen Plan vor und erstellt das Ergebnis. Du wählst das Ergebnis; Weë wählt die KI. Weë AI hat {{contador}} Spezialisten: {{lista}}.',
  a3_other: 'Sag Weë mit deinen eigenen Worten, was du erreichen willst. Weë stellt dir ein paar einfache Fragen (du kannst immer "Ich weiß nicht" antworten), bereitet einen Plan vor und erstellt das Ergebnis. Du wählst das Ergebnis; Weë wählt die KI. Weë AI hat {{contador}} Spezialisten: {{lista}}.',
  q4: 'Was sind Credits?',
  a4: 'Jede Kreation mit Weë AI kostet Credits. Vor dem Erstellen siehst du, was es kostet, und wenn etwas schiefgeht, bekommst du sie zurück. Während wir Weë AI bauen, sind die Preise Testpreise und Aufladungen kosten nichts: Die endgültigen Preise kommen mit den echten KIs.',
  q5: 'Wofür sind Projekte da?',
  a5: 'Ein Projekt bündelt Kreationen verschiedener Spezialisten: das Logo, die Fotos, die Anzeige, das Video und die Musik für "Mein Restaurant" zum Beispiel. Speichere jedes Ergebnis über "In einem Projekt speichern" im passenden Projekt.',
  q6: 'Was sind Weëls?',
  a6: 'Videos von bis zu 15 Sekunden, um zu zeigen, was du erschaffst. Sie lassen sich außerhalb von Weë teilen und tragen ein kleines Wasserzeichen von Weë. Du erstellst sie über den Button + mit "Weël".',
  q7: 'Was sind Communitys?',
  a7: 'Gruppen von Menschen mit demselben Interesse: Film & Animation, Kunst & Kreativität, Business & Unternehmertum, Technologie & KI und mehr. Tritt denen bei, die dich interessieren, und poste darin.',
  q8: 'Was ist WeeTalk?',
  a8: 'Das ist der Chat von Weë: private Unterhaltungen mit anderen Menschen aus der Community, mit Text, Fotos und Sprachnachrichten.',
  q9: 'Was ist "So ist es entstanden"?',
  a9: 'Beim Veröffentlichen kannst du erzählen, welche Werkzeuge du benutzt hast, den Prompt und den Ablauf. So lernen andere von dir und du von ihnen, mit einem einzigen Tippen auf "Prompt kopieren".',
  q10: 'Wie alt muss man sein, um Weë zu nutzen?',
  a10: 'Weë ist nur für Personen ab {{edad}} Jahren verfügbar. Dein Geburtsdatum wird bei der Registrierung abgefragt und kann danach nicht mehr geändert werden.',
  heroTitle: 'Wie können wir dir helfen?',
  legalVisibility: 'Was du postest, ist für die Community sichtbar; was du in Weë AI erstellst, bleibt privat, bis du dich entscheidest, es zu veröffentlichen. Du kannst deine Beiträge und Projekte jederzeit löschen.',
  askPrefill: 'Eine Frage an Weë: ',
  legalOperator: 'Weë wird von {{empresa}} mit Sitz in Lima (Peru) betrieben. RUC (Steuernummer): {{ruc}}. Anschrift: {{domicilio}}. Kontakt-E-Mail: {{correo}}.',
  legalAge: 'Weë ist nur für Personen ab {{edad}} Jahren.',
  legalIdentity: 'Dein Weë Profil trennt deine Identität gegenüber anderen Menschen: Wer es sieht, weiß nicht, welches Reale Profil deins ist. Vor Weë verbirgt dich das nicht: Weë weiß, welches Konto hinter deinen beiden Profilen steht, und kann diese Information nutzen, um die Community zu schützen oder wenn das Gesetz es verlangt.',
  legalReport: 'Du kannst Beiträge, Weëls, Kommentare, Profile und Seiten über ihr Menü melden. Jede Meldung wird erfasst, damit das Weë Team sie prüfen kann. Melden kostet keine Credits, und die gemeldete Person erfährt nicht, wer sie gemeldet hat.',
  legalBlock: 'Du kannst eine Person auch über ihr Profil, ihre Beiträge, ihre Kommentare oder ein Gespräch in WeeTalk blockieren: Du siehst dann weder ihre Beiträge noch ihre Nachrichten. Die Person wird nicht benachrichtigt, und du kannst das jederzeit rückgängig machen.',
  legalDelete: 'Du kannst dein Konto jederzeit in den Einstellungen löschen. Alles von dir auf Weë wird gelöscht: deine beiden Profile, deine Beiträge, deine Nachrichten und deine Kreationen. Nur die Buchhaltungsunterlagen bleiben erhalten, ohne Bezug zu dir.',
  legalHeadlines: 'Einige Bereiche zeigen Schlagzeilen anderer Medien. Weë zeigt nur die Schlagzeile und verlinkt auf die Originalquelle, die demjenigen gehört, der sie veröffentlicht hat: Das sind keine Inhalte von Weë oder seiner Community.',
};
