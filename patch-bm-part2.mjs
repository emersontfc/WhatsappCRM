#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const abs = (rel) => path.join(ROOT, rel);

function patchFile(rel, transform) {
  const full = abs(rel);
  if (!fs.existsSync(full)) {
    console.warn(`[warn] ${rel} not found — skipped`);
    return false;
  }
  const prev = fs.readFileSync(full, "utf8");
  const next = transform(prev);
  if (next === prev) {
    console.log(`[skip] ${rel} (already patched)`);
    return false;
  }
  fs.writeFileSync(full, next, "utf8");
  console.log(`[patch] ${rel}`);
  return true;
}

function replaceOnceOrSkip(src, target, replacement, marker, label) {
  if (marker && src.includes(marker)) return src;
  if (src.includes(replacement)) return src;
  if (!src.includes(target)) {
    console.warn(`[warn] Could not match snippet (${label})`);
    return src;
  }
  return src.replace(target, replacement);
}

/* 3. src/pages/Dashboard.tsx */
patchFile("src/pages/Dashboard.tsx", (src) => {
  let out = src;

  out = replaceOnceOrSkip(
    out,
    `import { BusinessNiche, NICHE_CONFIGS, getStoredNiche, toCanonicalNiche } from "../lib/niches";`,
    `import { BusinessNiche, NICHE_CONFIGS, getStoredNiche, toCanonicalNiche } from "../lib/niches";
import { useBusinessMode } from "../lib/useBusinessMode";`,
    `useBusinessMode`,
    "Dashboard import useBusinessMode",
  );

  out = replaceOnceOrSkip(
    out,
    `  const { kpi1, kpi2, kpi3 } = NICHE_CONFIGS.general;`,
    `  const { mode: businessMode } = useBusinessMode(userId);
  const { kpi1, kpi2, kpi3 } = NICHE_CONFIGS[niche] ?? NICHE_CONFIGS.general;`,
    `const { mode: businessMode } = useBusinessMode`,
    "Dashboard dynamic kpi config",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400 truncate mb-0.5">Contactos</p>`,
    `              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400 truncate mb-0.5">{businessMode.dashboard.kpi1Label}</p>`,
    `businessMode.dashboard.kpi1Label`,
    "Dashboard KPI1 label",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400 truncate mb-0.5">Mensagens</p>`,
    `              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-widest text-slate-400 truncate mb-0.5">{businessMode.dashboard.kpi2Label}</p>`,
    `businessMode.dashboard.kpi2Label`,
    "Dashboard KPI2 label",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 leading-tight mb-0.5">Ações do agente</p>`,
    `              <p className="text-[9px] sm:text-[10px] font-black uppercase tracking-wider text-slate-400 leading-tight mb-0.5">{businessMode.dashboard.kpi3Label}</p>`,
    `businessMode.dashboard.kpi3Label`,
    "Dashboard KPI3 label",
  );

  out = replaceOnceOrSkip(
    out,
    `                  <h3 className="font-bold text-slate-900 text-sm sm:text-base">Leads recentes</h3>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">Contactos com interesse registado</p>`,
    `                  <h3 className="font-bold text-slate-900 text-sm sm:text-base">{businessMode.dashboard.leadsTitle}</h3>
                </div>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">{businessMode.dashboard.leadsSubtitle}</p>`,
    `businessMode.dashboard.leadsTitle`,
    "Dashboard leads card header",
  );

  out = replaceOnceOrSkip(
    out,
    `                    <p className="text-sm font-bold text-slate-800">Sem leads recentes</p>
                    <p className="text-xs text-slate-500">
                      Os leads aparecem aqui quando a equipa ou o agente registam o interesse de um contacto.
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("/contacts")}
                    className="rounded-xl text-xs font-bold border-slate-200 hover:bg-slate-50 text-slate-700"
                  >
                    Ver Lista de Contactos`,
    `                    <p className="text-sm font-bold text-slate-800">{businessMode.dashboard.emptyLeadsTitle}</p>
                    <p className="text-xs text-slate-500">
                      {businessMode.dashboard.emptyLeadsSubtitle}
                    </p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate("/contacts")}
                    className="rounded-xl text-xs font-bold border-slate-200 hover:bg-slate-50 text-slate-700"
                  >
                    {businessMode.dashboard.emptyLeadsCta}`,
    `businessMode.dashboard.emptyLeadsTitle`,
    "Dashboard empty leads state",
  );

  return out;
});

