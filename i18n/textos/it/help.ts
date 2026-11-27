/*
 * ITALIANO — la Ayuda: las nueve preguntas frecuentes, el contacto y lo legal.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Tratamiento informal (tu). Lo legal va con el término exacto
 * ("Termini di servizio", "Informativa sulla privacy"); los nombres de Weë, los
 * especialistas y el símbolo ☰ se copian tal cual. "Cómo lo hice" se dice
 * como en el Ẅall: "Come l’ho fatto". Apóstrofo tipográfico ’ siempre.
 */
export const help: typeof import('../es/help').help = {
  title: 'Aiuto',
  intro: 'Qui trovi le risposte alle domande più comuni. Se qualcosa non ti è chiaro, faccelo sapere: Weë migliora con la sua community.',
  faqTitle: 'Domande frequenti',
  contact: 'Contatti',
  contactBody: 'Molto presto avrai qui un canale diretto con il team di Weë. Nel frattempo, condividi le tue idee e i tuoi problemi in un post: la community e il team li leggono.',
  askQuestion: 'Fai una domanda',
  legalTitle: 'Termini e privacy',
  legalBody: 'I tuoi dati sono tuoi. Weë usa la tua e-mail e il tuo profilo solo per far funzionare l’app: accedere, mostrare i tuoi post, i tuoi Credits e le tue creazioni. Non vendiamo le tue informazioni.',
  legalPending: 'I Termini di servizio completi e l’Informativa sulla privacy saranno pubblicati su wee.zone prima del lancio. Weë è in costruzione: alcune funzioni usano dati di prova, e lo diciamo chiaramente dove succede.',
  footer: 'Weë · WORLD OF EXPRESSION & EVOLUTION · versione 1.0.0',
  q1: 'Che cos’è Weë?',
  a1: 'Weë (WORLD OF EXPRESSION & EVOLUTION) è il social network delle persone che creano con l’Intelligenza Artificiale: qui scopri, impari, crei, condividi e ti connetti. L’IA è il motore; la community è il cuore.',
  q2: 'Che differenza c’è tra Profilo Reale e Profilo Weë?',
  a2: 'Il tuo Profilo Reale è la tua identità di sempre e l’app si vede bianca. Il tuo Profilo Weë è la tua identità per creare con l’IA: un avatar e un nome tutti tuoi per pubblicare le tue creazioni, e con lui l’app si veste di scuro perché tu sappia sempre con chi stai partecipando. Passi dall’uno all’altro dal menu ☰ o dal pulsante dell’intestazione.',
  q3: 'Come funziona Weë AI?',
  a3_one: 'Racconta a Weë cosa vuoi ottenere, con parole tue. Weë ti fa poche domande semplici (puoi sempre rispondere "Non lo so"), prepara un piano e crea il risultato. Tu scegli il risultato; Weë sceglie l’IA. Weë AI ha {{contador}} specialista: {{lista}}.',
  a3_other: 'Racconta a Weë cosa vuoi ottenere, con parole tue. Weë ti fa poche domande semplici (puoi sempre rispondere "Non lo so"), prepara un piano e crea il risultato. Tu scegli il risultato; Weë sceglie l’IA. Weë AI ha {{contador}} specialisti: {{lista}}.',
  q4: 'Che cosa sono i Credits?',
  a4: 'Ogni creazione con Weë AI usa Credits. Prima di creare vedi quanto costerà e, se qualcosa non va, ti vengono restituiti. Mentre costruiamo Weë AI i prezzi sono di prova e le ricariche non costano nulla: i prezzi definitivi arriveranno con le IA reali.',
  q5: 'A cosa servono i progetti?',
  a5: 'Un progetto raggruppa creazioni di specialisti diversi: il logo, le foto, l’annuncio, il video e la musica di "Il mio ristorante", per esempio. Salva ogni risultato nel suo da "Salva in un progetto".',
  q6: 'Che cosa sono i Weëls?',
  a6: 'Video di massimo 15 secondi per mostrare quello che crei. Si possono condividere fuori da Weë e portano un piccolo segno di Weë. Li crei dal pulsante + scegliendo "Weël".',
  q7: 'Che cosa sono le community?',
  a7: 'Gruppi di persone con uno stesso interesse: Cinema & Animazione, Arte & Creatività, Business & Imprenditoria, Tecnologia & IA e molto altro. Unisciti a quelle che ti interessano e pubblica al loro interno.',
  q8: 'Che cos’è WeeTalk?',
  a8: 'È la chat di Weë: conversazioni private con altre persone della community, con testo, foto e note vocali.',
  q9: 'Che cos’è "Come l’ho fatto"?',
  a9: 'Quando pubblichi puoi raccontare quali strumenti hai usato, il prompt e il processo. Così altre persone imparano da te, e tu da loro, con un solo tocco su "Copia il prompt".',
  q10: 'Quanti anni bisogna avere per usare Weë?',
  a10: 'Weë è disponibile solo per le persone dai {{edad}} anni in su. La data di nascita ti viene chiesta all’iscrizione e, una volta salvata, non si può più cambiare.',
  heroTitle: 'Come possiamo aiutarti?',
  legalVisibility: 'Quello che pubblichi è visibile alla community; quello che crei in Weë AI resta privato finché non decidi di pubblicarlo. Puoi eliminare i tuoi post e i tuoi progetti quando vuoi.',
  askPrefill: 'Una domanda per Weë: ',
  legalOperator: 'Weë è gestito da {{empresa}}, con sede a Lima (Perù). RUC (codice fiscale): {{ruc}}. Indirizzo: {{domicilio}}. Email di contatto: {{correo}}.',
  legalAge: 'Weë è solo per persone di almeno {{edad}} anni.',
  legalIdentity: 'Il tuo Profilo Weë separa la tua identità rispetto alle altre persone: chi lo vede non sa quale sia il tuo Profilo Reale. Questo non ti nasconde a Weë: Weë sa quale account c’è dietro i tuoi due profili e può usare questa informazione per proteggere la community o quando la legge lo richiede.',
  legalReport: 'Puoi segnalare post, Weëls, commenti, profili e pagine dal loro menu. Ogni segnalazione viene registrata perché il team di Weë la esamini. Segnalare non costa Credits e la persona segnalata non sa chi l’ha segnalata.',
  legalBlock: 'Puoi anche bloccare qualcuno dal suo profilo, dai suoi post, dai suoi commenti o da una conversazione WeeTalk: non vedrai più ciò che pubblica né i suoi messaggi. Non riceve alcun avviso e puoi annullare quando vuoi.',
  legalDelete: 'Puoi eliminare il tuo account quando vuoi dalle Impostazioni. Viene cancellato tutto ciò che è tuo su Weë: i tuoi due profili, i tuoi post, i tuoi messaggi e le tue creazioni. Restano solo i registri contabili, senza alcun legame con te.',
  legalHeadlines: 'Alcune sezioni mostrano titoli di notizie di altre testate. Weë mostra solo il titolo e rimanda alla fonte originale, che appartiene a chi l’ha pubblicata: non è un contenuto di Weë né della sua community.',
};
