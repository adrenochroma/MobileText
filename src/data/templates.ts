export type TemplateAuthor = {
  name: string
  biodata: string
}

export type DocumentTemplate = {
  id: string
  name: string
  badge: string
  subtitle: string
  tags: string[]
  defaultTitle: string
  authors?: TemplateAuthor[]
  content: Record<string, unknown>
}

export type AcademicGuideTopic = {
  id: string
  title: string
  norm?: string
  summary: string
  whatIsIt: string
  howToWrite: string[]
  abntRule: string
  inAppTip: string
}

const textNode = (text: string, marks?: Array<{ type: string }>) =>
  marks ? { type: 'text', text, marks } : { type: 'text', text }

const bold = (text: string) => textNode(text, [{ type: 'bold' }])
const italic = (text: string) => textNode(text, [{ type: 'italic' }])

const p = (
  content: unknown[],
  attrs?: {
    textAlign?: 'left' | 'center' | 'right' | 'justify'
    firstLineIndent?: number | null
    leftIndent?: number | null
    lineHeight?: string | null
  },
) => ({
  type: 'paragraph',
  attrs: {
    textAlign: attrs?.textAlign ?? null,
    firstLineIndent: attrs?.firstLineIndent ?? null,
    leftIndent: attrs?.leftIndent ?? null,
    lineHeight: attrs?.lineHeight ?? null,
  },
  content,
})

const h = (
  level: 1 | 2 | 3,
  text: string,
  opts?: { textAlign?: 'left' | 'center' | 'right'; isDocTitle?: boolean },
) => ({
  type: 'heading',
  attrs: {
    level,
    textAlign: opts?.textAlign ?? null,
    isDocTitle: opts?.isDocTitle ?? false,
  },
  content: [textNode(text)],
})

const cell = (isHeader: boolean, content: unknown[], backgroundColor?: string | null) => ({
  type: isHeader ? 'tableHeader' : 'tableCell',
  attrs: {
    colspan: 1,
    rowspan: 1,
    colwidth: null,
    backgroundColor: backgroundColor ?? null,
    colWidthPct: null,
  },
  content: [p(content, { firstLineIndent: 0, textAlign: 'left', lineHeight: '1.3' })],
})