/* 4. src/pages/Orders.tsx */
patchFile("src/pages/Orders.tsx", (src) => {
  let out = src;

  out = replaceOnceOrSkip(
    out,
    `import { SalesClientsNav } from "../components/SalesClientsNav";`,
    `import { SalesClientsNav } from "../components/SalesClientsNav";
import { useBusinessMode } from "../lib/useBusinessMode";`,
    `useBusinessMode`,
    "Orders import useBusinessMode",
  );

  out = replaceOnceOrSkip(
    out,
    `  const [searchParams, setSearchParams] = useSearchParams();`,
    `  const [searchParams, setSearchParams] = useSearchParams();
  const { mode: businessMode } = useBusinessMode();
  const ordersCopy = businessMode.orders;`,
    `const ordersCopy = businessMode.orders`,
    "Orders hook init",
  );

  out = replaceOnceOrSkip(
    out,
    `{role === "finance_admin" ? "Pedidos e comprovativos" : "Catálogo e pedidos"}`,
    `{role === "finance_admin" ? "Pedidos e comprovativos" : ordersCopy.title}`,
    `ordersCopy.title`,
    "Orders header title",
  );

  out = replaceOnceOrSkip(
    out,
    `              : "Adiciona os produtos que o agente pode apresentar e acompanha as vendas até à entrega."}`,
    `              : ordersCopy.subtitle}`,
    `ordersCopy.subtitle`,
    "Orders header subtitle",
  );

  out = replaceOnceOrSkip(
    out,
    `            <Plus size={16} /> Novo Produto`,
    `            <Plus size={16} /> {ordersCopy.newItemLabel}`,
    `ordersCopy.newItemLabel`,
    "Orders new item CTA",
  );

  out = replaceOnceOrSkip(
    out,
    `            <Plus size={16} /> Novo Pedido`,
    `            <Plus size={16} /> {ordersCopy.newOrderLabel}`,
    `ordersCopy.newOrderLabel`,
    "Orders new order CTA",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Faturamento Aprovado</p>`,
    `              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{ordersCopy.kpiRevenueLabel}</p>`,
    `ordersCopy.kpiRevenueLabel`,
    "Orders KPI revenue",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Vendas Concluídas</p>
              <h3 className="text-2xl font-black text-slate-900 mt-1">{paidCount} pedidos</h3>`,
    `              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{ordersCopy.kpiCompletedLabel}</p>
              <h3 className="text-2xl font-black text-slate-900 mt-1">{paidCount} {ordersCopy.kpiCompletedUnit}</h3>`,
    `ordersCopy.kpiCompletedLabel`,
    "Orders KPI completed",
  );

  out = replaceOnceOrSkip(
    out,
    `{canReviewPayments ? "Comprovativos pendentes" : "Pedidos em revisão"}`,
    `{canReviewPayments ? ordersCopy.kpiPendingLabel : "Pedidos em revisão"}`,
    `ordersCopy.kpiPendingLabel`,
    "Orders KPI pending",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Itens no Catálogo</p>`,
    `              <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{ordersCopy.kpiCatalogLabel}</p>`,
    `ordersCopy.kpiCatalogLabel`,
    "Orders KPI catalog",
  );

  out = replaceOnceOrSkip(
    out,
    `          <ShoppingCart size={16} /> Pedidos ({orders.length})`,
    `          <ShoppingCart size={16} /> {ordersCopy.tabOrdersLabel} ({orders.length})`,
    `ordersCopy.tabOrdersLabel`,
    "Orders tab orders",
  );

  out = replaceOnceOrSkip(
    out,
    `          <Package size={16} /> Catálogo de Produtos ({products.length})`,
    `          <Package size={16} /> {ordersCopy.tabCatalogLabel} ({products.length})`,
    `ordersCopy.tabCatalogLabel`,
    "Orders tab catalog",
  );

  out = replaceOnceOrSkip(
    out,
    `                placeholder="Buscar por pedido, nome ou telefone..."`,
    `                placeholder={ordersCopy.searchPlaceholder}`,
    `ordersCopy.searchPlaceholder`,
    "Orders search placeholder",
  );

  out = replaceOnceOrSkip(
    out,
    `                          : orders.length ? "Nenhum pedido com estes filtros." : "Ainda não há pedidos."}`,
    `                          : orders.length ? ordersCopy.emptyOrdersFilteredText : ordersCopy.emptyOrdersText}`,
    `ordersCopy.emptyOrdersText`,
    "Orders empty table state",
  );

  out = replaceOnceOrSkip(
    out,
    `                  placeholder="Ex: Pacote de Internet 5GB"`,
    `                  placeholder={ordersCopy.itemNamePlaceholder}`,
    `ordersCopy.itemNamePlaceholder`,
    "Orders modal item name placeholder",
  );

  out = replaceOnceOrSkip(
    out,
    `                    placeholder="Ex: Pacotes, Cursos"`,
    `                    placeholder={ordersCopy.itemCategoryPlaceholder}`,
    `ordersCopy.itemCategoryPlaceholder`,
    "Orders modal category placeholder",
  );

  out = replaceOnceOrSkip(
    out,
    `                  placeholder="Descrição que a IA usará para apresentar o produto ao cliente..."`,
    `                  placeholder={ordersCopy.itemDescPlaceholder}`,
    `ordersCopy.itemDescPlaceholder`,
    "Orders modal description placeholder",
  );

  return out;
});

/* 5. src/pages/Appointments.tsx */
patchFile("src/pages/Appointments.tsx", (src) => {
  let out = src;

  out = replaceOnceOrSkip(
    out,
    `import { fetchBusinessProfile } from "../lib/niches";`,
    `import { fetchBusinessProfile } from "../lib/niches";
import { useBusinessMode } from "../lib/useBusinessMode";`,
    `useBusinessMode`,
    "Appointments import useBusinessMode",
  );

  out = replaceOnceOrSkip(
    out,
    `  const [profile, setProfile] = useState("general");
  const clinic = params.get("context") === "clinic" || (!params.get("context") && profile === "clinic");
  const salon = params.get("context") === "salon" || (!params.get("context") && profile === "services");
  const appointmentLabel = clinic ? "consulta" : salon ? "atendimento" : "marcação";
  const customerLabel = clinic ? "paciente" : "cliente";`,
    `  const [profile, setProfile] = useState("general");
  const { mode: businessMode, modeKey } = useBusinessMode();
  const contextOverride = params.get("context");
  const effectiveAppointmentsMode = contextOverride === "clinic" ? "clinic" : contextOverride === "salon" ? "services" : (modeKey || profile);
  const appointmentsCopy = businessMode.appointments;
  const clinic = effectiveAppointmentsMode === "clinic";
  const salon = effectiveAppointmentsMode === "services";
  const appointmentLabel = appointmentsCopy.entityLabel;
  const customerLabel = appointmentsCopy.customerLabel;`,
    `const appointmentsCopy = businessMode.appointments`,
    "Appointments mode derivation",
  );

  out = replaceOnceOrSkip(
    out,
    `            {clinic ? "Receção da clínica" : salon ? "Agenda do salão" : "Marcações e lembretes"}
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-emerald-100">
            Define os serviços e horários, partilha o link de marcação e acompanha os avisos por WhatsApp.`,
    `            {appointmentsCopy.headerTitle}
          </h1>
          <p className="max-w-xl text-sm leading-relaxed text-emerald-100">
            {appointmentsCopy.headerSubtitle}`,
    `appointmentsCopy.headerTitle`,
    "Appointments header",
  );

  out = replaceOnceOrSkip(
    out,
    `            <Share2 size={16} /> Link de Agendamento`,
    `            <Share2 size={16} /> {appointmentsCopy.shareButtonLabel}`,
    `appointmentsCopy.shareButtonLabel`,
    "Appointments share CTA",
  );

  out = replaceOnceOrSkip(
    out,
    `            <Plus size={18} /> {clinic ? "Marcar consulta" : salon ? "Marcar atendimento" : "Nova marcação"}`,
    `            <Plus size={18} /> {appointmentsCopy.newButtonLabel}`,
    `appointmentsCopy.newButtonLabel`,
    "Appointments new CTA",
  );

  out = replaceOnceOrSkip(
    out,
    `            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Marcações de hoje</p>`,
    `            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{appointmentsCopy.kpiTodayLabel}</p>`,
    `appointmentsCopy.kpiTodayLabel`,
    "Appointments KPI today",
  );

  out = replaceOnceOrSkip(
    out,
    `            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Confirmadas hoje</p>`,
    `            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{appointmentsCopy.kpiConfirmedLabel}</p>`,
    `appointmentsCopy.kpiConfirmedLabel`,
    "Appointments KPI confirmed",
  );

  out = replaceOnceOrSkip(
    out,
    `            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">Pendentes de Confirmação</p>`,
    `            <p className="text-xs font-bold uppercase tracking-wider text-slate-400">{appointmentsCopy.kpiPendingLabel}</p>`,
    `appointmentsCopy.kpiPendingLabel`,
    "Appointments KPI pending",
  );

  out = replaceOnceOrSkip(
    out,
    `          <CalendarIcon size={16} /> Agenda & Horários`,
    `          <CalendarIcon size={16} /> {appointmentsCopy.tabAgendaLabel}`,
    `appointmentsCopy.tabAgendaLabel`,
    "Appointments tab agenda",
  );

  out = replaceOnceOrSkip(
    out,
    `          <Briefcase size={16} /> Serviços & Preços ({services.length})`,
    `          <Briefcase size={16} /> {appointmentsCopy.tabServicesLabel} ({services.length})`,
    `appointmentsCopy.tabServicesLabel`,
    "Appointments tab services",
  );

  out = replaceOnceOrSkip(
    out,
    `          <Users size={16} /> Profissionais ({professionals.length})`,
    `          <Users size={16} /> {appointmentsCopy.tabProfessionalsLabel} ({professionals.length})`,
    `appointmentsCopy.tabProfessionalsLabel`,
    "Appointments tab professionals",
  );

  out = replaceOnceOrSkip(
    out,
    `                placeholder="Buscar paciente ou serviço..."`,
    `                placeholder={appointmentsCopy.searchPlaceholder}`,
    `appointmentsCopy.searchPlaceholder`,
    "Appointments search placeholder",
  );

  out = replaceOnceOrSkip(
    out,
    `                <p className="text-sm font-semibold text-slate-600">Nenhum agendamento encontrado para esta data.</p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  Cria uma marcação ou partilha o link para receber pedidos de horário.
                </p>
                <Button
                  onClick={() => openAppointment()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs gap-1.5"
                >
                  <Plus size={16} /> Agendar Agora`,
    `                <p className="text-sm font-semibold text-slate-600">{appointmentsCopy.emptyTitle}</p>
                <p className="text-xs text-slate-400 max-w-sm mx-auto">
                  {appointmentsCopy.emptySubtitle}
                </p>
                <Button
                  onClick={() => openAppointment()}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs gap-1.5"
                >
                  <Plus size={16} /> {appointmentsCopy.emptyCta}`,
    `appointmentsCopy.emptyTitle`,
    "Appointments empty state",
  );

  return out;
});

