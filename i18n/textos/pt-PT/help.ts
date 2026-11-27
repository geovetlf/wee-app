/*
 * PORTUGUÉS DE PORTUGAL (pt-PT) — la Ayuda: las nueve preguntas frecuentes, el contacto y lo legal.
 *
 * Tipado contra el español: si allí hay una clave que aquí falta, no compila.
 *
 * NORMA EUROPEA: se tutea con «tu» —«os teus dados», «podes sempre responder»— y
 * el gerundio va `estar a + infinitivo`: aquí se dice «com quem estás a
 * participar» y «Enquanto estamos a construir o Weë AI». Las palabras son las de
 * aquí: «contacto», «partilhas», «equipa», «funcionalidades», «iniciar sessão»
 * y «logótipo». La recarga se dice como en `credits` («recarga de teste»).
 *
 * Lo legal va con el término exacto ("Termos de Serviço", "Política de
 * Privacidade"); los nombres de Weë, los especialistas y el símbolo ☰ se
 * copian tal cual. `a5` cita el botón de Weë AI ("Guardar num projeto") y `q9` el
 * del Ẅall ("Como eu fiz"), siempre con las mismas palabras que esos módulos.
 * Apóstrofo tipográfico ’ siempre.
 */
export const help: typeof import('../es/help').help = {
  title: 'Ajuda',
  intro: 'Aqui tens as respostas para as dúvidas mais comuns. Se algo não ficar claro, conta-nos: o Weë melhora com a comunidade.',
  faqTitle: 'Perguntas frequentes',
  contact: 'Contacto',
  contactBody: 'Muito em breve vais ter aqui um canal direto com a equipa do Weë. Entretanto, partilha as tuas ideias e os teus problemas numa publicação: a comunidade e a equipa leem-nas.',
  askQuestion: 'Fazer uma pergunta',
  legalTitle: 'Termos e privacidade',
  legalBody: 'Os teus dados são teus. O Weë usa o teu e-mail e o teu perfil só para a app funcionar: iniciar sessão, mostrar as tuas publicações, os teus Credits e as tuas criações. Não vendemos as tuas informações.',
  legalPending: 'Os Termos de Serviço completos e a Política de Privacidade vão ser publicados em wee.zone antes do lançamento. O Weë está em construção: algumas funcionalidades usam dados de teste, e dizemos isso claramente onde acontece.',
  footer: 'Weë · WORLD OF EXPRESSION & EVOLUTION · versão 1.0.0',
  q1: 'O que é o Weë?',
  a1: 'Weë (WORLD OF EXPRESSION & EVOLUTION) é a rede social das pessoas que criam com Inteligência Artificial: aqui descobres, aprendes, crias, partilhas e ligas-te a outras pessoas. A IA é o motor; a comunidade é o coração.',
  q2: 'Qual é a diferença entre Perfil Real e Perfil Weë?',
  a2: 'O teu Perfil Real é a tua identidade de sempre, e a app fica branca. O teu Perfil Weë é a tua identidade para criar com IA: um avatar e um nome próprios para publicares as tuas criações, e com ele a app veste-se de escuro para saberes sempre com quem estás a participar. Mudas de um para o outro pelo menu ☰ ou pelo botão do cabeçalho.',
  q3: 'Como funciona o Weë AI?',
  a3_one: 'Diz ao Weë o que queres alcançar, pelas tuas palavras. O Weë faz-te poucas perguntas simples (podes sempre responder "Não sei"), prepara um plano e cria o resultado. Tu escolhes o resultado; o Weë escolhe a IA. O Weë AI tem {{contador}} especialista: {{lista}}.',
  a3_other: 'Diz ao Weë o que queres alcançar, pelas tuas palavras. O Weë faz-te poucas perguntas simples (podes sempre responder "Não sei"), prepara um plano e cria o resultado. Tu escolhes o resultado; o Weë escolhe a IA. O Weë AI tem {{contador}} especialistas: {{lista}}.',
  q4: 'O que são os Credits?',
  a4: 'Cada criação com o Weë AI usa Credits. Antes de criares vês quanto vai custar e, se algo falhar, são devolvidos. Enquanto estamos a construir o Weë AI, os preços são de teste e as recargas não custam nada: os preços definitivos chegam com as IAs reais.',
  q5: 'Para que servem os projetos?',
  a5: 'Um projeto reúne criações de especialistas diferentes: o logótipo, as fotos, o anúncio, o vídeo e a música de "O meu restaurante", por exemplo. Guarda cada resultado no seu a partir de "Guardar num projeto".',
  q6: 'O que são os Weëls?',
  a6: 'Vídeos de até 15 segundos para mostrares o que crias. Podem ser partilhados fora do Weë e levam uma pequena marca do Weë. Cria-os a partir do botão + escolhendo "Weël".',
  q7: 'O que são as comunidades?',
  a7: 'Grupos de pessoas com o mesmo interesse: Cinema & Animação, Arte & Criatividade, Negócios & Empreendedorismo, Tecnologia & IA e muito mais. Participa nas que te interessam e publica nelas.',
  q8: 'O que é o WeeTalk?',
  a8: 'É o chat do Weë: conversas privadas com outras pessoas da comunidade, com texto, fotos e notas de voz.',
  q9: 'O que é "Como eu fiz"?',
  a9: 'Ao publicares, podes contar que ferramentas usaste, o prompt e o processo. Assim outras pessoas aprendem contigo, e tu com elas, com um só toque em "Copiar prompt".',
  q10: 'Que idade é preciso ter para usar o Weë?',
  a10: 'O Weë está disponível apenas para pessoas com {{edad}} ou mais anos. A tua data de nascimento é pedida no registo e, depois de guardada, não pode ser alterada.',
  heroTitle: 'Como te podemos ajudar?',
  legalVisibility: 'O que publicas fica visível para a comunidade; o que crias no Weë AI é privado até decidires publicá-lo. Podes apagar as tuas publicações e os teus projetos quando quiseres.',
  askPrefill: 'Uma pergunta para o Weë: ',
  legalOperator: 'O Weë é operado pela {{empresa}}, com sede em Lima (Peru). RUC (identificação fiscal): {{ruc}}. Morada: {{domicilio}}. E-mail de contacto: {{correo}}.',
  legalAge: 'O Weë é apenas para pessoas com {{edad}} anos ou mais.',
  legalIdentity: 'O teu Perfil Weë separa a tua identidade perante as outras pessoas: quem o vê não sabe qual é o teu Perfil Real. Isso não te esconde do Weë: o Weë sabe que conta está por trás dos teus dois perfis e pode usar essa informação para proteger a comunidade ou quando a lei o exigir.',
  legalReport: 'Podes denunciar publicações, Weëls, comentários, perfis e páginas a partir do respetivo menu. Cada denúncia fica registada para que a equipa do Weë a analise. Denunciar não custa Credits e a pessoa denunciada não sabe quem a denunciou.',
  legalBlock: 'Também podes bloquear alguém a partir do perfil, das publicações, dos comentários ou de uma conversa no WeeTalk: deixas de ver o que a pessoa publicar e as mensagens dela. Ela não é avisada e podes anular quando quiseres.',
  legalDelete: 'Podes eliminar a tua conta quando quiseres nas Definições. Tudo o que é teu no Weë é apagado: os teus dois perfis, as tuas publicações, as tuas mensagens e as tuas criações. Só os registos contabilísticos são conservados, sem ligação a ti.',
  legalHeadlines: 'Algumas secções mostram títulos de notícias de outros meios. O Weë mostra só o título e remete para a fonte original, que pertence a quem a publicou: não é conteúdo do Weë nem da comunidade.',
};