export const DOCUMENT_TEMPLATES: DocumentTemplate[] = [
  {
    id: 'artigo-abnt-tutorial',
    name: 'Artigo Científico (Tutorial ABNT)',
    badge: 'Mais usado',
    subtitle:
      'Página completa em formato de artigo explicando na prática para que serve cada parte: título, resumo, sumário, introdução, citações, tabela e referências.',
    tags: ['Resumo', 'Sumário', 'Citações', 'Tabela', 'Biodata'],
    defaultTitle: 'Exemplo — Artigo Científico ABNT',
    authors: [
      {
        name: 'Maria Clara Oliveira',
        biodata:
          'Graduanda em Pedagogia pela Universidade Federal Exemplo (UFE). E-mail: maria.clara@exemplo.edu.br. (Toque aqui para editar ou remover a biodata.)',
      },
    ],
    content: {
      type: 'doc',
      content: [
        h(1, 'GUIA PRÁTICO DE ARTIGO CIENTÍFICO: MODELO INTERATIVO NA ABNT', {
          textAlign: 'center',
          isDocTitle: true,
        }),
        p([bold('Maria Clara Oliveira'), textNode('¹')], {
          textAlign: 'right',
          firstLineIndent: 0,
          leftIndent: 0,
        }),
        p(
          [
            bold('RESUMO: '),
            textNode(
              'O resumo funciona como o "trailer" do seu artigo: em um único parágrafo (geralmente de 100 a 250 palavras), sem recuo na primeira linha e com espaçamento simples, você apresenta o tema, o objetivo do trabalho, como a pesquisa foi feita e a principal conclusão. Repare que este bloco já está sem recuo inicial (0 cm), seguindo a NBR 6028. Você pode apagar este texto e escrever o seu por cima.',
            ),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'justify' },
        ),
        p(
          [
            bold('Palavras-chave: '),
            textNode('Artigo científico; Normas ABNT; Escrita acadêmica; Modelo prático.'),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'justify' },
        ),
        {
          type: 'abntSummary',
          attrs: {
            leaderStyle: 'dots',
            items: [
              { text: '1 INTRODUÇÃO', level: 0, page: 1, pos: 0 },
              { text: '2 DESENVOLVIMENTO E REFERENCIAL', level: 0, page: 1, pos: 0 },
              { text: '2.1 Como usar citações corretamente', level: 1, page: 1, pos: 0 },
              { text: '2.2 Como organizar dados em tabelas', level: 1, page: 2, pos: 0 },
              { text: '3 CONSIDERAÇÕES FINAIS', level: 0, page: 2, pos: 0 },
              { text: 'REFERÊNCIAS', level: 0, page: 2, pos: 0 },
            ],
          },
        },
        h(2, '1 INTRODUÇÃO'),
        p([
          textNode(
            'A introdução serve para situar o leitor e responder a quatro perguntas simples: qual é o assunto, qual problema você quer investigar, qual é o objetivo do texto e por que esse tema importa. Note que, a partir daqui, todo parágrafo normal começa automaticamente com o recuo ABNT de 1,25 cm e espaçamento 1,5 entre linhas.',
          ),
        ]),
        p([
          textNode(
            'Dica prática: deixe para revisar a introdução por último, quando já souber exatamente tudo o que desenvolveu no trabalho. Toque no ícone de Régua na barra superior para ver os pontos verdes da ABNT (0 cm, 1,25 cm e 4 cm) e testar os recuos.',
          ),
        ]),
        h(2, '2 DESENVOLVIMENTO E REFERENCIAL'),
        p([
          textNode(
            'O desenvolvimento é o coração do artigo. É aqui que você explica conceitos, dialoga com autores da área, descreve o método utilizado e apresenta seus argumentos ou resultados. Sempre que um assunto ficar grande, divida-o em subseções (como 2.1 e 2.2) para facilitar a leitura.',
          ),
        ]),
        h(3, '2.1 Como usar citações corretamente'),
        p([
          textNode(
            'Na escrita acadêmica, você não precisa inventar tudo sozinho — você apoia suas ideias em outros autores. Quando você explica a ideia de alguém com as suas próprias palavras, faz uma ',
          ),
          bold('citação indireta'),
          textNode(' (Severino, 2016). Já quando copia exatamente até 3 linhas de um autor, usa aspas dentro do próprio parágrafo: “a citação direta curta vem entre aspas duplas e indica a página” (Silva, 2024, p. 18).'),
        ]),
        {
          type: 'blockquote',
          content: [
            p(
              [
                textNode(
                  'Quando o trecho copiado tiver mais de 3 linhas, usa-se a citação direta longa (como este bloco aqui): ela fica destacada em parágrafo separado, com recuo de 4 cm da margem esquerda, letra menor (10 pt), espaçamento simples e sem aspas. No MobileText, basta tocar no botão + e escolher Citação Longa (4cm) (ABNT, 2023, p. 5).',
                ),
              ],
              { firstLineIndent: 0, lineHeight: '1.15', textAlign: 'justify' },
            ),
          ],
        },
        h(3, '2.2 Como organizar dados em tabelas'),
        p([
          textNode(
            'Tabelas ajudam o leitor a comparar informações rapidamente. Toque em qualquer célula da tabela abaixo para abrir a barra de opções colada nela (adicionar linhas/colunas, mudar cor e esticar ou reduzir a largura):',
          ),
        ]),
        {
          type: 'table',
          attrs: { tableWidth: 100, tableAlign: 'center' },
          content: [
            {
              type: 'tableRow',
              content: [
                cell(true, [bold('Parte do artigo')]),
                cell(true, [bold('Para que serve')]),
                cell(true, [bold('Padrão ABNT')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('Resumo')]),
                cell(false, [textNode('Visão geral em 1 parágrafo')]),
                cell(false, [textNode('Recuo 0 cm · Entrelinha simples')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('Corpo do texto')]),
                cell(false, [textNode('Introdução, desenvolvimento e conclusão')]),
                cell(false, [textNode('Recuo 1,25 cm · Entrelinha 1,5')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('Citação longa')]),
                cell(false, [textNode('Trecho literal com mais de 3 linhas')]),
                cell(false, [textNode('Recuo 4 cm · Fonte 10 pt · Sem aspas')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('Referências')]),
                cell(false, [textNode('Lista de obras citadas no texto')]),
                cell(false, [textNode('Recuo 0 cm · Alinhado à esquerda')]),
              ],
            },
          ],
        },
        h(2, '3 CONSIDERAÇÕES FINAIS'),
        p([
          textNode(
            'As considerações finais (ou conclusão) fecham o artigo retomando o objetivo lá da introdução e mostrando o que foi possível responder ou aprender. Evite trazer citações novas ou assuntos que não foram discutidos antes. Depois de editar qualquer seção, toque no Sumário lá em cima e clique em Atualizar sumário.',
          ),
        ]),
        h(1, 'REFERÊNCIAS', { textAlign: 'center', isDocTitle: false }),
        p(
          [
            textNode('ASSOCIAÇÃO BRASILEIRA DE NORMAS TÉCNICAS. '),
            bold('ABNT NBR 10520'),
            textNode(': informação e documentação: citações em documentos: apresentação. Rio de Janeiro: ABNT, 2023.'),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'left' },
        ),
        p(
          [
            textNode('SEVERINO, Antônio Joaquim. '),
            bold('Metodologia do trabalho científico'),
            textNode('. 24. ed. São Paulo: Cortez, 2016.'),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'left' },
        ),
        p(
          [
            textNode('SILVA, Exemplo da. '),
            bold('Guia descomplicado de escrita acadêmica'),
            textNode('. Maceió: Editora Exemplo, 2024.'),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'left' },
        ),
      ],
    },
  },
  {
    id: 'ensaio-academico',
    name: 'Ensaio Acadêmico (Guia Prático)',
    badge: 'Argumentativo',
    subtitle:
      'Ideal para disciplinas de Humanas, Filosofia, Letras e Direito. Mostra como defender uma tese autoral sem rigidez excessiva.',
    tags: ['Tese', 'Argumentação', 'Reflexão crítica'],
    defaultTitle: 'Exemplo — Ensaio Acadêmico',
    authors: [
      {
        name: 'João Pedro Santos',
        biodata: 'Estudante de Graduação. E-mail: joao.pedro@exemplo.edu.br.',
      },
    ],
    content: {
      type: 'doc',
      content: [
        h(1, 'O QUE É UM ENSAIO ACADÊMICO E COMO CONSTRUIR SEU PONTO DE VISTA', {
          textAlign: 'center',
          isDocTitle: true,
        }),
        p([bold('João Pedro Santos'), textNode('¹')], {
          textAlign: 'right',
          firstLineIndent: 0,
          leftIndent: 0,
        }),
        p([
          textNode(
            'Diferente de um artigo científico tradicional, o ensaio acadêmico não exige resumo nem sumário obrigatórios. Ele é um texto reflexivo e argumentativo onde você escolhe uma questão central (a sua tese) e conduz o leitor por um raciocínio coerente, articulando leituras e reflexão própria.',
          ),
        ]),
        h(2, '1 APRESENTAÇÃO DA IDEIA CENTRAL'),
        p([
          textNode(
            'Nos primeiros parágrafos, apresente o tema e deixe clara a pergunta ou afirmação que você vai defender ao longo do texto. Um bom ensaio convida o leitor a pensar junto, usando linguagem clara, sem jargões desnecessários e sem perder o rigor acadêmico.',
          ),
        ]),
        h(2, '2 DESENVOLVIMENTO DOS ARGUMENTOS E CONTRAPONTOS'),
        p([
          textNode(
            'Aqui você aprofunda sua tese trazendo exemplos, autores que concordam com sua leitura e também possíveis críticas ou visões diferentes (contrapontos). Mostrar que você conhece outros lados do debate deixa seu argumento muito mais forte (Eco, 2012).',
          ),
        ]),
        p([
          textNode(
            'Cada parágrafo deve sustentar uma ideia principal clara. Se o assunto mudar de foco, comece um novo parágrafo ou crie uma nova seção.',
          ),
        ]),
        h(2, '3 SÍNTESE E ENCERRAMENTO'),
        p([
          textNode(
            'No encerramento, retome o fio condutor do ensaio e mostre aonde sua reflexão chegou. Diferente de um relatório técnico, o ensaio pode terminar abrindo uma provocação inteligente ou apontando desdobramentos para novas discussões.',
          ),
        ]),
        h(1, 'REFERÊNCIAS', { textAlign: 'center', isDocTitle: false }),
        p(
          [
            textNode('ECO, Umberto. '),
            bold('Como se faz uma tese'),
            textNode('. 24. ed. São Paulo: Perspectiva, 2012.'),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'left' },
        ),
      ],
    },
  },
  {
    id: 'resenha-critica',
    name: 'Resenha Crítica (Modelo Universitário)',
    badge: 'Leitura e análise',
    subtitle:
      'Estrutura passo a passo para resenhar livros, capítulos ou artigos pedidos por professores, separando resumo da obra e análise crítica.',
    tags: ['Obra', 'Síntese', 'Análise crítica'],
    defaultTitle: 'Exemplo — Resenha Crítica',
    content: {
      type: 'doc',
      content: [
        h(1, 'RESENHA CRÍTICA: TÍTULO DA OBRA ANALISADA', {
          textAlign: 'center',
          isDocTitle: true,
        }),
        p(
          [
            bold('Obra resenhada: '),
            textNode('SOBRENOME, Nome do Autor. '),
            italic('Título completo do livro ou artigo analisado'),
            textNode('. Cidade: Editora, 2024. 210 p.'),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'left' },
        ),
        h(2, '1 APRESENTAÇÃO DA OBRA E DO AUTOR'),
        p([
          textNode(
            'Uma resenha crítica não é apenas um resumo! Comece situando quem escreveu a obra (formação, área de pesquisa) e qual é o tema central do livro ou artigo. Isso ajuda o leitor a entender de onde o autor está falando.',
          ),
        ]),
        h(2, '2 SÍNTESE DAS IDEIAS PRINCIPAIS'),
        p([
          textNode(
            'Nesta parte, explique de forma objetiva como o texto está organizado e quais são os argumentos mais importantes defendidos pelo autor. Aqui você ainda não julga — apenas demonstra que compreendeu bem a obra.',
          ),
        ]),
        h(2, '3 ANÁLISE CRÍTICA'),
        p([
          textNode(
            'Este é o diferencial da resenha crítica: avalie os pontos fortes (clareza, originalidade, exemplos bem escolhidos) e eventuais limitações ou lacunas da obra, sempre justificando sua opinião com argumentos — evite apenas dizer "gostei" ou "não gostei".',
          ),
        ]),
        h(2, '4 INDICAÇÃO DE LEITURA'),
        p([
          textNode(
            'Finalize indicando para quem a leitura é recomendada (estudantes iniciantes, pesquisadores da área, profissionais etc.) e qual contribuição principal o texto deixa para a disciplina.',
          ),
        ]),
      ],
    },
  },
  {
    id: 'relatorio-academico',
    name: 'Relatório de Disciplina / Prática',
    badge: 'Trabalho prático',
    subtitle:
      'Pronto para relatórios de laboratório, estágio, visita técnica ou projeto de extensão, com sumário e tabela de atividades.',
    tags: ['Sumário', 'Metodologia', 'Tabela de etapas'],
    defaultTitle: 'Exemplo — Relatório Acadêmico',
    content: {
      type: 'doc',
      content: [
        h(1, 'RELATÓRIO DE ATIVIDADE PRÁTICA OU PROJETO ACADÊMICO', {
          textAlign: 'center',
          isDocTitle: true,
        }),
        p(
          [
            bold('RESUMO: '),
            textNode(
              'Este relatório descreve o objetivo, as etapas executadas e os resultados obtidos na atividade prática realizada na disciplina. Use este espaço (sem recuo e em parágrafo único) para dar uma visão rápida do que foi feito.',
            ),
          ],
          { firstLineIndent: 0, leftIndent: 0, lineHeight: '1.15', textAlign: 'justify' },
        ),
        {
          type: 'abntSummary',
          attrs: {
            leaderStyle: 'dots',
            items: [
              { text: '1 OBJETIVOS', level: 0, page: 1, pos: 0 },
              { text: '2 PROCEDIMENTOS E ETAPAS', level: 0, page: 1, pos: 0 },
              { text: '3 RESULTADOS OBSERVADOS', level: 0, page: 1, pos: 0 },
              { text: '4 CONCLUSÃO', level: 0, page: 1, pos: 0 },
            ],
          },
        },
        h(2, '1 OBJETIVOS'),
        p([
          textNode(
            'Descreva claramente o que a atividade prática, experimento ou estágio pretendia alcançar. Comece objetivos com verbos no infinitivo (ex.: analisar, observar, construir, comparar).',
          ),
        ]),
        h(2, '2 PROCEDIMENTOS E ETAPAS'),
        p([
          textNode(
            'Relate em ordem cronológica o que foi feito, quais materiais ou ferramentas foram usados e como os dados foram registrados:',
          ),
        ]),
        {
          type: 'table',
          attrs: { tableWidth: 100, tableAlign: 'center' },
          content: [
            {
              type: 'tableRow',
              content: [
                cell(true, [bold('Etapa')]),
                cell(true, [bold('O que foi realizado')]),
                cell(true, [bold('Observação')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('1. Preparação')]),
                cell(false, [textNode('Levantamento de materiais e roteiro')]),
                cell(false, [textNode('Concluída sem imprevistos')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('2. Execução')]),
                cell(false, [textNode('Coleta de dados / prática em campo')]),
                cell(false, [textNode('Anotar medições ou fotos')]),
              ],
            },
            {
              type: 'tableRow',
              content: [
                cell(false, [textNode('3. Análise')]),
                cell(false, [textNode('Comparação com a teoria estudada')]),
                cell(false, [textNode('Base para a conclusão')]),
              ],
            },
          ],
        },
        h(2, '3 RESULTADOS OBSERVADOS'),
        p([
          textNode(
            'Apresente o que realmente aconteceu na prática — inclusive dificuldades ou resultados inesperados, pois explicar o porquê de algo ter dado diferente do previsto também é aprendizado científico.',
          ),
        ]),
        h(2, '4 CONCLUSÃO'),
        p([
          textNode(
            'Avalie se os objetivos iniciais foram atingidos e resuma os principais aprendizados obtidos com a atividade.',
          ),
        ]),
      ],
    },
  },
]

