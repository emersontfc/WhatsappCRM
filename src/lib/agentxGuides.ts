import {
  Activity, BarChart3, Bell, Bot, CalendarCheck, Clock, Download, FileText, Globe, ListChecks, Megaphone, MessageCircle, Mic,
  Package, ShieldAlert, ShieldCheck, ShoppingBag, Sparkles, Terminal, Trash2, UserRoundPlus, UsersRound, Workflow,
  type LucideIcon
} from "lucide-react";

export const guideGroups = ["Começar", "Atendimento e vendas", "Operação diária"] as const;
export const whatsappCommandsSettingsPath = "/settings?tab=profile#whatsapp-comandos";

export const whatsappCommandExamples = [
  { label: "Ajuda", text: "/agentx", detail: "Pede a lista de comandos disponíveis." },
  { label: "Mensagens por ler", text: "/agentx mensagens", detail: "Consulta as mensagens por ler." },
  { label: "Leads recentes", text: "/agentx leads", detail: "Vê os leads recentes e as suas etapas." },
  { label: "Agenda", text: "/agentx agenda", detail: "Consulta os próximos envios agendados." },
  { label: "Pedidos", text: "/agentx pedidos", detail: "Vê os pedidos recentes e os seus estados." },
  { label: "Comprovativos", text: "/agentx comprovativos", detail: "Consulta os comprovativos pendentes. A aprovação é feita no painel." },
  { label: "Pausar IA", text: "/agentx pausar 258841234567 | Atendimento em curso", detail: "Pausa a IA na conversa do cliente. O motivo é opcional." },
  { label: "Retomar IA", text: "/agentx retomar 258841234567", detail: "Volta a ativar a IA na conversa do cliente." },
  { label: "Publicar Status", text: "/agentx status Horário de hoje", detail: "Publica o texto no Status do número ligado." },
  { label: "Agendar Status", text: "/agentx agendar-status amanhã às 09:00 | Novidades da loja", detail: "Guarda uma publicação de texto na Agenda." },
  { label: "Agendar mensagem", text: "/agentx agendar 258841234567 | amanhã às 09:00 | Bom dia!", detail: "Agenda uma mensagem de texto para o cliente indicado." }
];

type Guide = {
  id: string;
  group: typeof guideGroups[number];
  title: string;
  summary: string;
  icon: LucideIcon;
  steps: Array<{ title: string; detail: string; link?: { label: string; to: string } }>;
  action: { label: string; to: string };
  simpleSummary?: string;
  technicalDetails?: {
    summary: string;
    items: Array<{ label: string; value: string }>;
  };
  note?: { title: string; detail: string };
  commands?: Array<{ text: string; detail: string }>;
  keywords?: string;
};