/* 6. src/pages/Seller.tsx */
patchFile("src/pages/Seller.tsx", (src) => {
  let out = src;

  out = replaceOnceOrSkip(
    out,
    `import { apiFetch } from "../lib/api";`,
    `import { apiFetch } from "../lib/api";
import { useBusinessMode } from "../lib/useBusinessMode";`,
    `useBusinessMode`,
    "Seller import useBusinessMode",
  );

  out = replaceOnceOrSkip(
    out,
    `  const { hash } = useLocation();`,
    `  const { hash } = useLocation();
  const { mode: businessMode } = useBusinessMode();
  const sellerCopy = businessMode.seller;`,
    `const sellerCopy = businessMode.seller`,
    "Seller hook init",
  );

  out = replaceOnceOrSkip(
    out,
    `        <p className="text-sm text-slate-600">Prepara a loja e acompanha as vendas do WhatsApp.</p>`,
    `        <p className="text-sm text-slate-600">{sellerCopy.subtitle}</p>`,
    `sellerCopy.subtitle`,
    "Seller subtitle",
  );

  out = replaceOnceOrSkip(
    out,
    `            <h2 id="seller-setup" className="text-lg font-semibold">Preparar a primeira venda</h2>`,
    `            <h2 id="seller-setup" className="text-lg font-semibold">{sellerCopy.setupTitle}</h2>`,
    `sellerCopy.setupTitle`,
    "Seller setup title",
  );

  out = replaceOnceOrSkip(
    out,
    `            <h2 id="seller-orders" className="text-lg font-semibold">Pedidos recentes</h2>`,
    `            <h2 id="seller-orders" className="text-lg font-semibold">{sellerCopy.ordersTitle}</h2>`,
    `sellerCopy.ordersTitle`,
    "Seller orders title",
  );

  out = replaceOnceOrSkip(
    out,
    `            ? <p className="mt-3 text-sm text-slate-600">Os pedidos criados no WhatsApp aparecem aqui.</p>`,
    `            ? <p className="mt-3 text-sm text-slate-600">{sellerCopy.emptyOrdersText}</p>`,
    `sellerCopy.emptyOrdersText`,
    "Seller empty orders",
  );

  return out;
});

