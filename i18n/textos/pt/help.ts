/*
 * PORTUGUÉS (pt-BR) — la Ayuda: las nueve preguntas frecuentes, el contacto y lo legal.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * Tratamiento informal (você). Lo legal va con el término exacto
 * ("Termos de Serviço", "Política de Privacidade"); los nombres de Weë, los
 * especialistas y el símbolo ☰ se copian tal cual. `a5` cita el botón de Weë AI
 * ("Salvar em um projeto") y `q9` el del Ẅall ("Como eu fiz"), siempre con las
 * mismas palabras que esos módulos. Apóstrofo tipográfico ’ siempre.
 */
export const help: typeof import('../es/help').help = {
  title: 'Ajuda',
  intro: 'Aqui estão as respostas para as dúvidas mais comuns. Se algo não ficar claro, conte para a gente: o Weë melhora com a comunidade.',
  faqTitle: 'Perguntas frequentes',
  contact: 'Contato',
  contactBody: 'Muito em breve você vai ter aqui um canal direto com a equipe do Weë. Enquanto isso, compartilhe suas ideias e seus problemas em uma publicação: a comunidade e a equipe leem.',
  askQuestion: 'Fazer uma pergunta',
  legalTitle: 'Termos e privacidade',
  legalBody: 'Seus dados são seus. O Weë usa seu e-mail e seu perfil só para o app funcionar: entrar, mostrar suas publicações, seus Credits e suas criações. Não vendemos suas informações.',
  legalPending: 'Os Termos de Serviço completos e a Política de Privacidade serão publicados em wee.zone antes do lançamento. O Weë está em construção: alguns recursos usam dados de teste, e dizemos isso claramente onde acontece.',
  footer: 'Weë · WORLD OF EXPRESSION & EVOLUTION · versão 1.0.0',
  q1: 'O que é o Weë?',
  a1: 'Weë (WORLD OF EXPRESSION & EVOLUTION) é a rede social das pessoas que criam com Inteligência Artificial: aqui você descobre, aprende, cria, compartilha e se conecta. A IA é o motor; a comunidade é o coração.',
  q2: 'Qual é a diferença entre Perfil Real e Perfil Weë?',
  a2: 'Seu Perfil Real é a sua identidade de sempre, e o app fica branco. Seu Perfil Weë é a sua identidade para criar com IA: um avatar e um nome próprios para publicar suas criações, e com ele o app se veste de escuro para você saber sempre com quem está participando. Você troca de um para o outro pelo menu ☰ ou pelo botão do cabeçalho.',
  q3: 'Como funciona o Weë AI?',
  a3_one: 'Conte ao Weë o que você quer alcançar, com as suas palavras. O Weë faz poucas perguntas simples (você sempre pode responder "Não sei"), prepara um plano e cria o resultado. Você escolhe o resultado; o Weë escolhe a IA. O Weë AI tem {{contador}} especialista: {{lista}}.',
  a3_other: 'Conte ao Weë o que você quer alcançar, com as suas palavras. O Weë faz poucas perguntas simples (você sempre pode responder "Não sei"), prepara um plano e cria o resultado. Você escolhe o resultado; o Weë escolhe a IA. O Weë AI tem {{contador}} especialistas: {{lista}}.',
  q4: 'O que são os Credits?',
  a4: 'Cada criação com o Weë AI usa Credits. Antes de criar você vê quanto vai custar e, se algo falhar, eles são devolvidos. Enquanto construímos o Weë AI, os preços são de teste e as recargas não custam nada: os preços definitivos chegam com as IAs reais.',
  q5: 'Para que servem os projetos?',
  a5: 'Um projeto reúne criações de especialistas diferentes: o logo, as fotos, o anúncio, o vídeo e a música de "Meu restaurante", por exemplo. Salve cada resultado no seu a partir de "Salvar em um projeto".',
  q6: 'O que são os Weëls?',
  a6: 'Vídeos de até 15 segundos para mostrar o que você cria. Podem ser compartilhados fora do Weë e levam uma pequena marca do Weë. Você cria pelo botão + escolhendo "Weël".',
  q7: 'O que são as comunidades?',
  a7: 'Grupos de pessoas com um mesmo interesse: Cinema & Animação, Arte & Criatividade, Negócios & Empreendedorismo, Tecnologia & IA e muito mais. Participe das que te interessam e publique nelas.',
  q8: 'O que é o WeeTalk?',
  a8: 'É o chat do Weë: conversas privadas com outras pessoas da comunidade, com texto, fotos e notas de voz.',
  q9: 'O que é "Como eu fiz"?',
  a9: 'Ao publicar, você pode contar quais ferramentas usou, o prompt e o processo. Assim outras pessoas aprendem com você, e você com elas, com um só toque em "Copiar prompt".',
  q10: 'Qual a idade mínima para usar o Weë?',
  a10: 'O Weë está disponível apenas para pessoas com {{edad}} anos ou mais. Sua data de nascimento é pedida no cadastro e, depois de salva, não pode ser alterada.',
  heroTitle: 'Como podemos ajudar?',
  legalVisibility: 'O que você publica fica visível para a comunidade; o que você cria no Weë AI fica privado até você decidir publicar. Você pode apagar suas publicações e seus projetos quando quiser.',
  askPrefill: 'Uma pergunta para o Weë: ',
  legalOperator: 'O Weë é operado pela {{empresa}}, com sede em Lima (Peru). RUC (identificação fiscal): {{ruc}}. Endereço: {{domicilio}}. E-mail de contato: {{correo}}.',
  legalAge: 'O Weë é apenas para pessoas com {{edad}} anos ou mais.',
  legalIdentity: 'O seu Perfil Weë separa a sua identidade diante das outras pessoas: quem o vê não sabe qual é o seu Perfil Real. Isso não esconde você do Weë: o Weë sabe qual conta está por trás dos seus dois perfis e pode usar essa informação para proteger a comunidade ou quando a lei exigir.',
  legalReport: 'Você pode denunciar publicações, Weëls, comentários, perfis e páginas pelo menu de cada um. Cada denúncia fica registrada para que a equipe do Weë a analise. Denunciar não custa Credits, e a pessoa denunciada não sabe quem denunciou.',
  legalBlock: 'Você também pode bloquear alguém pelo perfil, pelas publicações, pelos comentários ou por uma conversa no WeeTalk: deixará de ver o que a pessoa publicar e as mensagens dela. Ela não é avisada, e você pode desfazer quando quiser.',
  legalDelete: 'Você pode excluir a sua conta quando quiser em Configurações. Tudo o que é seu no Weë é apagado: os seus dois perfis, as suas publicações, as suas mensagens e as suas criações. Só os registros contábeis são mantidos, sem ligação com você.',
  legalHeadlines: 'Algumas seções mostram manchetes de notícias de outros veículos. O Weë mostra só a manchete e leva à fonte original, que pertence a quem a publicou: não é conteúdo do Weë nem da comunidade.',
};