export const guides: Guide[] = [
  {
    id: "quick-start",
    group: "Começar",
    title: "Ligar o WhatsApp",
    summary: "Prepara o teu número e confirma que consegues receber e responder a uma mensagem.",
    icon: ListChecks,
    action: { label: "Abrir ligação WhatsApp", to: "/dashboard#ligar-whatsapp" },
    steps: [
      { title: "Entra no AgentX", detail: "No ecrã de acesso, usa Criar conta se ainda não tens uma. Depois abre Início e encontra o cartão de ligação ao WhatsApp." },
      { title: "Liga o teu número", detail: "No telemóvel, abre WhatsApp → Aparelhos ligados → Ligar um aparelho e lê o QR apresentado no painel. A opção por código permite emparelhar com o número de telefone." },
      { title: "Faz um teste de atendimento", detail: "Depois de a ligação aparecer como ativa, envia uma mensagem a partir de outro número. Abre Mensagens, escolhe a conversa e responde.", link: { label: "Escolher um percurso para o primeiro teste", to: "#first-test" } }
    ],
    note: { title: "Se a ligação cair", detail: "Consulta o estado em Início. O AgentX tenta recuperar de falhas temporárias. Quando for necessário voltar a emparelhar, o painel apresenta um novo QR ou código." },
    keywords: "conectar qr code emparelhamento pareamento login número whatsapp business"
  },
  {
    id: "first-test",
    group: "Começar",
    title: "Preparar o primeiro teste",
    summary: "Segue o percurso da tua loja, clínica ou salão, ou prepara a moderação de um grupo.",
    icon: ListChecks,
    action: { label: "Preparar primeiro teste", to: "/onboarding" },
    steps: [
      { title: "Loja", detail: "Liga o WhatsApp, cria um produto com preço e stock, guarda um método de pagamento e ativa o agente de vendas. Envia o nome do produto de outro número e responde «peço 1». Confere o prazo de reserva no pedido e cancela o teste para devolver o stock à loja.", link: { label: "Seguir o percurso Loja", to: "/onboarding?percurso=loja" } },
      { title: "Clínica ou salão", detail: "Liga o WhatsApp, cria um serviço ativo, regista os profissionais e define um horário livre. Abre o link público numa aba privada, faz uma marcação e confirma que aparece na Agenda. Usa Gerir marcação para cancelar o teste.", link: { label: "Seguir o percurso Clínica ou salão", to: "/onboarding?percurso=marcacoes" } },
      { title: "Gestão de grupos", detail: "Escolhe um grupo de teste em que a conta ligada é administradora. Configura Imagens como Enviar para revisão. Envia uma imagem de outra conta, confirma a ocorrência na Fila de revisão e seleciona Marcar como revista.", link: { label: "Seguir o percurso Gestão de grupos", to: "/onboarding?percurso=grupos" } }
    ],
    note: { title: "Progresso do percurso", detail: "Depois de concluíres cada passo, assinala-o em Primeiro teste. A lista fica guardada neste navegador para a tua conta." },
    keywords: "onboarding configuração primeiros passos loja clínica salão grupos tutorial teste"
  },
  {
    id: "messages-inbox",
    group: "Atendimento e vendas",
    title: "Conversas e atendimento",
    summary: "Responde no WhatsApp, cita uma mensagem e assume o atendimento quando for preciso.",
    icon: MessageCircle,
    action: { label: "Abrir Mensagens", to: "/messages" },
    steps: [
      { title: "Abre a conversa", detail: "Encontra o contacto na lista de Mensagens. Usa Carregar mensagens anteriores para consultar uma parte mais antiga do histórico." },
      { title: "Responde com contexto", detail: "Numa mensagem de texto guardada, escolhe Responder para a citar. Escreve a resposta e envia, ou usa Agendar mensagem para definir uma hora." },
      { title: "Assume o atendimento", detail: "Usa o filtro Humano para encontrar conversas com a IA pausada, incluindo as que o agente encaminhou. Para assumir outra conversa, seleciona Assumir Conversa. Depois de responderes, usa Retomar IA quando quiseres voltar a ativá-la." },
      { title: "Guarda notas internas", detail: "Abre o perfil CRM do contacto, escreve em Notas Internas e guarda. A nota fica disponível no painel para consulta." }
    ],
    keywords: "inbox chat citação atendimento humano notas etiquetas contacto"
  },
  {
    id: "voice-audio",
    group: "Atendimento e vendas",
    title: "Notas de voz e ficheiros",
    summary: "Grava e ouve uma nota de voz, ou anexa um ficheiro na conversa.",
    icon: Mic,
    action: { label: "Abrir Mensagens", to: "/messages" },
    steps: [
      { title: "Grava uma nota", detail: "Abre uma conversa, seleciona o microfone e autoriza o acesso no navegador. Termina a gravação para ouvir a prévia." },
      { title: "Confere e envia", detail: "Ouve a gravação e envia quando estiver pronta. Se preferires, descarta-a e grava outra. Também podes ouvir as notas já recebidas no histórico." },
      { title: "Anexa um ficheiro", detail: "Usa o botão de anexar para escolher uma imagem, um vídeo, um áudio ou um documento. Revê o anexo e o destinatário antes de enviar." }
    ],
    note: { title: "Citação e multimédia", detail: "Uma resposta citada aceita texto. Remove a citação do rascunho para gravar ou enviar um anexo." },
    keywords: "audio microfone ptt mídia multimédia anexo imagem documento gravar ouvir"
  },
  {
    id: "leads-funnel",
    group: "Atendimento e vendas",
    title: "Contactos e leads",
    summary: "Mantém a agenda de clientes organizada e acompanha as oportunidades de venda.",
    icon: UserRoundPlus,
    action: { label: "Abrir Leads", to: "/leads" },
    steps: [
      { title: "Guarda o número do cliente", detail: "Em Contactos, cria ou importa contactos com o número de telefone. Usar o indicativo do país ajuda a identificar o mesmo contacto mesmo quando o número aparece com espaços ou sinais." },
      { title: "Acompanha o interesse", detail: "O agente pode registar interesse quando o cliente interage com o catálogo. Abre Leads para consultar as oportunidades, o contacto associado e a etapa no funil. Atualiza a etapa e regista as informações úteis para o seguimento." },
      { title: "Consulta a origem", detail: "Se o cliente tiver usado o link de uma promoção, abre o lead e consulta Origem · Campanhas do catálogo. A informação liga o interesse à campanha e ao grupo." }
    ],
    keywords: "crm importar telefone número funil kanban cliente duplicado atribuição"
  },
  {
    id: "ai-agent",
    group: "Atendimento e vendas",
    title: "Configurar o agente IA",
    summary: "Configura o agente para responder sobre o teu negócio e acompanhar pedidos.",
    icon: Bot,
    action: { label: "Abrir Agente IA", to: "/agent" },
    steps: [
      { title: "Configura o fornecedor de IA", detail: "Em Agente IA, escolhe um fornecedor e um modelo, preenche a configuração pedida e testa a ligação antes de ativar o agente." },
      { title: "Define o papel do agente", detail: "Escolhe Vendas ou Multifuncional para o percurso comercial. Escreve instruções que expliquem o que vendes, como atendes e quando o agente deve encaminhar a conversa para uma pessoa." },
      { title: "Testa com o teu catálogo", detail: "Publica um produto ativo. A partir de outro número, pergunta pelo produto e pelo preço. Em seguida testa um pedido e confirma se o lead e o pedido aparecem no painel." }
    ],
    note: { title: "Avisos de atendimento humano", detail: "Em Configurações → Meu Perfil → Comandos e avisos pelo WhatsApp, guarda o número do administrador com o indicativo do país. Com a ligação ativa, o AgentX tenta avisar esse número quando a IA encaminha uma conversa. Se o número não puder ser usado, tenta o primeiro número adicional elegível. Na falta de um número separado elegível, o aviso pode aparecer na conversa do número ligado consigo mesmo. Abre Mensagens e usa o filtro Humano para responder." },
    keywords: "inteligência artificial gemini bot catálogo vendedor teste humano configuração"
  },
  {
    id: "seller-catalog",
    group: "Atendimento e vendas",
    title: "Catálogo de produtos organizado",
    summary: "Mostra os teus produtos por categoria, com preço e stock claros, para o cliente escolher só com um número.",
    icon: Package,
    action: { label: "Abrir Catálogo e pedidos", to: "/orders" },
    simpleSummary: "Em vez de mandar um bloco confuso de texto, o AgentX organiza a tua loja por categorias (por exemplo: Bebidas, Comida, Acessórios) quando tens duas ou mais. Cada produto mostra o número, o preço e quantas unidades há. O cliente só precisa de responder «1» — ou escrever «quero 1», «ver 1» ou «#1» — e o sistema guia o resto do pedido.",
    technicalDetails: {
      summary: "Fluxo determinístico em guidedCatalog.ts que lê os produtos ativos e mantém compatibilidade com vários formatos de resposta numérica.",
      items: [
        { label: "Agrupamento", value: "Agrupa automaticamente por categoria quando existem 2+ categorias distintas; caso contrário, apresenta lista numerada direta com preço e stock." },
        { label: "Parsing de escolha", value: "Regex /^(?:quero |ver |opcao |numero |n\\.? ?|#)?([1-9]\\d*)$/i — aceita «1», «quero 1», «ver 1», «opção 1», «n. 1» ou «#1»." },
        { label: "Formatação monetária", value: "Intl.NumberFormat('pt-MZ', { maximumFractionDigits: 2 }) com moeda do produto (padrão MT)." },
        { label: "Comandos rápidos", value: "catalogo, produtos, meu pedido, meus pedidos, quero pagar, cancelar pedido." },
        { label: "Estado e tabelas", value: "smart_menu_states (42_smart_menu_states.sql) e estado guiado do catálogo (43_guided_catalog_state.sql); propostas duram 10 min e reservas de stock 30 min." }
      ]
    },
    steps: [
      { title: "Cria o produto", detail: "Em Catálogo e pedidos, escolhe Novo Produto. Guarda o nome, o preço, o stock, a categoria e a descrição que o agente pode usar na conversa. Para entrega pelo WhatsApp, anexa um PDF, EPUB ou imagem JPEG, PNG ou WebP de até 20 MiB, ou indica o conteúdo a entregar.", link: { label: "Abrir catálogo", to: "/orders?tab=products" } },
      { title: "Aceita a proposta no WhatsApp", detail: "Pede o catálogo ou pergunta pelo nome do produto. O agente usa o preço e o stock disponível. Responde «peço 1» à proposta atual para aceitar. A proposta dura 10 minutos e continua disponível se o servidor reiniciar nesse intervalo." },
      { title: "Acompanha a reserva", detail: "Depois da aceitação, o agente dá as instruções de pagamento quando consegue reservar as unidades. O prazo é de 30 minutos, indicado na hora de Maputo. Um comprovativo recebido a tempo mantém a reserva durante a revisão. A reserva termina se o pedido for cancelado, rejeitado ou se expirar sem comprovativo. O stock total baixa quando o pagamento é aprovado.", link: { label: "Consultar pedidos e reservas", to: "/orders?tab=orders" } },
      { title: "Acompanha a entrega", detail: "Após a aprovação, o AgentX pode enviar o ficheiro ou conteúdo preparado pelo WhatsApp. Consulta Entregas por concluir no Vendedor. Para um pedido pago que precisa de intervenção, abre a tarefa em Equipa e tarefas.", link: { label: "Ver como recuperar uma entrega", to: "#seller-notices" } }
    ],
    note: { title: "Pedidos anteriores sem prazo", detail: "Os pedidos criados antes das reservas podem aparecer sem prazo. Nesses casos, confirma o stock e os dados de pagamento com a equipa antes de pedir uma transferência. Se o cliente já pagou, revê o comprovativo desse pedido." },
    keywords: "stock inventário proposta peço 1 prazo reinício último item cancelamento encomenda pedido digital ebook epub pdf entrega"
  },
  {
    id: "seller-payments",
    group: "Atendimento e vendas",
    title: "Pagamentos M-Pesa e e-Mola por SMS",
    summary: "Valida comprovativos lendo o SMS oficial do prestador, bloqueia referências repetidas e avisa o administrador para aprovar ou rejeitar.",
    icon: ShieldCheck,
    action: { label: "Abrir Comprovativos pendentes", to: "/orders?tab=verifications" },
    simpleSummary: "Para evitar confusão e fraudes com capturas de ecrã, o cliente só precisa de colar ou reencaminhar o SMS de confirmação do M-Pesa ou e-Mola. O AgentX lê o valor e a referência sozinho (sem gastar IA e sem pedir fotos), bloqueia automaticamente SMS repetidos e envia um alerta ao administrador para responder «1» (Aprovar) ou «2» (Rejeitar). Quando aprovas, o recibo e o produto digital saem logo para o cliente.",
    technicalDetails: {
      summary: "Parser determinístico em backend/services/paymentProofSms.ts — zero tokens de IA, proteção contra duplicados na base e decisão rápida pelo WhatsApp.",
      items: [
        { label: "Leitura de SMS", value: "parseMozambicanReceiptSMS() extrai valor (parseLocalAmount), referência, timestamp e dados do destinatário; compareProofRecipient() / reviewProofRecipient() validam conta e titular." },
        { label: "Sem fotos / sem IA", value: "Fluxo baseado em texto/SMS determinístico (0 tokens LLM), reduzindo falsos positivos e custo por transação." },
        { label: "Antiduplicação", value: "Índice único na base de dados devolve erro PostgreSQL 23505 (HTTP 409) se a mesma referência já tiver sido usada noutro pedido." },
        { label: "Aprovação do admin", value: "Alerta no WhatsApp privado do administrador com opções numéricas: 1 para Aprovar, 2 para Rejeitar; também disponível em POST /api/commerce/orders/:id/approve." },
        { label: "Pós-aprovação", value: "Emite confirmação/recibo automático e dispara a entrega digital pendente quando o produto tem ficheiro ou conteúdo associado." }
      ]
    },
    steps: [
      { title: "Configura os meios de pagamento", detail: "Em Vendedor → Pagamento e avisos, guarda o destinatário e o titular para M-Pesa, e-Mola ou transferência bancária. Indica o WhatsApp que deve receber os avisos de comprovativos.", link: { label: "Configurar pagamentos no Vendedor", to: "/seller#seller-payment" } },
      { title: "Pede o comprovativo no WhatsApp privado", detail: "O cliente usa o mesmo número do pedido e envia o SMS do prestador, uma foto JPEG, PNG ou WebP, ou um PDF de até 5 MB. Pede que escreva o código AGX do pedido na legenda do ficheiro e o envie antes do fim da reserva." },
      { title: "Confirma a associação ao pedido", detail: "O AgentX associa o ficheiro pelo código AGX ou quando identifica um único pedido elegível do remetente. Quando há vários pedidos possíveis, pede ao cliente que reenvie o ficheiro com um único código na legenda. Um comprovativo identificado sem pedido disponível aparece na fila da equipa.", link: { label: "Consultar tarefas de comprovativos", to: "/team" } },
      { title: "Confere o dinheiro com o prestador", detail: "O AgentX pode aproveitar o valor, a referência ou o titular que apareçam no SMS ou na legenda. Em Equipa e tarefas, abre Comprovativo por rever e usa Descarregar comprovativo para ler a foto ou o PDF. Confere diretamente no M-Pesa, e-Mola ou banco a entrada do valor na conta certa. Só então seleciona Rever e aprovar e assinala a confirmação." },
      { title: "Trata as divergências", detail: "Se o dinheiro não estiver confirmado ou se houver divergências no valor, titular ou destinatário, consulta o pedido e usa Rejeitar com o motivo. Num pedido sem associação, pede ao cliente que reenvie o ficheiro com o código AGX e marca a tarefa como tratada depois de esclareceres o caso." }
    ],
    note: { title: "Quem pode confirmar pagamentos", detail: "A decisão é feita no painel pelo titular ou pelo responsável financeiro da empresa. O aviso no WhatsApp serve para indicar que existe um comprovativo para rever." },
    keywords: "mpesa m-pesa emola e-mola transferência banco recibo foto imagem jpeg png webp pdf anexo conversa privada código referência agx pagamento ambíguo invalidação"
  },
  {
    id: "orders-leads-deletion",
    group: "Atendimento e vendas",
    title: "Pedidos e clientes (eliminação segura)",
    summary: "Apaga pedidos antigos ou leads de teste sem estragar o histórico financeiro nem prender stock.",
    icon: Trash2,
    action: { label: "Abrir Catálogo e pedidos", to: "/orders?tab=orders" },
    simpleSummary: "Criaste um pedido de teste ou um cliente desistiu antes de pagar? Podes apagar sem medo: o stock que estava reservado volta logo para a prateleira. Mas se um pedido já foi pago ou entregue, o sistema bloqueia a eliminação para proteger as tuas contas e o teu histórico de vendas.",
    technicalDetails: {
      summary: "Endpoints protegidos em backend/routes/commerce.ts e backend/routes/leads.ts com travas de estado e integridade referencial.",
      items: [
        { label: "Apagar pedido", value: "DELETE /api/commerce/orders/:id (middleware ownerOnly, validação UUID). Verifica existência (404) e posse por user_id." },
        { label: "Proteção financeira", value: "Se status estiver em ['paid', 'fulfilled', 'completed', 'delivered'], devolve HTTP 409 e bloqueia a eliminação." },
        { label: "Integridade FK", value: "Captura erro PostgreSQL 23503 e responde HTTP 409 caso exista um registo financeiro ligado ao pedido." },
        { label: "Stock libertado", value: "Eliminar pedidos ainda não aprovados liberta automaticamente o stock que estava reservado." },
        { label: "Apagar cliente / lead", value: "DELETE /api/leads/:id remove apenas o registo do utilizador autenticado no CRM." }
      ]
    },
    steps: [
      { title: "Verifica o estado do pedido", detail: "Em Catálogo e pedidos, confirma se o pedido ainda está pendente ou cancelado. Pedidos pagos ou entregues não podem ser apagados." },
      { title: "Elimina pedidos de teste ou desistências", detail: "Como titular da conta, usa a opção de apagar no pedido não pago. As unidades reservadas ficam logo disponíveis para outros clientes." },
      { title: "Limpa leads antigos", detail: "Em Leads, abre o contacto que já não queres acompanhar e apaga-o para manter o funil limpo." }
    ],
    note: { title: "Histórico protegido", detail: "O bloqueio HTTP 409 garante que nenhum pagamento liquidado desaparece por engano dos teus relatórios de caixa e stock." },
    keywords: "apagar eliminar delete pedido lead cliente 409 stock reservado pago entregue completed fulfilled financeiro fk 23503"
  },
  {
    id: "seller-team",
    group: "Atendimento e vendas",
    title: "Equipa e tarefas da loja",
    summary: "Partilha a loja com vendedores e responsáveis financeiros, cada um com a sua conta e as suas permissões.",
    icon: UsersRound,
    action: { label: "Abrir Equipa e tarefas", to: "/team" },
    steps: [
      { title: "Associa a loja à empresa", detail: "Como titular, abre Equipa e tarefas e escolhe A minha loja. Em Ativar equipa, seleciona uma empresa existente ou indica o nome para criar uma. Usa Associar loja para que a equipa passe a acompanhar os pedidos do WhatsApp já ligado à loja." },
      { title: "Atribui uma função a cada membro", detail: "Seleciona a empresa na lista Loja. Em Membros, escreve o email confirmado da conta AgentX da pessoa. Escolhe Vendedor ou Responsável financeiro e seleciona Guardar acesso. Para alterar a função, guarda novamente o mesmo email. Usa Remover quando a pessoa deixar a equipa." },
      { title: "Trabalha na mesma fila", detail: "Cada pessoa entra com a sua conta e abre a empresa em Equipa e tarefas. O vendedor cria produtos, atualiza os ficheiros a entregar, cancela pedidos que aguardam pagamento e trata das entregas. O responsável financeiro consulta comprovativos, confere o recebimento no prestador e decide se deve aprovar ou rejeitar. A fila abre o pedido correspondente e mostra as ações de cada função." },
      { title: "Verifica o registo das decisões", detail: "As decisões de pagamento e as ações de pedido registam a conta que as executou. O titular pode consultar o histórico para acompanhar o que aconteceu e a equipa pode confirmar o estado no pedido." }
    ],
    keywords: "equipe equipa loja empresas multiempresa membro convite email confirmado permissões funções vendedor financeiro titular auditoria fila partilhada"
  },
  {
    id: "catalog-campaigns",
    group: "Atendimento e vendas",
    title: "Campanhas do catálogo",
    summary: "Publica ofertas em grupos e identifica as conversas iniciadas pela campanha.",
    icon: Megaphone,
    action: { label: "Abrir Campanhas do catálogo", to: "/seller#campanhas" },
    steps: [
      { title: "Prepara a campanha", detail: "Em Vendedor → Campanhas do catálogo, seleciona Abrir campanhas. Escolhe um produto ativo com stock e adiciona a fotografia da promoção, em JPEG, PNG ou WebP, até 5 MiB." },
      { title: "Revê a publicação", detail: "Escolhe um grupo onde a conta ligada pode escrever. Seleciona Rever publicação para conferir a fotografia, o preço e o stock disponível. As unidades já reservadas ficam fora da disponibilidade apresentada. Depois confirma a publicação imediata ou define uma data." },
      { title: "Gere a fila", detail: "Enquanto a publicação estiver pendente, usa Reagendar ou Cancelar agendamento. Confere o estado antes de enviar outra promoção." },
      { title: "Acompanha o lead", detail: "A publicação inclui um link para conversar em privado. Quando o cliente envia a mensagem por esse link, o AgentX guarda a origem no lead." }
    ],
    keywords: "promoção grupo vendas origem fotografia preço stock whatsapp wa.me campanha"
  },
  {
    id: "digital-file-delivery",
    group: "Atendimento e vendas",
    title: "Downloads privados no AgentX",
    summary: "Usa Entrega de ficheiros quando o cliente precisa de descarregar uma compra na sua conta AgentX.",
    icon: Download,
    action: { label: "Abrir Entrega de ficheiros", to: "/digital-orders" },
    steps: [
      { title: "Prepara o ficheiro", detail: "Seleciona a empresa em Entrega de ficheiros. Se ainda não tiveres uma, abre Configuração → Criar empresa. Em Criar pedido digital, escolhe o ficheiro de até 20 MiB e seleciona Guardar ficheiro privado." },
      { title: "Associa a compra à conta do cliente", detail: "Pede ao cliente o código em As minhas compras → Identificador de comprador. Introduz esse código, o telefone, o montante e a moeda. Confere o identificador do ficheiro preenchido pelo painel e cria o pedido." },
      { title: "Confirma o pagamento", detail: "O cliente abre As minhas compras e envia o texto do comprovativo ou um anexo JPEG, PNG ou PDF de até 5 MiB. O titular ou responsável financeiro revê o pedido e confirma o recebimento junto do prestador." },
      { title: "Descarrega a compra", detail: "Quando a entrega estiver disponível, o cliente pode usar Descarregar ficheiro na sua conta. Guardar confirmação descarrega um registo do pagamento sem valor fiscal." }
    ],
    keywords: "pedidos digitais comprador download segurança ficheiro privado compra recibo confirmação sem valor fiscal"
  },
  {
    id: "seller-notices",
    group: "Operação diária",
    title: "Recuperar avisos e entregas",
    summary: "Consulta o que ficou pendente, volta a tentar um envio seguro e trata os casos que precisam de confirmação.",
    icon: Bell,
    action: { label: "Abrir Equipa e tarefas", to: "/team" },
    steps: [
      { title: "Abre a fila da loja", detail: "Em Equipa e tarefas, seleciona a loja. A fila reúne comprovativos, avisos e entregas que exigem atenção, de acordo com a tua função. Abre a tarefa para consultar o pedido correspondente." },
      { title: "Recupera um aviso por enviar", detail: "Quando o WhatsApp está desligado antes do envio, o servidor tenta novamente. Se a fila mostrar Voltar a tentar, confirma a ligação e o número de destino antes de selecionar essa ação. Para os avisos de comprovativo, o titular pode corrigir o número em Vendedor → Pagamento e avisos.", link: { label: "Ver pagamento e avisos", to: "/seller#seller-payment" } },
      { title: "Confere um envio por confirmar", detail: "Quando o WhatsApp não confirma um aviso, abre o histórico da conversa antes de enviar outra mensagem. Se um aviso de atendimento humano ficar pendente, o titular pode abrir a conversa a partir da tarefa e responder." },
      { title: "Resolve uma entrega", detail: "Na fila, abre Entrega pendente ou Entrega por confirmar. Num pedido pago, usa Tentar entrega quando a ação estiver disponível. Se aparecer Rever entrega, confere a conversa e confirma com o cliente a receção dos itens antes de registar a entrega." }
    ],
    keywords: "recuperação fila intervenção avisos notificações tentativa retry reenviar falha offline erro ambíguo envio por confirmar entrega pendente confirmação"
  },
  {
    id: "groups-schedule",
    group: "Operação diária",
    title: "Gerir grupos",
    summary: "Configura horários, moderação, catálogo e comprovativos para cada grupo do WhatsApp.",
    icon: UsersRound,
    action: { label: "Abrir Grupos", to: "/groups" },
    steps: [
      { title: "Escolhe o grupo", detail: "Com o WhatsApp ligado, abre Grupos e seleciona um dos grupos da conta. Consulta os membros e o estado de escrita. Com o acesso necessário, podes adicionar ou remover participantes, gerir pedidos de entrada e alterar quem pode escrever." },
      { title: "Define horários e boas-vindas", detail: "Ativa as regras do grupo e escreve a mensagem de boas-vindas. Define domínios permitidos, palavras bloqueadas e proteções contra repetições ou excesso de mensagens. Em Horários e moderação, configura os dias, as horas de abertura e fecho e o fuso horário." },
      { title: "Escolhe a ação de cada regra", detail: "Em Ações de moderação e vendas, escolhe Permitir, Avisar, Apagar ou Enviar para revisão. Podes definir ações distintas para imagens, vídeos, ficheiros de áudio, notas de voz, documentos e outros tipos. Personaliza o aviso com {membro}, {motivo} e {grupo}." },
      { title: "Revê as ocorrências", detail: "Consulta o Histórico de avisos e a Fila de revisão. Uma regra de revisão regista a ocorrência para avaliação e mantém a mensagem no grupo. Depois de verificar, seleciona Marcar como revista ou Arquivar." },
      { title: "Ativa vendas e promoções", detail: "Em Vendas neste grupo, permite /loja ou /loja seguido do nome do produto. O catálogo aparece no grupo e o cliente abre a conversa privada para comprar. Usa Agendar promoção para publicar uma oferta do catálogo no grupo.", link: { label: "Ver o guia de campanhas", to: "#catalog-campaigns" } },
      { title: "Recebe comprovativos com o código do pedido", detail: "Como administrador, ativa Comprovativos no grupo para aceitar comprovativos nesse grupo. O cliente envia o comprovativo a partir do número do pedido e inclui um único código AGX no texto ou na legenda do anexo. O responsável financeiro confirma o recebimento no painel.", link: { label: "Ver o guia de comprovativos", to: "#seller-payments" } }
    ],
    note: { title: "Permissões do WhatsApp", detail: "Alterar os acessos, moderar mensagens e gerir participantes exige privilégios no grupo. Confirma a permissão do número ligado e o resultado apresentado pelo WhatsApp." },
    keywords: "anti-link anti-spam antiflood moderação palavra avisos ban fechar abrir administrador promoção campanhas vendas /loja agx revisão imagem áudio vídeo boas-vindas"
  },
  {
    id: "groups-growth",
    group: "Operação diária",
    title: "Grupos: vendas, engajamento e crescimento",
    summary: "Votações, promoções recorrentes, transmissão multi-grupos, @todos silencioso, palavras-chave, sorteios, despedidas, resumo diário e ranking VIP.",
    icon: Megaphone,
    action: { label: "Abrir Grupos", to: "/groups" },
    simpleSummary: "Transforma os teus grupos do WhatsApp numa máquina de comunidade e vendas. Podes lançar votações rápidas, programar promoções que se repetem nos dias certos, mandar um aviso para vários grupos de uma vez com calma (para evitar bloqueios), chamar @todos sem poluir o chat, responder automaticamente a palavras-chave, fazer sorteios justos, despedir quem sai, receber um resumo diário no teu WhatsApp privado e premiar os membros VIP mais ativos.",
    technicalDetails: {
      summary: "Suite completa em backend/routes/groups.ts e backend/services/groupGrowth.ts com fuso horário Africa/Maputo, cooldowns e proteção contra spam.",
      items: [
        { label: "Votações (Polls)", value: "POST /api/whatsapp/groups/:jid/polls — pergunta (1–255 chars), 2 a 12 opções únicas (1–100 chars), selectableCount de 1 até opções.length (escolha única ou múltipla)." },
        { label: "Promoções recorrentes", value: "GET/POST/DELETE /:jid/scheduled-promotions na tabela scheduled_messages com repeat_weekdays (47_recurring_group_promotions.sql) e fuso Africa/Maputo." },
        { label: "Transmissão multi-grupos", value: "POST /broadcast — verifica permissões por grupo antes de enviar e aplica atraso seguro entre 2s e 10s entre cada envio." },
        { label: "@todos silencioso", value: "Restrito a administradores, com cooldown de 10 minutos (TAG_ALL_COOLDOWN_MS = 600_000 ms) guardado em group_growth_settings." },
        { label: "Palavras-chave", value: "Tabela group_keyword_rules; responde no grupo ou em privado (DM) com cooldown de 30s (KEYWORD_COOLDOWN_MS = 30_000 ms)." },
        { label: "Sorteios rápidos", value: "pickRaffleWinners() usa crypto.randomInt (CSPRNG) sem enviesamento; permite pré-visualizar e anunciar com @menção dos vencedores." },
        { label: "Despedida, resumo e VIP", value: "Despedida automática via goodbyeGroupParticipants() com {user}; resumo diário privado via processDailyGroupSummaries() (group_daily_counters, agentx_group_events, orders); ranking VIP em group_member_stats." }
      ]
    },
    steps: [
      { title: "Cria votações para decidir com o grupo", detail: "Escolhe uma pergunta e de 2 a 12 opções. Podes permitir apenas uma escolha ou várias em simultâneo." },
      { title: "Programa promoções que se repetem", detail: "Define a mensagem, a hora de Maputo e os dias da semana em repeat_weekdays. O agendador trata de publicar automaticamente." },
      { title: "Envia transmissões com segurança", detail: "Usa a transmissão multi-grupos para comunicar novidades a vários grupos ao mesmo tempo, com pausa automática entre 2 e 10 segundos para proteger o teu número." },
      { title: "Usa @todos, palavras-chave e sorteios", detail: "Chama todos os membros quando houver aviso importante (limite de 1 vez a cada 10 minutos), configura gatilhos que respondem no grupo ou no privado e faz sorteios justos com menção direta aos vencedores." },
      { title: "Acompanha despedidas, resumo diário e VIPs", detail: "Personaliza a mensagem de saída com {user}, ativa o resumo diário enviado ao teu WhatsApp privado e consulta o ranking dos membros mais ativos." },
      { title: "Ferramentas Pro de gestão", detail: "Exporta a lista de membros em CSV, consulta o relatório de 7 dias, usa boas-vindas em privado, anti-spam e menções reais (@todos / @números com JIDs normalizados) diretamente no painel de grupos." }
    ],
    note: { title: "Regras de proteção contra bloqueios", detail: "Os intervalos de 2–10 s nas transmissões (2.5 s por defeito no painel Pro), 10 min no @todos e 30 s nas palavras-chave existem para manter os grupos saudáveis e reduzir o risco de restrições no WhatsApp." },
    keywords: "polls votação enquete promoção recorrente repeat_weekdays broadcast transmissão todos tag-all menções @números csv relatório 7 dias anti-spam boas-vindas privado palavra-chave dm sorteio crypto.randomInt despedida resumo diário vip maputo"
  },
  {
    id: "schedule-messages",
    group: "Operação diária",
    title: "Agendar mensagens e Status",
    summary: "Guarda o envio na Agenda e acompanha o estado em vez de depender de uma aba aberta.",
    icon: Clock,
    action: { label: "Abrir Mensagens e publicações", to: "/schedule" },
    steps: [
      { title: "Escolhe o destino", detail: "Abre Mensagens e publicações e seleciona Novo Agendamento. Escolhe um contacto, um grupo autorizado ou o Status do WhatsApp." },
      { title: "Confere conteúdo e data", detail: "Preenche o texto ou escolhe um anexo aceite para o destino. Para Status, podes enviar vídeos até 50 MB: o servidor comprime automaticamente para 720p H.264 e divide em partes de 30s (até 4 partes) via ffmpeg. A pré-visualização ajusta a imagem sem cortes." },
      { title: "Consulta a Agenda e gere envios", detail: "Depois de guardar, acompanha na Agenda com miniaturas, badge de duração/partes, atalhos rápidos de hora/legenda, aba Falhados e botão Duplicar. Envios manuais para grupos e contactos não são travados pelo pacing de campanhas frias." }
    ],
    note: { title: "Armazenamento limpo no VPS", detail: "Os anexos agendados são carregados via /api/media/upload para o disco do VPS e apagados automaticamente após o envio (sent), evitando encher a memória do servidor." },
    keywords: "status stories post vídeo 50mb ffmpeg 30s partes falhados duplicar miniatura upload vps limpeza automática data programar recorrência maputo"
  },
  {
    id: "appointments-system",
    group: "Operação diária",
    title: "Agendamentos guiados + Google Calendar",
    summary: "Marca consultas pelo WhatsApp mesmo sem chave de IA e sincroniza automaticamente com o teu Google Calendar.",
    icon: CalendarCheck,
    action: { label: "Abrir Marcações e lembretes", to: "/appointments" },
    simpleSummary: "Os clientes conseguem marcar, remarcar ou cancelar diretamente pelo WhatsApp escolhendo números (1, 2, 3...) — funciona mesmo que não tenhas chave Gemini configurada. Se só tiveres um profissional, salta logo essa pergunta; se tiveres dois ou mais, pergunta com quem querem marcar. Quando o WhatsApp não revela o número real do cliente, o AgentX pede o telefone de Moçambique (ex.: 84 123 4567) e guarda tudo direitinho no painel e no teu Google Calendar.",
    technicalDetails: {
      summary: "Máquina de estados determinística em backend/services/guidedAppointments.ts + OAuth 2.0 REST v3 em backend/services/googleCalendar.ts.",
      items: [
        { label: "Zero IA obrigatória", value: "Passos: choose_service → choose_professional → choose_slot → ask_phone → ask_name (e reminder_action / reschedule_slot)." },
        { label: "Profissionais", value: "Consulta tabela professionals; só entra em choose_professional quando existem 2+ profissionais ativos (com opção «Primeiro disponível»)." },
        { label: "JIDs @lid e telefone MZ", value: "Quando o remetente vem como @lid, entra em ask_phone e normaliza ^8[2-7]\\d{7}$ para 258... via readContactPhone()." },
        { label: "Google Calendar OAuth", value: "GET /api/integrations/google-calendar/status, GET /connect, GET /callback, DELETE /api/integrations/google-calendar; sync não bloqueante via syncAppointmentToGoogleCalendar()." },
        { label: "Migração e conformidade", value: "45_google_calendar_integration.sql (google_calendar_connections com RLS + appointments.google_event_id). Páginas públicas /privacy e /terms preparadas para Google Limited Use." }
      ]
    },
    steps: [
      { title: "Define o que pode ser marcado", detail: "Cria um serviço ativo em Serviços & Preços, com duração e preço. Regista os profissionais e os períodos de atendimento, incluindo dias de descanso ou pausas.", link: { label: "Abrir Serviços & Preços", to: "/appointments?tab=services" } },
      { title: "Agenda o atendimento", detail: "Em Agenda & Horários, cria a marcação com cliente, contacto, serviço, data e hora. Partilha o endereço em Link de Agendamento para o cliente escolher um horário livre.", link: { label: "Abrir Link de Agendamento", to: "/appointments?tab=share" } },
      { title: "Remarca ou cancela pelo link privado", detail: "Depois de marcar pelo link público, o cliente guarda o endereço privado Gerir marcação. Nesse ecrã, usa Remarcar para escolher um novo horário livre ou Cancelar marcação. A equipa vê o novo estado em Agenda & Horários." },
      { title: "Acompanha os lembretes e respostas 1 / 2 / 3", detail: "Com um número de cliente válido e o WhatsApp ligado, consulta no painel os lembretes de 24 h e 2 h ou envia um aviso manual. Quando o cliente responde 1 (confirmar), 2 (remarcar) ou 3 (cancelar), o sistema atualiza a marcação automaticamente — mesmo após restart do servidor ou sem contact_id ligado (fallback na BD).", link: { label: "Consultar lembretes", to: "/appointments?tab=reminders" } },
      { title: "Vista de 7 dias e exportação CSV", detail: "Em Agenda & Horários, alterna entre Dia e Próx. 7 dias para ver a semana inteira e usa Exportar CSV para descarregar as marcações visíveis. Os rótulos adaptam-se ao modo (ex.: Reservas de mesa em Restaurante, pacientes em Clínica) com datas em DD/MM/YYYY." }
    ],
    keywords: "clínica salão saúde restaurante reservas mesa pacientes consultas horários atendimento 7 dias csv público link privado remarcar reagendar cancelar lembrete 24h 2h confirmar 1 2 3"
  },
  {
    id: "automations-menus",
    group: "Operação diária",
    title: "Menus e automações dinâmicas por nicho",
    summary: "Muda o tipo de negócio e o AgentX ajusta automaticamente os menus, as automações e limpa sessões antigas.",
    icon: Workflow,
    action: { label: "Abrir Automações", to: "/automations" },
    simpleSummary: "Quando dizes ao AgentX que tipo de negócio tens — loja, restaurante, clínica, serviços ou geral — ele prepara logo um menu e automações pensados para ti. Se mais tarde mudares de nicho, o sistema atualiza tudo sozinho, apaga conversas de menu antigas para ninguém ficar preso num menu velho e garante que o bot nunca envia mensagens em branco.",
    technicalDetails: {
      summary: "Sincronização automática em backend/services/nicheFlows.ts acionada ao atualizar o perfil em backend/routes/company.ts e menus em backend/routes/menus.ts.",
      items: [
        { label: "Nichos suportados", value: "retail, restaurant, clinic, services e general (templates em shared/smartMenuTemplates.ts)." },
        { label: "Provisionamento", value: "provisionStarterFlowForNiche(userId, canonicalType) sincroniza smart_menus e automations (desativando automações órfãs que apontem para menus inexistentes)." },
        { label: "Limpeza de estado", value: "clearUserMenuStates(userId) limpa tanto menuStateCache (em memória) como a tabela smart_menu_states na base." },
        { label: "Guarda de mensagens vazias", value: "automationManager.ts (opções de menu e automações sem texto) e whatsappManager.ts ignoram envios em branco e registam aviso no log." }
      ]
    },
    steps: [
      { title: "Escolhe palavras para o gatilho", detail: "Em Automações, prepara uma resposta para quando o cliente escrever uma palavra como catálogo ou horário. Confere se a regra deve corresponder ao texto completo ou apenas a uma parte." },
      { title: "Hub unificado e atalhos manuais", detail: "Automações e Menu Inteligente partilham o mesmo hub com abas claras (Gatilhos e Menus Numéricos). Em Respostas Rápidas podes criar atalhos manuais com + Nova resposta rápida, e em Modelos os packs recomendados para o teu modo aparecem primeiro com pesquisa e filtros." },
      { title: "Testa a regra", detail: "Envia uma mensagem a partir de outro número e confirma na conversa se o gatilho certo disparou. Ajusta as palavras que provocarem respostas fora de contexto." }
    ],
    keywords: "gatilhos filtro atalhos menu inteligente automação hub unificado modelos packs respostas rápidas manual bot pt-mz"
  },
  {
    id: "whatsapp-commands",
    group: "Operação diária",
    title: "Comandos pelo WhatsApp",
    summary: "Consulta pedidos, leads e agenda enviando comandos do teu WhatsApp para o número ligado ao AgentX.",
    icon: Terminal,
    action: { label: "Autorizar números no perfil", to: whatsappCommandsSettingsPath },
    steps: [
      { title: "Autoriza o teu número", detail: "Em Configurações → Meu Perfil → Comandos e avisos pelo WhatsApp, preenche Número WhatsApp do administrador com indicativo do país. Usa Números adicionais autorizados para acrescentar outros números, separados por vírgula. Guarda as alterações." },
      { title: "Envia um comando à empresa", detail: "No WhatsApp de um número autorizado, abre uma conversa individual com o número ligado ao AgentX. Com a ligação ativa, envia /agentx para veres os comandos. A resposta chega nessa conversa." },
      { title: "Indica o número do cliente", detail: "Nos comandos de pausa, retoma ou agendamento, substitui o número do exemplo pelo número do cliente com indicativo do país." },
      { title: "Usa a conversa contigo mesmo", detail: "Também podes enviar um comando novo no chat contigo mesmo a partir do próprio número ligado." },
      { title: "Ativa o aviso de nova mensagem", detail: "Em Agente IA ou Mensagens e publicações, abre o cartão Comandos e avisos pelo WhatsApp e ativa Avisar no número ligado quando um cliente escrever. O AgentX envia até um aviso por contacto a cada 30 minutos.", link: { label: "Abrir os avisos em Agente IA", to: "/agent" } }
    ],
    note: { title: "Autorizações no painel e no WhatsApp", detail: "Para enviar comandos pelo WhatsApp, autoriza o número no perfil. Para rever pagamentos no painel, atribui a função de responsável financeiro em Equipa e tarefas." },
    commands: whatsappCommandExamples,
    keywords: "comando dono operador administrador gerente autorização número separado chat privado status agendar-status"
  },
  {
    id: "knowledge-evolution",
    group: "Atendimento e vendas",
    title: "Base de Conhecimento e Evolução IA",
    summary: "Ensina FAQs, políticas e regras do teu negócio com pesquisa semântica versionada e aprova melhorias sugeridas pela IA.",
    icon: Sparkles,
    action: { label: "Abrir Base & Evolução IA", to: "/agent" },
    steps: [
      { title: "Adiciona uma FAQ ou documento", detail: "Em Agente IA → separador Base & Evolução IA, escreve um título, escolhe o tipo (FAQ, Política, Documento ou Catálogo) e cola o conteúdo. Clica em Guardar e indexar." },
      { title: "Testa a pesquisa semântica", detail: "Em Testar pesquisa semântica, faz uma pergunta com outras palavras (ex.: «quanto custa entregar?»). O sistema mostra o bloco encontrado e a percentagem de relevância. Pesquisas de teste ficam registadas como humanas e não poluem as métricas da IA." },
      { title: "Revisa as métricas", detail: "Acompanha Buscas totais, Sem resposta (0 hits), Quase-acerto (IA) (score entre 0.30 e 0.40 apenas em pesquisas da IA) e Propostas pendentes." },
      { title: "Executa e aprova o Flywheel", detail: "Clica em Executar avaliação para analisar os últimos turnos de conversa. Quando uma resposta precisa de melhoria, a IA gera uma proposta curta sem PII. Nada é aplicado automaticamente: revê e clica em Aprovar ou Rejeitar." }
    ],
    simpleSummary: "Base de dados de respostas versionada e isolada por organização, usando a chave Gemini configurada em Agente IA ou no servidor.",
    technicalDetails: {
      summary: "Arquitetura RAG e Flywheel (migração 61)",
      items: [
        { label: "Modelo de embeddings", value: "gemini-embedding-001 (768 dimensões, filtragem sempre pelo mesmo modelo)" },
        { label: "Limiar de relevância", value: "0.40 (near-miss entre 0.30 e 0.40 apenas para author_kind = 'ai')" },
        { label: "Versionamento", value: "Por fonte (ai_kbv_uma_ativa_por_fonte): desativa a versão antiga antes de ativar a nova" },
        { label: "Rotas da API", value: "/api/knowledge/sources, /api/knowledge/search, /api/ai/evolution, /api/ai/flywheel/*" },
        { label: "Isolamento", value: "Validado por organization_id com npx tsx tests/sonda-isolamento.ts" }
      ]
    },
    note: { title: "Reindexar após alterar conteúdo", detail: "Sempre que editares uma FAQ ou adicionares a chave Gemini depois, clica em Reindexar na fonte para gerar os novos vetores." },
    keywords: "rag faq conhecimento embeddings gemini-embedding-001 pesquisa semântica flywheel propostas evolução versão reindexar"
  },
  {
    id: "handoff-safety-gates",
    group: "Atendimento e vendas",
    title: "Transferência automática (G1–G4)",
    summary: "Quatro portas de segurança que pausam a IA e encaminham a conversa para a equipa humana em situações críticas.",
    icon: ShieldAlert,
    action: { label: "Ver transferências em Agente IA", to: "/agent" },
    steps: [
      { title: "G1 · Pedido explícito de humano", detail: "Quando o cliente escreve «quero falar com um humano», «atendente», «pessoa real» ou «gerente», a IA pausa imediatamente." },
      { title: "G2 · Sentimento negativo grave", detail: "Deteta frases de irritação extrema, reclamações severas ou acusações para evitar que o bot agrave a situação." },
      { title: "G3 · Baixa confiança ou incerteza", detail: "Aciona quando a confiança medida fica abaixo do limiar ou a resposta contém marcadores de incerteza. Valores não medidos (null) nunca são tratados como 0." },
      { title: "G4 · Termos legais ou INAE", detail: "Palavras como advogado, tribunal, polícia, INAE, reclamação formal ou processo disparam escalada imediata." }
    ],
    note: { title: "Sem eventos duplicados", detail: "Uma janela de idempotência de 5 segundos evita duplicar o mesmo registo em ai_handoff_events. Consulta os eventos recentes em Agente IA → Base & Evolução IA." },
    keywords: "handoff transferência humano g1 g2 g3 g4 inae polícia reclamação pausa segurança"
  },
  {
    id: "message-debounce",
    group: "Operação diária",
    title: "Agrupamento de rajadas (debounce)",
    summary: "Junta várias mensagens rápidas seguidas do mesmo cliente numa única resposta inteligente da IA.",
    icon: Clock,
    action: { label: "Abrir Mensagens", to: "/messages" },
    steps: [
      { title: "Como funciona", detail: "Se um cliente enviar «oi», «tudo bem?», «tem iPhone 11?» e «quanto?» com menos de 2,8 segundos entre si, o AgentX aguarda o fim da rajada, junta tudo numa única mensagem e envia apenas 1 resposta (1 chamada ao Gemini)." },
      { title: "Limites de segurança", detail: "O tempo de espera é de 2,8 s após a última mensagem, com teto máximo de 8 s desde a primeira e disparo imediato ao atingir 10 mensagens." },
      { title: "Exceções imediatas", detail: "O agrupamento não se aplica a comandos de administrador (/musica, /video), mensagens enviadas por ti (fromMe), grupos, cliques em botões nem pedidos de saída (PARAR/STOP)." }
    ],
    note: { title: "Cancelamento automático", detail: "Se o cliente enviar PARAR/STOP ou a sessão do WhatsApp for desligada, qualquer rajada pendente é cancelada de imediato." },
    keywords: "debounce rajada burst coalescing mensagens seguidas gemini economia tokens timer"
  },
  {
    id: "optout-pacing-radar",
    group: "Operação diária",
    title: "Opt-out, anti-ban e Radar de Leads",
    summary: "Protege o teu número de WhatsApp com bloqueio automático de opt-out, ritmo anti-ban e alertas de leads frios.",
    icon: Activity,
    action: { label: "Abrir Início (Radar)", to: "/dashboard" },
    steps: [
      { title: "Opt-out imediato e suave", detail: "Pedidos diretos como PARAR/STOP marcam o contacto como bloqueado para disparos, pausam a IA, cancelam rajadas pendentes e respondem com confirmação. Pedidos suaves pausam o bot para revisão humana." },
      { title: "Pacing anti-ban", detail: "Envios proativos e agendados respeitam janela horária, teto diário, aquecimento e deteção de mensagens duplicadas. Quando retidos, são reagendados em vez de marcados como falha." },
      { title: "Radar de Leads Frios", detail: "No Início, o cartão Radar de Leads Frios destaca oportunidades Críticas, Em Risco, Em Voo e Sem próximo passo. Na vista de Leads, marcar um negócio como perdido pede um motivo obrigatório." }
    ],
    keywords: "opt-out parar stop anti-ban pacing aquecimento spinning radar leads frios perdido"
  },
  {
    id: "pos-smart-stock",
    group: "Atendimento e vendas",
    title: "PDV / Balcão e Stock Inteligente",
    summary: "Regista vendas presenciais no balcão com baixa automática de stock, alertas de rutura e histórico completo de movimentos.",
    icon: ShoppingBag,
    action: { label: "Abrir PDV / Balcão", to: "/pos" },
    steps: [
      { title: "Ativa o Add-on PDV (ou plano Enterprise)", detail: "O PDV / Balcão está disponível como add-on comercial (pos_module, 390 MT/mês) em Planos ou já incluído no plano Enterprise. Contas de administrador têm acesso imediato.", link: { label: "Ver planos e add-ons", to: "/plans" } },
      { title: "Configura as regras de stock no catálogo", detail: "Em Pedidos e catálogo → Catálogo de Produtos, abre o painel Stock Inteligente para definir SKU / Código, Stock mínimo (para alertas), Custo unitário (MT) e a opção Controlar stock deste produto. Quando desativada, o produto pode ser vendido sem limite de unidades." },
      { title: "Regista uma venda no balcão", detail: "Abre PDV / Balcão (/pos), pesquisa o produto por nome, SKU ou categoria, toca no cartão, escolhe a quantidade e o método de pagamento (Dinheiro, M-Pesa, e-Mola, Cartão ou Transferência). Opcionalmente escreve uma nota e clica em Registar Venda (Pago)." },
      { title: "Confirmação e atualização de stock", detail: "Logo após registar, aparece o número do pedido (ex.: PDV-XXXX), o total pago e o stock atualizado (antes → depois). A grelha e o histórico recente atualizam na hora." },
      { title: "Funções Pro de balcão", detail: "Usa a calculadora de troco, descontos em MT ou %, filtros por categoria, vendas em espera (localStorage), pagamento dividido (split payment), atalhos de teclado (F2, F4, F8, Esc) e abertura automática do talão térmico PDF. O fecho de caixa está adaptado para telemóvel." },
      { title: "Funciona mesmo offline", detail: "O catálogo fica em cache local (agentx_pos_products_cache). Sem internet, as vendas ficam guardadas numa fila segura (agentx_pos_offline_queue) e sincronizam automaticamente quando a ligação volta — com um botão discreto Sincronizar (N) apenas quando há vendas pendentes." },
      { title: "Reposições, quebras e histórico", detail: "No painel Stock Inteligente em /orders?tab=products, clica em Repor / Ajustar Stock para registar entradas (+), devoluções (+), quebras/perdas (-) ou ajustes (+/-). Usa Histórico para filtrar os movimentos por produto." }
    ],
    simpleSummary: "Vendas de balcão e WhatsApp abatem do mesmo stock automaticamente, evitando vender produtos esgotados.",
    technicalDetails: {
      summary: "Arquitetura técnica (migrações 62 e 64)",
      items: [
        { label: "Endpoints PDV", value: "POST /api/pos/sales e GET /api/pos/sales (protegidos por requireFeature('pos'))" },
        { label: "Endpoints Stock", value: "GET /api/stock/summary, GET/POST /api/stock/movements e PUT /api/commerce/products/:id" },
        { label: "Previsão de rutura", value: "Calcula 'dura ~X dias' com base nas saídas (whatsapp_sale + pos_sale) dos últimos 30 dias" },
        { label: "Valor imobilizado", value: "Soma de max(stock, 0) × unit_cost de todos os produtos ativos monitorizados" },
        { label: "Add-on no catálogo", value: "public.addon_catalog (id = 'pos_module', feature_key = 'pos', 390 MT/mês)" }
      ]
    },
    note: { title: "Segurança de stock", detail: "Quando 'Controlar stock' está ativo e a quantidade chega a 0, o PDV bloqueia a venda automaticamente para evitar stock negativo." },
    keywords: "pdv pos balcão loja física stock inteligente rutura mínimo sku custo reposição quebra ajuste movimento"
  },
  {
    id: "digital-receipts",
    group: "Atendimento e vendas",
    title: "Recibos Digitais em PDF (A4 e 80mm)",
    summary: "Emite recibos profissionais com a logo da tua empresa, NUIT opcional, localização e envio direto no WhatsApp.",
    icon: FileText,
    action: { label: "Configurar logo e NUIT", to: "/settings?tab=company" },
    steps: [
      { title: "Configura os dados da empresa", detail: "Em Configurações → Dados da Empresa, encontra o cartão Recibos Digitais PDF. Carrega a logo da empresa (PNG, JPEG ou WebP até 3 MB), preenche o Telefone, Localização / Endereço e, se aplicável, o NUIT, Email institucional e Rodapé personalizado. Guarda as alterações." },
      { title: "Modo institucional vs. simples", detail: "Se preencheres o NUIT e a localização, o recibo sai em formato institucional completo. Se deixares o NUIT em branco, o recibo é emitido em formato simples e limpo automaticamente." },
      { title: "Imprime ou descarrega no PDV", detail: "Depois de registar uma venda em /pos, clica em Recibo PDF (formato A4 executivo para empresas/clínicas) ou Talão 80mm (ideal para impressoras térmicas de balcão). Também podes abrir o recibo a partir do histórico de vendas recentes." },
      { title: "Envia pelo WhatsApp", detail: "Clica no botão WhatsApp para enviar o ficheiro PDF (recibo-AGX-XXXX.pdf) diretamente para o número do cliente. Nas vendas pelo WhatsApp, o recibo PDF é enviado automaticamente assim que o pagamento é aprovado." }
    ],
    simpleSummary: "Recibos gerados instantaneamente no servidor (sem dependências pesadas), com logo própria, selo PAGO/PENDENTE e formato A4 ou térmico 80mm.",
    technicalDetails: {
      summary: "Endpoints e dicas de impressão térmica",
      items: [
        { label: "Gerar / baixar PDF", value: "GET /api/receipts/:orderId/pdf?format=a4|thermal" },
        { label: "Enviar por WhatsApp", value: "POST /api/receipts/:orderId/send (body: { phone?, format? })" },
        { label: "Upload de logo", value: "POST /api/company/logo (guardado em company_profile.settings.logo_url)" },
        { label: "Impressoras térmicas 80mm", value: "Ao imprimir o PDF, seleciona tamanho 80mm, escala 100% e sem margens" },
        { label: "Impressoras Bluetooth/58mm", value: "Em Android sem suporte nativo a PDF, usa um app ponte como RawBT" }
      ]
    },
    note: { title: "Envio automático não bloqueante", detail: "Se o WhatsApp estiver temporariamente offline no momento em que aprovas um pagamento, a aprovação do pedido continua normalmente e podes reenviar o recibo depois." },
    keywords: "recibo pdf fatura talão 80mm impressora térmica logo nuit localização whatsapp comprovativo a4"
  },
  {
    id: "scheduled-niche-reports",
    group: "Operação diária",
    title: "Relatórios automáticos por nicho",
    summary: "Recebe resumos diários, semanais e mensais diretamente no teu WhatsApp, adaptados ao teu tipo de negócio.",
    icon: BarChart3,
    action: { label: "Configurar relatórios", to: "/settings?tab=reports" },
    steps: [
      { title: "Abre a aba Relatórios", detail: "Em Configurações → Relatórios, ativa o envio automático e escolhe o formato do teu negócio: Loja & Comércio, Restaurante & Takeaway, Clínica & Saúde, Serviços ou Geral." },
      { title: "Define destinatário e horário", detail: "Indica o número de WhatsApp destinatário (com indicativo do país, ex.: 258841234567) e escolhe a hora e minuto exatos de envio no fuso horário Africa/Maputo (ex.: 20:00)." },
      { title: "Escolhe as frequências e blocos", detail: "Ativa Relatório Diário, Semanal (escolhendo o dia da semana) e/ou Mensal (dia 1 a 28). Marca se queres incluir alertas de stock inteligente/rutura e a divisão WhatsApp vs. Balcão / PDV." },
      { title: "Pré-visualiza e testa", detail: "Clica em Pré-visualizar para ver o texto exato no estilo balão do WhatsApp antes de enviar. Usa Enviar Agora para testar o recebimento real e acompanha o resultado na lista Últimos envios." }
    ],
    simpleSummary: "Cada nicho destaca os números que realmente importam: faturação, ticket médio, comparação % vs. período anterior, Top 5, métodos de pagamento, horários de pico ou marcações.",
    technicalDetails: {
      summary: "Endpoints e agendador (migração 63)",
      items: [
        { label: "Configuração", value: "GET /api/reports/settings e PUT /api/reports/settings" },
        { label: "Pré-visualização", value: "GET /api/reports/preview?type=daily|weekly|monthly" },
        { label: "Envio manual e logs", value: "POST /api/reports/send-now e GET /api/reports/logs" },
        { label: "Agendador", value: "Verifica a cada 60 s com Intl.DateTimeFormat no fuso configurado (independente de UTC)" },
        { label: "Proteção de plano", value: "Pausa automaticamente se o plano pago expirar; retoma após renovação" }
      ]
    },
    note: { title: "Sem duplicações", detail: "O agendador regista last_daily_sent_at, last_weekly_sent_at e last_monthly_sent_at para garantir que cada relatório só sai uma vez por período." },
    keywords: "relatório automático diário semanal mensal whatsapp nicho faturação stock pico métricas maputo"
  },
  {
    id: "security-plans-expiry",
    group: "Operação diária",
    title: "Expiração de planos, emails e privacidade",
    summary: "Como funcionam os avisos de expiração, proteção automática de recursos pagos, confirmação de email e limpeza de contactos.",
    icon: ShieldCheck,
    action: { label: "Abrir Planos", to: "/plans" },
    steps: [
      { title: "Avisos automáticos de expiração", detail: "Diariamente às 09:00 (hora de Maputo), o AgentX envia um email profissional (com a logo oficial) aos clientes pagos cujo plano expira em 7 dias, 3 dias, 1 dia, hoje ou expirou ontem. O administrador também recebe um resumo diário no WhatsApp." },
      { title: "Proteção sem perda de dados", detail: "Quando um plano expira, as rotas protegidas devolvem erro de plano expirado e os agendadores (posts, grupos, cobranças recorrentes e relatórios) pausam automaticamente sem apagar nenhum dado. Ao renovar, tudo volta a funcionar." },
      { title: "Confirmação de email e recuperação", detail: "Novas contas recebem email de confirmação pelo domínio próprio agentx.kazix.site antes de iniciar sessão. No /login, o botão Esqueceste-te? envia um link seguro de redefinição para /reset-password." },
      { title: "Mensagens temporárias sem aviso 'i'", detail: "O AgentX guarda automaticamente o tempo de mensagens temporárias (ephemeralExpiration) da conversa e reenvia-o nas respostas do bot para evitar o aviso de 'versão antiga' no WhatsApp." },
      { title: "Contactos apenas de conversas ativas", detail: "Ao ligar um WhatsApp, o sistema sincroniza mensagens e apenas contactos que já têm conversa ativa (nunca a agenda inteira). Em /contacts, usa o botão Limpar sem conversa para remover excessos antigos, mantendo os contactos com lead." },
      { title: "Cabeçalhos de segurança e rate limit", detail: "O servidor aplica cabeçalhos HTTP de segurança e limites de pedidos (rate limiting) nas rotas públicas de encomendas/rastreio e no chat/upload do Copiloto IA para evitar abuso." },
      { title: "Sessões WhatsApp e produtos digitais no VPS", detail: "As sessões Baileys são guardadas no volume Docker local (./whatsapp_sessions_data) com backup diário automático às 03:15 UTC (retenção de 7 dias), aliviando a RAM e o Disk IO do Supabase. Os ficheiros de produtos digitais ficam em ./uploads/digital_products e são removidos ao apagar ou substituir o produto." }
    ],
    note: { title: "Alertas de desconexão do WhatsApp", detail: "Em caso de queda inesperada (logout no telemóvel, sessão substituída ou fim das tentativas de reconexão), o AgentX envia um alerta imediato por email (com cooldown de 6 h por incidente). Reset manual pelo painel não dispara alarme falso." },
    keywords: "expiração plano aviso email resend senha recuperação reset-password privacidade contactos limpar temporárias ephemeral segurança headers rate limit backup sessões vps docker"
  },
  {
    id: "agentx-pages-pro",
    group: "Atendimento e vendas",
    title: "AgentX Pages (Loja Online & QR Code)",
    summary: "Cria a tua loja pública e páginas de venda por produto com mini-checkout no WhatsApp, pré-visualização ao vivo e QR Code.",
    icon: Globe,
    action: { label: "Abrir AgentX Pages", to: "/pages" },
    steps: [
      { title: "Escolhe template, cores e capa", detail: "Em AgentX Pages (/pages), escolhe Loja (grelha), Oferta (destaque) ou Menu (lista por categoria), personaliza a cor principal, envia a logo e, se quiseres, adiciona imagem de capa, horário (Aberto agora / Fechado em Africa/Maputo) e redes sociais." },
      { title: "Pré-visualiza antes de publicar", detail: "Usa o painel Pré-visualização ao vivo (Telemóvel / Desktop) ou clica em Pré-visualizar (/pages/preview) para rever a loja e clicar nos produtos em modo rascunho." },
      { title: "Publica, gera QR imprimível e carrega capa", detail: "Clica em Publicar Loja Agora para ativar /loja/<slug>. Faz upload direto da capa, imprime o cartão QR Code para o balcão e partilha o link com um clique." },
      { title: "Carrinho persistente, rastreio e métricas", detail: "Os clientes mantêm o carrinho mesmo ao recarregar a página, podem ordenar/partilhar produtos e acompanhar o estado do pedido em /api/public/pages/:slug/orders/:orderNumber. Os pedidos chegam ao WhatsApp e ficam em /orders com alerta não bloqueante ao vendedor." }
    ],
    technicalDetails: {
      summary: "Migrações 65_agentx_pages.sql e 67_agentx_pages_pro.sql",
      items: [
        { label: "Tabelas", value: "store_pages, product_pages e store_page_events (com RLS por user_id)" },
        { label: "Rotas", value: "/api/pages/settings, /api/pages/products, /api/pages/preview, /api/pages/metrics e /api/public/pages/*" },
        { label: "Open Graph", value: "Injeção server-side em server.ts de og:title, og:description e og:image para /loja/:slug" },
        { label: "Add-on", value: "agentx_pages (390 MT/mês) ou plano Enterprise" }
      ]
    },
    keywords: "loja online pages landing page qr code mini-checkout checkout capa horários redes sociais open graph métricas rascunho publicar"
  },
  {
    id: "voice-transcription-reactions",
    group: "Atendimento e vendas",
    title: "Transcrição automática de áudios e reações",
    summary: "O AgentX ouve notas de voz no WhatsApp com Gemini, reage automaticamente à mídia recebida e responde com o contexto real.",
    icon: Mic,
    action: { label: "Abrir Conversas", to: "/messages" },
    steps: [
      { title: "Reação imediata de confirmação", detail: "Ao receber uma mensagem privada com mídia, o AgentX reage logo com 🎧 em áudios ou 👀 em fotos, vídeos e documentos para o cliente saber que foi recebida." },
      { title: "Transcrição automática em português", detail: "As notas de voz (.ogg) ficam guardadas em /uploads para ouvires no painel e são transcritas automaticamente com gemini-3.5-flash-lite (fallback gemini-flash-latest). O texto vai para o agente, automações, vendas e opt-out." },
      { title: "Fallback natural em caso de erro", detail: "Se o áudio estiver silencioso ou não for possível transcrever, o bot responde de forma natural pedindo para escrever ou enviar outro áudio mais perto do microfone." }
    ],
    keywords: "áudio transcrição voz nota de voz gemini-3.5-flash-lite reação emoji 🎧 👀"
  },
  {
    id: "admin-addons-idle-timeout",
    group: "Operação diária",
    title: "Catálogo de add-ons e sessão por inatividade",
    summary: "Gere preços de add-ons e toggles por cliente em /admin/plans e protege computadores partilhados com logout automático.",
    icon: ShieldCheck,
    action: { label: "Abrir Gestão de Planos", to: "/admin/plans" },
    steps: [
      { title: "Edita preços no Catálogo de add-ons", detail: "Em /admin/plans → Catálogo de add-ons, altera nome, descrição, preço mensal (MT), ordem e estado ativo de pos_module, agentx_pages e restantes add-ons sem tocar no SQL." },
      { title: "Ativa PDV ou Pages por cliente", detail: "Na aba Contas & add-ons, usa os toggles PDV / Balcão e AgentX Pages em cada cartão de conta para ativar/desativar via feature_overrides." },
      { title: "Logout automático por inatividade", detail: "O IdleSessionGuard encerra a sessão após 4 horas sem atividade (utilizadores normais) ou 60 minutos (admin/superadmin), mostrando um aviso de 60 segundos com botão Continuar sessão." }
    ],
    keywords: "admin catálogo add-ons toggle pdv pages feature_overrides inatividade timeout logout segurança"
  },
  {
    id: "barcode-and-deliveries",
    group: "Atendimento e vendas",
    title: "Código de barras, Entregas e Filtros",
    summary: "Lê códigos de barras pela câmara do telemóvel ou leitor USB, acompanha entregas com entregador e filtra pedidos por entregar.",
    icon: Package,
    action: { label: "Abrir Pedidos e catálogo", to: "/orders" },
    steps: [
      { title: "Registo rápido por código de barras", detail: "Em /orders, usa o fluxo dedicado Por código de barras (escondido automaticamente em Imobiliária e Escola). Aponta a câmara do telemóvel (motor quagga2 para códigos 1D), usa captura por foto ou liga um leitor USB/Bluetooth." },
      { title: "Atualiza o estado da entrega", detail: "No pedido pago, clica em Entrega para atualizar entre Preparando, Pronto p/ levantamento, Em transporte e Entregue. O cliente recebe confirmação no WhatsApp." },
      { title: "Envia dados ao entregador", detail: "Preenche a Taxa / Bairro opcional e o WhatsApp do entregador (fica guardado no navegador para não teres de repetir). Usa Copiar ou Enviar p/ entregador (wa.me) com um toque." },
      { title: "Filtra Por entregar e exporta CSV", detail: "Usa o filtro Por entregar (com contador de pendentes; Por concluir em modos não-retalho), filtra por canal (WhatsApp/Web/PDV) ou período (Hoje/7d/30d), vê o total filtrado e descarrega em CSV." }
    ],
    simpleSummary: "Menos trabalho manual na loja: lê o código, dá baixa no stock, avisa o entregador no WhatsApp e confirma a entrega ao cliente.",
    keywords: "código de barras barcode quagga2 câmara telemóvel usb entregas entregador delivery taxa bairro whatsapp por entregar filtro csv canal"
  },
  {
    id: "copilot-and-calls",
    group: "Operação diária",
    title: "Copiloto IA & Resposta a Chamadas",
    summary: "Usa o Copiloto dentro do painel para executar tarefas e responde automaticamente a chamadas recebidas no WhatsApp.",
    icon: Bot,
    action: { label: "Abrir Configurações", to: "/settings" },
    steps: [
      { title: "Copiloto IA ciente da página", detail: "O assistente flutuante reconhece a página onde estás e oferece atalhos contextuais. Podes pedir para cadastrar produtos ou atualizar entregas por conversa." },
      { title: "Texto multi-linha, fotos e memória", detail: "Usa Shift+Enter para quebrar linha no chat, anexa fotos de produtos diretamente (POST /api/agent/chat/upload) e deixa o Copiloto guardar preferências do teu negócio para se lembrar nas próximas sessões." },
      { title: "Resposta automática a chamadas", detail: "Em Configurações, ativa o bloqueio/resposta a chamadas recebidas: o AgentX rejeita chamadas de voz/vídeo no WhatsApp e envia imediatamente a tua mensagem humana personalizada." }
    ],
    note: { title: "Modelos IA atualizados", detail: "O Copiloto e a transcrição de áudio usam gemini-3.5-flash-lite com contexto da tua conta e rate limiting." },
    keywords: "copiloto ia assistente shift enter upload foto memória preferências chamadas rejeitar auto-resposta voz vídeo gemini"
  }
];

function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt");
}

export function searchGuides(query: string) {
  const terms = searchable(query).trim().split(/\s+/).filter(Boolean);
  if (!terms.length) return guides;
  return guides.filter(({ id, title, summary, simpleSummary, technicalDetails, group, steps, action, note, commands, keywords }) => {
    const text = searchable([
      id, title, summary, simpleSummary, technicalDetails?.summary,
      ...(technicalDetails?.items.flatMap(({ label, value }) => [label, value]) ?? []),
      group, keywords, action.label, note?.title, note?.detail,
      ...steps.flatMap(({ title: name, detail, link }) => [name, detail, link?.label]),
      ...(commands?.flatMap(({ text: command, detail }) => [command, detail]) ?? [])
    ].join(" "));
    return terms.every((term) => text.includes(term));
  });
}
