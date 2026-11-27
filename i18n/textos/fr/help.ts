/*
 * FRANCÉS — la Ayuda: las nueve preguntas frecuentes, el contacto y lo legal.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Tratamiento informal (tu). Lo legal va con el término exacto
 * ("Conditions d’utilisation", "Politique de confidentialité"); los nombres de
 * Weë, los especialistas y el símbolo ☰ se copian tal cual. "Cómo lo hice"
 * se dice como en el Ẅall: "Comment j’ai fait".
 */
export const help: typeof import('../es/help').help = {
  title: 'Aide',
  intro: 'Voici les réponses aux questions les plus fréquentes. Si quelque chose n’est pas clair, dis-le-nous : Weë s’améliore avec sa communauté.',
  faqTitle: 'Questions fréquentes',
  contact: 'Contact',
  contactBody: 'Très bientôt, tu auras ici un canal direct avec l’équipe de Weë. En attendant, partage tes idées et tes problèmes dans une publication : la communauté et l’équipe les lisent.',
  askQuestion: 'Poser une question',
  legalTitle: 'Conditions d’utilisation et confidentialité',
  legalBody: 'Tes données t’appartiennent. Weë utilise ton adresse e-mail et ton profil uniquement pour faire fonctionner l’application : te connecter, afficher tes publications, tes Credits et tes créations. Nous ne vendons pas tes informations.',
  legalPending: 'Les conditions d’utilisation complètes et la politique de confidentialité seront publiées sur wee.zone avant le lancement. Weë est en construction : certaines fonctionnalités utilisent des données de test, et nous le disons clairement là où c’est le cas.',
  footer: 'Weë · WORLD OF EXPRESSION & EVOLUTION · version 1.0.0',
  q1: 'Qu’est-ce que Weë ?',
  a1: 'Weë (WORLD OF EXPRESSION & EVOLUTION) est le réseau social des personnes qui créent avec l’Intelligence Artificielle : ici, tu découvres, tu apprends, tu crées, tu partages et tu te connectes. L’IA est le moteur ; la communauté est le cœur.',
  q2: 'Quelle est la différence entre le Profil Réel et le Profil Weë ?',
  a2: 'Ton Profil Réel est ton identité de toujours, et l’application est blanche. Ton Profil Weë est ton identité pour créer avec l’IA : un avatar et un nom bien à toi pour publier tes créations, et avec lui l’application passe en sombre pour que tu saches toujours avec qui tu participes. Tu passes de l’un à l’autre depuis le menu ☰ ou le bouton de l’en-tête.',
  q3: 'Comment fonctionne Weë AI ?',
  a3_one: 'Dis à Weë ce que tu veux obtenir, avec tes mots. Weë te pose quelques questions simples (tu peux toujours répondre "Je ne sais pas"), prépare un plan et crée le résultat. Tu choisis le résultat ; Weë choisit l’IA. Weë AI compte {{contador}} spécialiste : {{lista}}.',
  a3_other: 'Dis à Weë ce que tu veux obtenir, avec tes mots. Weë te pose quelques questions simples (tu peux toujours répondre "Je ne sais pas"), prépare un plan et crée le résultat. Tu choisis le résultat ; Weë choisit l’IA. Weë AI compte {{contador}} spécialistes : {{lista}}.',
  q4: 'Que sont les Credits ?',
  a4: 'Chaque création avec Weë AI consomme des Credits. Avant de créer, tu vois ce que ça va coûter et, si quelque chose échoue, ils te sont rendus. Pendant que nous construisons Weë AI, les prix sont des prix de test et les recharges ne coûtent rien : les prix définitifs arriveront avec les vraies IA.',
  q5: 'À quoi servent les projets ?',
  a5: 'Un projet regroupe des créations de différents spécialistes : le logo, les photos, l’annonce, la vidéo et la musique de "Mon restaurant", par exemple. Enregistre chaque résultat dans le sien depuis "Enregistrer dans un projet".',
  q6: 'Que sont les Weëls ?',
  a6: 'Des vidéos de 15 secondes maximum pour montrer ce que tu crées. Elles se partagent en dehors de Weë et portent un petit filigrane de Weë. Tu les crées depuis le bouton + en choisissant "Weël".',
  q7: 'Que sont les communautés ?',
  a7: 'Des groupes de personnes qui partagent un même intérêt : Cinéma & Animation, Art & Créativité, Business & Entrepreneuriat, Technologie & IA et bien d’autres. Rejoins celles qui t’intéressent et publie dedans.',
  q8: 'Qu’est-ce que WeeTalk ?',
  a8: 'C’est le chat de Weë : des conversations privées avec d’autres personnes de la communauté, avec du texte, des photos et des notes vocales.',
  q9: 'Qu’est-ce que "Comment j’ai fait" ?',
  a9: 'En publiant, tu peux raconter quels outils tu as utilisés, le prompt et le processus. Ainsi, d’autres personnes apprennent de toi, et toi d’elles, en un seul appui sur "Copier le prompt".',
  q10: 'Quel âge faut-il avoir pour utiliser Weë ?',
  a10: 'Weë est réservé aux personnes de {{edad}} ans ou plus. Ta date de naissance t’est demandée à l’inscription et, une fois enregistrée, elle ne peut plus être modifiée.',
  heroTitle: 'Comment pouvons-nous t’aider ?',
  legalVisibility: 'Ce que tu publies est visible par la communauté ; ce que tu crées dans Weë AI reste privé jusqu’à ce que tu décides de le publier. Tu peux supprimer tes publications et tes projets quand tu veux.',
  askPrefill: 'Une question pour Weë : ',
  legalOperator: 'Weë est exploité par {{empresa}}, dont le siège est à Lima (Pérou). RUC (identifiant fiscal) : {{ruc}}. Adresse : {{domicilio}}. E-mail de contact : {{correo}}.',
  legalAge: 'Weë est réservé aux personnes de {{edad}} ans ou plus.',
  legalIdentity: 'Ton Profil Weë sépare ton identité vis-à-vis des autres : qui le voit ne sait pas quel est ton Profil Réel. Cela ne te cache pas de Weë : Weë sait quel compte se trouve derrière tes deux profils et peut utiliser cette information pour protéger la communauté ou quand la loi l’exige.',
  legalReport: 'Tu peux signaler des publications, des Weëls, des commentaires, des profils et des pages depuis leur menu. Chaque signalement est enregistré pour que l’équipe de Weë l’examine. Signaler ne coûte aucun Credits et la personne signalée ne sait pas qui l’a signalée.',
  legalBlock: 'Tu peux aussi bloquer quelqu’un depuis son profil, ses publications, ses commentaires ou une conversation WeeTalk : tu ne verras plus ce que cette personne publie ni ses messages. Elle n’est pas prévenue et tu peux annuler quand tu veux.',
  legalDelete: 'Tu peux supprimer ton compte quand tu veux depuis les Réglages. Tout ce qui t’appartient sur Weë est effacé : tes deux profils, tes publications, tes messages et tes créations. Seuls les registres comptables sont conservés, sans lien avec toi.',
  legalHeadlines: 'Certaines sections affichent des titres d’actualité d’autres médias. Weë affiche seulement le titre et renvoie vers la source originale, qui appartient à qui l’a publiée : ce n’est pas un contenu de Weë ni de sa communauté.',
};