export const ACADEMIC_GUIDE_TOPICS: AcademicGuideTopic[] = [
  {
    id: 'generos',
    title: 'Artigo, Ensaio, Resenha ou Relatório: qual a diferença?',
    summary: 'Entenda rapidamente qual formato seu professor está pedindo.',
    whatIsIt:
      'Cada trabalho universitário tem um propósito diferente — saber qual gênero você está escrevendo evita colocar partes desnecessárias ou esquecer itens obrigatórios.',
    howToWrite: [
      'Artigo científico: investiga um problema com base teórica/método. Costuma ter Título, Resumo, Palavras-chave, Introdução, Desenvolvimento, Considerações Finais e Referências.',
      'Ensaio acadêmico: texto mais autoral e reflexivo para defender uma tese ou ponto de vista crítico. Geralmente dispensa resumo e sumário.',
      'Resenha crítica: apresenta e avalia um livro, filme ou artigo — mistura resumo objetivo da obra com sua análise fundamentada.',
      'Relatório: descreve uma prática, experimento, visita técnica ou estágio (objetivos, etapas executadas e resultados observados).',
    ],
    abntRule: 'Folha A4, margens 3 cm (sup/esq) e 2 cm (inf/dir), fonte legível 12 pt.',
    inAppTip: 'Abra a aba "Exemplos prontos" aqui na Ajuda para criar um documento-tutorial de qualquer um desses 4 formatos!',
  },
  {
    id: 'titulo',
    title: 'Título do artigo',
    norm: 'NBR 6022',
    summary: 'A porta de entrada do trabalho — claro, direto e fora do sumário.',
    whatIsIt:
      'É o nome do seu trabalho no topo da primeira página. Deve resumir o assunto principal sem ser genérico demais ("Trabalho de História") nem longo demais.',
    howToWrite: [
      'Seja específico: diga o tema e o recorte (ex.: "O uso de celulares na leitura acadêmica no ensino superior").',
      'Não coloque ponto final no título.',
      'Se tiver subtítulo do trabalho, separe com dois-pontos (:).',
    ],
    abntRule: 'Centralizado, em destaque (negrito), e NÃO aparece no Sumário.',
    inAppTip: 'Use + → Título (Centralizado) ou Normal ▾ → Título do artigo (já fica fora do Sumário automaticamente).',
  },
  {
    id: 'autor-biodata',
    title: 'Autor e Biodata (nota de rodapé)',
    norm: 'NBR 6022',
    summary: 'Quem escreveu o trabalho e uma mini-apresentação no rodapé da pág. 1.',
    whatIsIt:
      'Em artigos científicos, o nome do autor aparece logo abaixo do título (alinhado à direita) com um número sobrescrito (¹) que aponta para a biodata no rodapé da Página 1.',
    howToWrite: [
      'Escreva seu nome completo (sem abreviações).',
      'Na biodata, informe em 1 ou 2 linhas: curso/titulação, instituição e e-mail (e ORCID, se tiver).',
    ],
    abntRule: 'Nome alinhado à direita; biodata no rodapé da página 1 em fonte menor.',
    inAppTip: 'Use + → Autor e Biodata. Para editar depois, toque direto no texto da biodata no final da página 1.',
  },
  {
    id: 'resumo',
    title: 'Resumo e Palavras-chave',
    norm: 'NBR 6028',
    summary: 'O "trailer" do artigo em um único parágrafo, sem recuo inicial.',
    whatIsIt:
      'Apresenta uma visão rápida de todo o trabalho para que o leitor decida se vai ler o texto completo. Escreva o resumo por último, depois que o texto estiver pronto!',
    howToWrite: [
      'Fórmula prática em 4 frases: (1) Contexto/Tema + (2) Objetivo + (3) Como foi feito (método) + (4) Principal resultado/conclusão.',
      'Mantenha entre 100 e 250 palavras, tudo em um único parágrafo.',
      'Escolha de 3 a 5 palavras-chave que representem o assunto principal do texto.',
    ],
    abntRule: 'Parágrafo único, SEM recuo na 1ª linha (0 cm) e espaçamento simples (1,15).',
    inAppTip: 'Use + → Resumo + Palavras-chave (já entra com recuo 0 cm e entrelinha 1,15) ou ajuste pela Régua ABNT.',
  },
  {
    id: 'sumario',
    title: 'Sumário',
    norm: 'NBR 6027',
    summary: 'O mapa das seções do documento com o número da página de cada uma.',
    whatIsIt:
      'Lista em ordem as seções e subseções do trabalho com a página onde cada uma começa. Só entra o que vem a partir das seções do texto (o Título do Artigo e o Resumo não entram).',
    howToWrite: [
      'Insira o Sumário antes da Introdução (ou atualize depois de criar suas seções).',
      'Sempre que renomear um título ou adicionar novas seções, atualize o Sumário antes de exportar.',
    ],
    abntRule: 'Título SUMÁRIO centralizado, seções alinhadas à esquerda com linha pontilhada até a página.',
    inAppTip: 'Use + → Sumário (NBR 6027). Toque no bloco do Sumário para clicar em "Atualizar sumário" e escolher Pontilhado, Tracejado, Linha reta ou Em branco.',
  },
  {
    id: 'secoes',
    title: 'Seções Primárias (1, 2, 3) e Subtítulos / Subseções (1.1, 1.2)',
    norm: 'NBR 6024',
    summary: 'Como dividir o texto em blocos numerados fáceis de ler.',
    whatIsIt:
      'Seções são os "capítulos" do trabalho (1 INTRODUÇÃO, 2 DESENVOLVIMENTO...). Subtítulos/subseções dividem uma seção grande em partes menores (2.1, 2.2...).',
    howToWrite: [
      'Não coloque ponto após o número da seção: use "1 INTRODUÇÃO" (e não "1. INTRODUÇÃO").',
      'Seção primária costuma vir em MAIÚSCULAS e negrito; subseções (1.1, 1.2) podem usar iniciais maiúsculas.',
      'Evite criar subseção única (se existe 2.1, procure ter pelo menos 2.2).',
    ],
    abntRule: 'Alinhadas à esquerda, sem recuo inicial, numeradas progressivamente.',
    inAppTip: 'Use + → Seção Primária ou Subseção: o app continua a numeração automaticamente (1 → 2 → 3 e 1.1 → 1.2 → 2.1)!',
  },
  {
    id: 'paragrafo',
    title: 'Parágrafo padrão do corpo do texto',
    norm: 'NBR 14724',
    summary: 'Recuo de 1,25 cm na 1ª linha, texto justificado e entrelinha 1,5.',
    whatIsIt:
      'Cada parágrafo deve desenvolver uma ideia principal clara (em geral de 3 a 7 linhas — evite "paredões" de 20 linhas sem pausa ou parágrafos de 1 frase solta).',
    howToWrite: [
      'Frase 1: apresente a ideia central do parágrafo.',
      'Frases seguintes: explique, dê um exemplo ou cite um autor.',
      'Última frase: conclua o raciocínio ou faça a ponte para o próximo parágrafo.',
    ],
    abntRule: 'Recuo de 1,25 cm na 1ª linha, alinhamento justificado, espaçamento 1,5.',
    inAppTip: 'Já vem configurado como padrão! Toque no ícone de Régua na barra para alternar entre 0 cm, 1,25 cm e 4 cm em 1 toque.',
  },
  {
    id: 'citacoes',
    title: 'Citações: Curta, Longa e Indireta',
    norm: 'NBR 10520:2023',
    summary: 'Como dar crédito aos autores sem cometer plágio.',
    whatIsIt:
      'Citar é mencionar no seu texto a ideia ou fala de outro autor. Pela atualização de 2023 da NBR 10520, sobrenomes dentro dos parênteses usam apenas a inicial maiúscula: (Silva, 2024, p. 12).',
    howToWrite: [
      'Indireta (paráfrase): você explica a ideia com suas palavras e coloca (Autor, ano). É a forma mais recomendada!',
      'Direta curta (até 3 linhas): cópia exata entre "aspas" dentro do parágrafo com (Autor, ano, p. X).',
      'Direta longa (mais de 3 linhas): parágrafo separado, recuo de 4 cm, fonte 10 pt, espaçamento simples e SEM aspas.',
    ],
    abntRule: 'Todo autor citado no texto precisa aparecer na lista de Referências no final.',
    inAppTip: 'Use + → Citação Curta, Citação Longa (4cm) ou Citação Indireta: o app já monta tudo no padrão NBR 10520:2023!',
  },
  {
    id: 'tabelas-imagens',
    title: 'Tabelas e Figuras (Imagens)',
    norm: 'NBR 14724',
    summary: 'Identificação acima e fonte abaixo.',
    whatIsIt:
      'Servem para mostrar dados, comparações, gráficos ou fotografias que complementam o texto — sempre mencione a figura ou tabela no parágrafo antes de mostrá-la.',
    howToWrite: [
      'Acima da imagem/tabela: título breve (ex.: Figura 1 – Fluxo de trabalho).',
      'Abaixo: informe a fonte (ex.: Elaborado pelo autor, 2026 ou IBGE, 2024).',
    ],
    abntRule: 'Título acima e fonte abaixo em fonte menor (10 pt).',
    inAppTip: 'Toque na imagem para adicionar Título/Fonte ABNT, recortar ou alinhar. Toque na tabela para redimensionar e ajustar colunas.',
  },
  {
    id: 'referencias',
    title: 'Referências',
    norm: 'NBR 6023',
    summary: 'Lista em ordem alfabética de todas as fontes usadas no trabalho.',
    whatIsIt:
      'Fica no final do documento e lista apenas as obras que você realmente citou no texto (livros, artigos, leis, sites confiáveis).',
    howToWrite: [
      'Livro: SOBRENOME, Nome. Título em negrito. Edição. Cidade: Editora, ano.',
      'Site: AUTOR ou INSTITUIÇÃO. Título da página. Ano. Disponível em: <link>. Acesso em: dia mês ano.',
      'Ordene sempre em ordem alfabética pelo sobrenome do autor.',
    ],
    abntRule: 'Alinhadas à esquerda (NÃO justificar), recuo 0 cm, espaçamento simples e 1 linha em branco entre cada obra.',
    inAppTip: 'Use + → Referências (NBR 6023) para inserir o título e o modelo pronto já sem recuo e alinhado à esquerda.',
  },
]