/* 7. src/pages/MenuBuilderPage.tsx */
patchFile("src/pages/MenuBuilderPage.tsx", (src) => {
  let out = src;

  out = replaceOnceOrSkip(
    out,
    `import { cn } from "../lib/utils";`,
    `import { cn } from "../lib/utils";
import { useBusinessMode } from "../lib/useBusinessMode";`,
    `useBusinessMode`,
    "MenuBuilderPage import useBusinessMode",
  );

  out = replaceOnceOrSkip(
    out,
    `  const [menus, setMenus] = useState<any[]>([]);`,
    `  const { mode: businessMode } = useBusinessMode();
  const menuCopy = businessMode.menuBuilder;
  const [menus, setMenus] = useState<any[]>([]);`,
    `const menuCopy = businessMode.menuBuilder`,
    "MenuBuilderPage hook init",
  );

  out = replaceOnceOrSkip(
    out,
    `          <h1 className="text-3xl font-black text-slate-900 tracking-tight">Menu Inteligente</h1>
          <p className="text-slate-500 font-medium">Crie fluxos de atendimento automáticos usando menus numéricos.</p>`,
    `          <h1 className="text-3xl font-black text-slate-900 tracking-tight">{menuCopy.title}</h1>
          <p className="text-slate-500 font-medium">{menuCopy.subtitle}</p>`,
    `menuCopy.title`,
    "MenuBuilderPage header",
  );

  out = replaceOnceOrSkip(
    out,
    `              <Sparkles className="mr-2 h-4 w-4" /> Gerar fluxo do nicho`,
    `              <Sparkles className="mr-2 h-4 w-4" /> {menuCopy.provisionButtonLabel}`,
    `menuCopy.provisionButtonLabel`,
    "MenuBuilderPage provision CTA",
  );

  out = replaceOnceOrSkip(
    out,
    `              <Plus className="mr-2" /> Novo Menu`,
    `              <Plus className="mr-2" /> {menuCopy.newButtonLabel}`,
    `menuCopy.newButtonLabel`,
    "MenuBuilderPage new CTA",
  );

  out = replaceOnceOrSkip(
    out,
    `              <p>Nenhum menu criado ainda.</p>
              <Button variant="outline" onClick={() => setIsAdding(true)} className="rounded-xl">Criar Primeiro Menu</Button>`,
    `              <p>{menuCopy.emptyText}</p>
              <Button variant="outline" onClick={() => setIsAdding(true)} className="rounded-xl">{menuCopy.emptyCta}</Button>`,
    `menuCopy.emptyText`,
    "MenuBuilderPage empty state",
  );

  return out;
});

/* 8. src/pages/Agent.tsx */
patchFile("src/pages/Agent.tsx", (src) => {
  let out = src;

  out = replaceOnceOrSkip(
    out,
    `import { useActivation } from "../lib/useActivation";`,
    `import { useActivation } from "../lib/useActivation";
import { useBusinessMode } from "../lib/useBusinessMode";`,
    `useBusinessMode`,
    "Agent import useBusinessMode",
  );

  out = replaceOnceOrSkip(
    out,
    `  const navigate = useNavigate();`,
    `  const navigate = useNavigate();
  const { mode: businessMode } = useBusinessMode();
  const agentCopy = businessMode.agent;`,
    `const agentCopy = businessMode.agent`,
    "Agent hook init",
  );

  out = replaceOnceOrSkip(
    out,
    `              Modo Agente IA`,
    `              {agentCopy.title}`,
    `{agentCopy.title}`,
    "Agent title",
  );

  out = replaceOnceOrSkip(
    out,
    `            Configura o teu assistente inteligente para responder aos teus
            clientes no WhatsApp.`,
    `            {agentCopy.subtitle}`,
    `agentCopy.subtitle`,
    "Agent subtitle",
  );

  out = replaceOnceOrSkip(
    out,
    `                placeholder="Ex.: És o assistente de vendas da nossa empresa. Ajuda os clientes a marcar reuniões..."`,
    `                placeholder={agentCopy.instructionsPlaceholder}`,
    `agentCopy.instructionsPlaceholder`,
    "Agent instructions placeholder",
  );

  out = replaceOnceOrSkip(
    out,
    `                  placeholder="Escreve uma mensagem de teste..."`,
    `                  placeholder={agentCopy.testPlaceholder}`,
    `agentCopy.testPlaceholder`,
    "Agent test placeholder",
  );

  return out;
});

console.log("\n[done] Business modes patch finished.");
