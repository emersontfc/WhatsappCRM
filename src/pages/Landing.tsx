import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "motion/react";
import {
  ArrowRight, BarChart3, BellRing, BookOpen, Bot, CalendarCheck, Check, CheckCircle2, ChevronDown, Clock3, ContactRound, FileCheck2, FileText,
  Globe, Image as ImageIcon, Menu, MessageCircle, Mic, PackageCheck, ShieldCheck, ShoppingBag, Sparkles, Terminal, UsersRound, X
} from "lucide-react";
import AgentXLogo from "../components/AgentXLogo";
import { LandingNicheShowcase } from "../components/LandingNicheShowcase";
import { resolveApiUrl } from "../lib/api";

const navItems = [
  { href: "#highlights", label: "Recursos" },
  { href: "#modes", label: "Modos" },
  { href: "#ai-agent", label: "Como funciona" },
  { href: "#pricing", label: "Planos" },
  { href: "#faq", label: "FAQ" }
];

const heroHighlights = [
  {
    icon: Mic,
    title: "IA que ouve áudios do WhatsApp",
    detail: "O cliente manda nota de voz em português, o AgentX transcreve automaticamente, guarda o áudio no painel e responde ao que foi pedido.",
  },
  {
    icon: Globe,
    title: "AgentX Pages (Loja Online & QR Code)",
    detail: "Cria a tua loja pública e páginas de venda por produto com capa, horários, mini-checkout e pedido direto no WhatsApp — com QR Code para imprimir.",
  },
  {
    icon: ShoppingBag,
    title: "PDV / Balcão e Stock Inteligente",
    detail: "Regista vendas presenciais (Dinheiro, M-Pesa, e-Mola, Cartão) com baixa automática de stock, fecho de caixa diário e alertas de rutura.",
  },
  {
    icon: FileText,
    title: "Recibos PDF (A4, 58mm e 80mm)",
    detail: "Emite recibos profissionais com a tua logo, NUIT opcional e endereço — prontos para maquininha térmica ou envio automático no WhatsApp.",
  },
  {
    icon: BarChart3,
    title: "Relatórios automáticos por nicho",
    detail: "Recebe no teu WhatsApp: faturação, WhatsApp vs. balcão, Top 5 produtos, stock crítico e horários de pico.",
  },
  {
    icon: Bot,
    title: "Base de Conhecimento + Handoff",
    detail: "Pesquisa semântica em FAQs da tua empresa, agrupamento de rajadas (debounce) e passagem automática para humanos quando preciso.",
  },
  {
    icon: ImageIcon,
    title: "Catálogo com fotos no WhatsApp",
    detail: "Sobe a foto uma vez e o cliente recebe imagem, preço e stock real automaticamente — mesmo sem IA ligada.",
  },
  {
    icon: ShieldCheck,
    title: "M-Pesa / e-Mola sob controlo",
    detail: "Reserva de stock automática, revisão privada de comprovativos e envio imediato do recibo PDF após aprovação.",
  },
  {
    icon: BellRing,
    title: "Anti-ban, alertas e Radar de Leads",
    detail: "Opt-out imediato em PARAR/STOP, aviso se o WhatsApp cair, lembretes de plano e painel de leads frios para recuperar vendas.",
  },
];

const landingStats = [
  { value: "24/7", label: "Atendimento instantâneo no WhatsApp" },
  { value: "Áudio + Texto", label: "Transcrição automática com Gemini" },
  { value: "M-Pesa & e-Mola", label: "Reserva de stock e comprovativos" },
  { value: "A4 · 58 · 80mm", label: "Recibos PDF e talões térmicos" },
];

const faqs = [
  {
    q: "Preciso de saber programar para usar o AgentX?",
    a: "Não. Ligas o teu WhatsApp por QR Code, adicionas produtos/serviços e o sistema começa a atender em minutos. Podes também usar os pacotes prontos por nicho."
  },
  {
    q: "O que acontece quando um cliente envia um áudio?",
    a: "O áudio fica guardado no painel para ouvires e, ao mesmo tempo, a IA transcreve o que foi dito em português para responder com o preço, stock ou informação certa."
  },
  {
    q: "Posso usar na minha loja física além do WhatsApp?",
    a: "Sim. Com o add-on PDV / Balcão & Stock Inteligente (390 MT/mês) registas vendas presenciais, imprimes talão 58mm/80mm ou recibo A4 e o stock baixa automaticamente no WhatsApp."
  },
  {
    q: "Como funciona a loja online AgentX Pages?",
    a: "Ativas em /pages, escolhes o template (Loja, Oferta ou Menu), personalizas cores e logo, e recebes um link público + QR Code onde os clientes fazem mini-checkout direto para o teu WhatsApp."
  },
  {
    q: "Como faço o pagamento dos planos ou add-ons?",
    a: "Podes começar no plano Gratuito sem cartão. Quando quiseres evoluir, escolhes o plano ou add-on em /plans e pagas via M-Pesa ou e-Mola — a confirmação é feita dentro do próprio painel."
  },
];

const saleSteps = [
  {
    icon: ShoppingBag,
    title: "Do catálogo à proposta",
    detail: "O agente consulta o preço e o stock atuais, esclarece dúvidas e apresenta uma proposta no WhatsApp."
  },
  {
    icon: PackageCheck,
    title: "Reserva antes de pagar",
    detail: "Quando o cliente aceita a proposta, o AgentX cria o pedido e reserva o stock. Só então envia o valor, o prazo, a referência e os dados de pagamento configurados."
  },
  {
    icon: FileCheck2,
    title: "Comprovativo para revisão",
    detail: "O cliente envia uma foto ou um PDF pelo WhatsApp. O ficheiro fica privado e segue para a equipa confirmar o recebimento no prestador e aprovar no painel."
  },
  {
    icon: CheckCircle2,
    title: "Entrega após aprovação",
    detail: "Para produtos digitais com ficheiro configurado, o AgentX pode enviar a entrega pelo WhatsApp depois da aprovação. A equipa acompanha o estado no pedido."
  }
];

const firstTests = [
  {
    icon: ShoppingBag,
    name: "Loja",
    detail: "Adiciona um produto, liga o agente ao catálogo e faz um pedido de teste pelo WhatsApp. No painel, confere a reserva e cancela o teste para libertar o stock.",
    link: "/docs#seller-catalog",
    label: "Guia da loja"
  },
  {
    icon: CalendarCheck,
    name: "Clínica ou salão",
    detail: "Configura serviços, profissionais e horários. Faz uma marcação de teste pelo link público, verifica-a na agenda e usa o link do cliente para remarcar ou cancelar. Acompanha os lembretes pelo WhatsApp.",
    link: "/docs#appointments-system",
    label: "Guia de marcações"
  },
  {
    icon: ShieldCheck,
    name: "Gestão de grupos",
    detail: "Ativa regras por tipo de conteúdo e testa a fila de revisão. Nos grupos autorizados, agenda promoções e deixa os membros pedir o catálogo com /loja.",
    link: "/docs#groups-schedule",
    label: "Guia de grupos"
  }
];

const operations = [
  { icon: ContactRound, title: "Contactos e leads", detail: "Organiza os contactos e acompanha cada oportunidade no funil de vendas.", to: "/docs#leads-funnel" },
  { icon: Clock3, title: "Mensagens e Status", detail: "Agenda envios para mais tarde. O servidor guarda-os mesmo depois de fechares o painel.", to: "/docs#schedule-messages" },
  { icon: Terminal, title: "Comandos pelo WhatsApp", detail: "Do número autorizado, consulta mensagens por ler, leads recentes e próximos envios.", to: "/docs#whatsapp-commands" }
];

const container = "mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8";
const focus = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400";
const guideLink = "inline-flex min-h-11 items-center gap-2 rounded-lg text-sm font-semibold text-emerald-300 hover:text-white " + focus;
const primaryLink = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-400 px-5 py-3 text-center text-sm font-bold text-slate-950 shadow-lg shadow-emerald-950/30 hover:bg-emerald-300 " + focus;
const secondaryLink = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-center text-sm font-semibold text-slate-100 hover:border-emerald-400/50 hover:bg-white/10 " + focus;

function SalePreview() {
  return (
    <figure className="relative min-w-0 overflow-hidden rounded-[2rem] border border-emerald-400/30 bg-[#081522]/95 shadow-2xl shadow-emerald-950/60 backdrop-blur-xl">
      <div aria-hidden="true" className="pointer-events-none absolute -top-20 -right-20 h-44 w-44 rounded-full bg-emerald-400/20 blur-3xl" />
      <figcaption className="relative flex items-center justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-emerald-400/15 text-emerald-300 ring-1 ring-emerald-400/30">
            <MessageCircle size={19} aria-hidden="true" />
          </span>
          <div>
            <p className="font-bold text-white text-sm">AgentX Vendas · Maputo</p>
            <p className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
              Online agora · IA + Catálogo
            </p>
          </div>
        </div>
        <span className="hidden sm:inline-flex rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-300">
          Ao vivo
        </span>
      </figcaption>
      <div className="relative space-y-3 px-4 py-5 sm:px-6 sm:py-6">
        <div className="w-fit max-w-[90%] rounded-2xl rounded-tl-sm bg-slate-800/95 px-3.5 py-2.5 border border-white/5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
            <Mic size={13} /> Áudio transcrito automaticamente
          </p>
          <p className="mt-1 text-sm leading-relaxed text-slate-100">
            “Ainda têm o iPhone 11 Pro? Quanto custa entregar na Polana?”
          </p>
        </div>
        <p className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-tr-sm border border-emerald-400/25 bg-emerald-400/12 px-3.5 py-2.5 text-sm leading-relaxed text-emerald-50">
          Sim! Custa <strong>15 000 MT</strong> (256GB Dual Sim, em stock). Entrega na Polana hoje por <strong>150 MT</strong>. Queres reservar?
        </p>
        <p className="w-fit max-w-[85%] rounded-2xl rounded-tl-sm bg-slate-800/95 px-3.5 py-2 text-sm leading-relaxed text-slate-100 border border-white/5">
          Sim, quero 1 por M-Pesa.
        </p>
        <div className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-tr-sm border border-emerald-400/30 bg-emerald-400/15 px-3.5 py-2.5">
          <p className="text-sm font-bold text-emerald-200">Pedido #AGX-408 reservado · 15 150 MT</p>
          <p className="mt-1 text-xs leading-relaxed text-emerald-50/90">Stock reservado automaticamente. Envia o comprovativo para receberes o recibo PDF.</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5 mt-4">
          <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-100">
            <FileText size={15} aria-hidden="true" className="shrink-0 text-emerald-300" />
            Recibo_AGX-408.pdf
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-400/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
            <CheckCircle2 size={12} /> Pago &amp; enviado
          </span>
        </div>
      </div>
    </figure>
  );
}

type BillingCycle = "monthly" | "annual";

type LandingPlan = {
  id: string;
  name: string;
  monthlyPriceMt: number | null;
  priceRef?: boolean;
  badge?: string;
  highlighted?: boolean;
  tagline: string;
  features: string[];
  ctaLabel: string;
};

const ANNUAL_DISCOUNT_RATE = 0.18;

const AGENTX_PLANS: LandingPlan[] = [
  {
    id: "free",
    name: "Gratuito",
    monthlyPriceMt: 0,
    tagline: "Para começares e testares o teu atendimento no WhatsApp.",
    features: [
      "1 WhatsApp",
      "1 lugar",
      "Menu 1–4",
      "Catálogo até 10 itens",
      "100 respostas IA/mês"
    ],
    ctaLabel: "Começar grátis"
  },
  {
    id: "essential",
    name: "Essencial",
    monthlyPriceMt: 790,
    priceRef: true,
    tagline: "Ideal para gerires vendas, pedidos e marcações sem limites.",
    features: [
      "1 WhatsApp",
      "1 lugar",
      "Catálogo e pedidos ilimitados",
      "Marcações guiadas",
      "Google Calendar",
      "1 000 respostas IA/mês (IA híbrida)"
    ],
    ctaLabel: "Escolher Essencial"
  },
  {
    id: "growth",
    name: "Crescimento",
    monthlyPriceMt: 1490,
    priceRef: true,
    badge: "Mais popular",
    highlighted: true,
    tagline: "Para automatizares grupos, campanhas e cobranças recorrentes.",
    features: [
      "Tudo do Essencial",
      "Publicações agendadas",
      "Gestão de grupos (@todos, sorteios, broadcast, promoções recorrentes)",
      "Cobranças e subscrições",
      "3 000 respostas IA/mês"
    ],
    ctaLabel: "Escolher Crescimento"
  },
  {
    id: "team",
    name: "Pacote Coletivo",
    monthlyPriceMt: 2990,
    priceRef: true,
    tagline: "Pensado para a tua equipa atender junta e organizada.",
    features: [
      "Tudo do Crescimento",
      "4 lugares (3 agentes + 1 supervisor)",
      "Distribuição round-robin",
      "Notas internas e funções da equipa",
      "6 000 respostas IA/mês"
    ],
    ctaLabel: "Escolher Coletivo"
  },
  {
    id: "enterprise",
    name: "Enterprise",
    monthlyPriceMt: null,
    tagline: "Operação à medida para vários números e equipas grandes.",
    features: [
      "10+ lugares",
      "Múltiplas sessões WhatsApp (2+)",
      "Todas as funcionalidades ativas",
      "Limite de IA personalizado",
      "Apoio prioritário"
    ],
    ctaLabel: "Falar connosco"
  }
];

const PLAN_ADDONS = [
  { price: "+390 MT", label: "PDV / Balcão" },
  { price: "+390 MT", label: "AgentX Pages" },
  { price: "+590 MT", label: "WhatsApp extra" },
  { price: "+390 MT", label: "lugar extra" },
  { price: "+450 MT", label: "+2 000 respostas IA" }
];

const formatMt = (value: number) =>
  Math.round(value).toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");

function Pricing() {
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
  const [plans, setPlans] = useState<LandingPlan[]>(AGENTX_PLANS);
  const [annualDiscountRate, setAnnualDiscountRate] = useState(ANNUAL_DISCOUNT_RATE);
  const isAnnual = billingCycle === "annual";

  useEffect(() => {
    let active = true;
    fetch(resolveApiUrl("/api/plans/catalog"), { headers: { Accept: "application/json" } })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.success || !Array.isArray(json.data) || json.data.length === 0) return;
        const mapped: LandingPlan[] = json.data.map((row: any) => ({
          id: String(row.id),
          name: String(row.name),
          monthlyPriceMt: row.monthly_price_mt === null || row.monthly_price_mt === undefined ? null : Number(row.monthly_price_mt),
          priceRef: Boolean(row.is_price_ref),
          badge: row.badge ? String(row.badge) : undefined,
          highlighted: Boolean(row.is_highlighted),
          tagline: String(row.tagline || ""),
          features: Array.isArray(row.features) ? row.features.map(String) : [],
          ctaLabel: String(row.cta_label || "Escolher plano"),
        }));
        setPlans(mapped);
        const firstRate = json.data.find((row: any) => typeof row.annual_discount_rate === "number")?.annual_discount_rate;
        if (typeof firstRate === "number" && firstRate >= 0 && firstRate < 1) {
          setAnnualDiscountRate(firstRate);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  return (
    <section id="pricing" aria-labelledby="landing-plans" className="scroll-mt-24 border-y border-white/10 bg-[#08111e] py-14 sm:py-20">
      <div className={container}>
        <div className="mb-8 flex flex-col gap-5 sm:mb-10 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-xl">
            <h2 id="landing-plans" className="text-3xl font-bold tracking-tight sm:text-4xl">Planos AgentX 2.0</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
              Escolhe o plano que acompanha o ritmo do teu negócio. Podes começar grátis e evoluir quando precisares.
            </p>
          </div>
          <div
            role="group"
            aria-label="Ciclo de faturação"
            className="inline-flex w-fit items-center rounded-xl border border-white/10 bg-white/[0.04] p-1"
          >
            <button
              type="button"
              aria-pressed={!isAnnual}
              onClick={() => setBillingCycle("monthly")}
              className={
                "rounded-lg px-4 py-2 text-sm font-semibold transition-colors " +
                (!isAnnual ? "bg-emerald-400 text-slate-950 shadow-sm" : "text-slate-300 hover:text-white") +
                " " + focus
              }
            >
              Mensal
            </button>
            <button
              type="button"
              aria-pressed={isAnnual}
              onClick={() => setBillingCycle("annual")}
              className={
                "inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors " +
                (isAnnual ? "bg-emerald-400 text-slate-950 shadow-sm" : "text-slate-300 hover:text-white") +
                " " + focus
              }
            >
              <span>Anual</span>
              <span
                className={
                  "rounded-md px-1.5 py-0.5 text-xs font-bold " +
                  (isAnnual ? "bg-slate-950/15 text-slate-950" : "bg-emerald-400/15 text-emerald-300")
                }
              >
                −{Math.round(annualDiscountRate * 100)}%
              </span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {plans.map((plan) => {
            const displayPrice =
              plan.monthlyPriceMt === null
                ? null
                : isAnnual
                  ? Math.round(plan.monthlyPriceMt * (1 - annualDiscountRate))
                  : plan.monthlyPriceMt;

            return (
              <article
                key={plan.id}
                className={
                  "relative flex h-full flex-col rounded-2xl border p-5 transition-colors " +
                  (plan.highlighted
                    ? "border-emerald-400/60 bg-emerald-400/[0.07] shadow-xl shadow-emerald-950/40"
                    : "border-white/10 bg-white/[0.04] hover:border-white/20")
                }
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-lg font-semibold text-white">{plan.name}</h3>
                  {plan.badge && (
                    <span className="shrink-0 rounded-full bg-emerald-400 px-2.5 py-0.5 text-[11px] font-bold text-slate-950">
                      {plan.badge}
                    </span>
                  )}
                </div>

                <p className="mt-2 min-h-[2.5rem] text-xs leading-relaxed text-slate-300">{plan.tagline}</p>

                <div className="mt-4">
                  {displayPrice === null ? (
                    <p className="text-2xl font-bold tracking-tight text-white">Sob consulta</p>
                  ) : (
                    <>
                      <p className="flex flex-wrap items-baseline gap-x-1.5">
                        <span className="text-3xl font-bold tracking-tight text-white">{formatMt(displayPrice)}</span>
                        <span className="text-sm font-medium text-slate-300">MT/mês</span>
                      </p>
                      <p className="mt-1 min-h-[1rem] text-[11px] text-slate-400">
                        {plan.priceRef && isAnnual && plan.monthlyPriceMt !== null
                          ? `Antes ${formatMt(plan.monthlyPriceMt)} MT · valor ref. anual`
                          : plan.priceRef
                            ? "Valor de referência"
                            : "Sem cartão necessário"}
                      </p>
                    </>
                  )}
                </div>

                <ul className="my-5 flex-1 space-y-2.5 text-sm leading-snug text-slate-200">
                  {plan.features.map((feature) => (
                    <li key={feature} className="flex items-start gap-2">
                      <Check size={15} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Link
                  to="/login"
                  className={(plan.highlighted ? primaryLink : secondaryLink) + " w-full px-4"}
                >
                  <span>{plan.ctaLabel}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              </article>
            );
          })}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-3.5 text-sm text-slate-300">
          <p className="font-semibold text-white">Add-ons opcionais</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {PLAN_ADDONS.map((addon) => (
              <span key={addon.label} className="inline-flex items-baseline gap-1.5">
                <span className="font-semibold text-emerald-300">{addon.price}</span>
                <span>{addon.label}</span>
              </span>
            ))}
          </p>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div className="min-h-[100dvh] bg-[#030712] font-sans text-white selection:bg-emerald-400 selection:text-slate-950">
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#030712]/95 backdrop-blur-xl">
        <nav aria-label="Navegação principal" className={container}>
          <div className="flex min-h-16 items-center justify-between gap-4 py-2">
            <Link to="/" aria-label="AgentX, página inicial" className={"rounded-lg " + focus}>
              <AgentXLogo size="md" inverted />
            </Link>
            <div className="hidden items-center gap-5 lg:flex xl:gap-7">
              {navItems.map(({ href, label }) => (
                <a key={href} href={href} className={"rounded-md text-sm font-medium text-slate-300 hover:text-white " + focus}>{label}</a>
              ))}
              <Link to="/docs" className={"rounded-md text-sm font-semibold text-emerald-300 hover:text-white " + focus}>Documentação</Link>
            </div>
            <div className="hidden items-center gap-4 lg:flex">
              <Link to="/login" className={"rounded-md text-sm font-semibold text-slate-200 hover:text-white " + focus}>Entrar</Link>
              <Link to="/login" className={primaryLink}>Começar grátis</Link>
            </div>
            <button
              type="button"
              aria-label={menuOpen ? "Fechar menu" : "Abrir menu"}
              aria-expanded={menuOpen}
              aria-controls="landing-menu"
              onClick={() => setMenuOpen((open) => !open)}
              className={"grid h-11 w-11 shrink-0 place-items-center rounded-lg border border-white/10 text-slate-200 hover:bg-white/10 lg:hidden " + focus}
            >
              {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
          <div id="landing-menu" hidden={!menuOpen} className="border-t border-white/10 py-2 lg:hidden">
            {navItems.map(({ href, label }) => (
              <a key={href} href={href} onClick={() => setMenuOpen(false)} className={"block rounded-lg px-2 py-3 text-sm font-medium text-slate-200 " + focus}>{label}</a>
            ))}
            <Link to="/docs" onClick={() => setMenuOpen(false)} className={"block rounded-lg px-2 py-3 text-sm font-semibold text-emerald-300 " + focus}>Documentação</Link>
            <div className="mt-2 flex flex-col gap-2 border-t border-white/10 pt-3 pb-1">
              <Link to="/login" onClick={() => setMenuOpen(false)} className={secondaryLink + " w-full"}>Entrar</Link>
              <Link to="/login" onClick={() => setMenuOpen(false)} className={primaryLink + " w-full"}>Começar grátis <ArrowRight size={16} /></Link>
            </div>
          </div>
        </nav>
      </header>

      <main>
        <section aria-labelledby="landing-title" className="relative isolate overflow-hidden border-b border-white/10 py-14 sm:py-20 lg:py-28">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.22),transparent_60%),radial-gradient(ellipse_at_bottom_left,rgba(20,184,166,0.12),transparent_55%)]" />
          <div className={container + " grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14 xl:gap-20"}>
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, ease: "easeOut" }}
              className="min-w-0"
            >
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3.5 py-1.5 text-xs font-bold text-emerald-300 mb-5">
                <Sparkles size={13} /> Feito para Moçambique · M-Pesa · e-Mola · MT
              </span>
              <h1 id="landing-title" className="max-w-3xl text-[2.3rem] font-black leading-[1.06] tracking-tight sm:text-5xl lg:text-6xl">
                Vende pelo WhatsApp <span className="bg-gradient-to-r from-emerald-300 to-teal-300 bg-clip-text text-transparent">como se tivesses uma equipa 24h.</span>
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
                Agente IA humano, catálogo com fotos reais, reservas de stock, validação de comprovativos M-Pesa/e-Mola e relatório diário automático — tudo num só painel.
              </p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Link to="/login" className={primaryLink}>Começar grátis <ArrowRight size={17} aria-hidden="true" /></Link>
                <a href="#modes" className={secondaryLink}>Ver os 9 modos em ação</a>
              </div>
              <p className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs sm:text-sm text-slate-400">
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> Sem cartão necessário</span>
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> Ouve áudios e texto</span>
                <span className="inline-flex items-center gap-1.5"><CheckCircle2 size={14} className="text-emerald-400" /> Pronto em 5 minutos</span>
              </p>
            </motion.div>
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.65, delay: 0.1, ease: "easeOut" }}
              className="min-w-0"
            >
              <SalePreview />
            </motion.div>
          </div>
          <div className={container + " mt-12 sm:mt-16"}>
            <div className="grid grid-cols-2 gap-3 rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-6 lg:grid-cols-4 backdrop-blur-sm">
              {landingStats.map((s) => (
                <div key={s.value} className="px-2 py-1 text-center lg:text-left">
                  <p className="text-lg sm:text-2xl font-black tracking-tight text-emerald-300">{s.value}</p>
                  <p className="mt-1 text-xs sm:text-sm text-slate-300">{s.label}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <LandingNicheShowcase />

        <section id="highlights" aria-labelledby="landing-highlights" className="scroll-mt-24 border-b border-white/10 bg-[#030712] py-16 sm:py-24">
          <div className={container}>
            <div className="max-w-2xl mb-10">
              <h2 id="landing-highlights" className="text-3xl font-black tracking-tight sm:text-4xl">
                Tudo o que precisas para vender sem caos.
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
                Construído a partir de conversas reais de clientes — rápido, seguro e pensado para telemóvel e computador.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {heroHighlights.map(({ icon: Icon, title, detail }, idx) => (
                <motion.article
                  key={title}
                  initial={{ opacity: 0, y: 18 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: idx * 0.05 }}
                  className="group rounded-2xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 transition-all hover:border-emerald-400/40 hover:bg-white/[0.06]"
                >
                  <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-400/10 text-emerald-300 ring-1 ring-emerald-400/20 transition-transform group-hover:scale-105">
                    <Icon size={21} aria-hidden="true" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-white">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{detail}</p>
                </motion.article>
              ))}
            </div>
          </div>
        </section>

        <section id="ai-agent" aria-labelledby="landing-sale" className="scroll-mt-24 py-14 sm:py-20">
          <div className={container}>
            <div className="mb-7 max-w-2xl sm:mb-9">
              <h2 id="landing-sale" className="text-3xl font-bold tracking-tight sm:text-4xl">Da primeira mensagem à entrega.</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">Acompanha a venda do catálogo ao comprovativo no mesmo pedido.</p>
            </div>
            <ol className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {saleSteps.map(({ icon: Icon, title, detail }) => (
                <li key={title} className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:p-6">
                  <Icon size={23} className="text-emerald-300" aria-hidden="true" />
                  <h3 className="mt-3 font-semibold text-white">{title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-300">{detail}</p>
                </li>
              ))}
            </ol>
            <div className="mt-4 flex flex-wrap gap-x-6">
              <Link to="/docs#seller-catalog" className={guideLink}>Ver catálogo e pedidos <ArrowRight size={15} aria-hidden="true" /></Link>
              <Link to="/docs#seller-payments" className={guideLink}>Como rever comprovativos <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
          </div>
        </section>

        <section id="features" aria-labelledby="landing-operations" className="scroll-mt-24 border-y border-white/10 bg-[#08111e] py-14 sm:py-20">
          <div className={container + " grid gap-7 lg:grid-cols-[0.9fr_1.1fr] lg:gap-x-14"}>
            <div>
              <h2 id="landing-operations" className="text-3xl font-bold tracking-tight sm:text-4xl">Vendas e financeiro na mesma equipa.</h2>
              <p className="mt-3 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">
                Cada pessoa trabalha com a própria conta. A fila de tarefas mostra o que precisa de atenção, dos comprovativos pendentes às entregas por concluir.
              </p>
              <Link to="/docs#seller-team" className={guideLink + " mt-3"}>Conhecer funções e tarefas <ArrowRight size={15} aria-hidden="true" /></Link>
            </div>
            <div className="grid min-w-0 gap-3">
              <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
                <UsersRound size={22} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <div>
                  <h3 className="font-semibold text-white">Vendedor e responsável financeiro</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-300">O vendedor gere catálogo, pedidos e entregas. O responsável financeiro abre os comprovativos privados e regista a aprovação ou a rejeição.</p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4 sm:p-5">
                <MessageCircle size={22} className="mt-0.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <div>
                  <h3 className="font-semibold text-white">Avisos pelo WhatsApp</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-300">Configura o número que recebe avisos sobre pagamentos. Quando um envio precisa de atenção, consulta o estado na fila.</p>
                  <Link to="/docs#seller-notices" className={guideLink}>Consultar o guia de avisos <ArrowRight size={15} aria-hidden="true" /></Link>
                </div>
              </div>
            </div>
            <div className="grid gap-3 md:grid-cols-3 lg:col-span-2">
              {operations.map(({ icon: Icon, title, detail, to }) => (
                <Link key={to} to={to} className={"rounded-xl border border-white/10 p-4 hover:border-emerald-400/50 hover:bg-white/5 " + focus}>
                  <span className="flex items-center gap-2 text-sm font-semibold text-white">
                    <Icon size={17} className="shrink-0 text-emerald-300" aria-hidden="true" />
                    <span className="flex-1">{title}</span>
                    <ArrowRight size={15} className="shrink-0 text-emerald-300" aria-hidden="true" />
                  </span>
                  <span className="mt-2 block text-sm leading-relaxed text-slate-300">{detail}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section id="first-test" aria-labelledby="landing-first-test" className="scroll-mt-24 py-14 sm:py-20">
          <div className={container}>
            <div className="mb-7 max-w-2xl sm:mb-9">
              <h2 id="landing-first-test" className="text-3xl font-bold tracking-tight sm:text-4xl">Escolhe o teu primeiro teste.</h2>
              <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">No painel, a área Primeiro teste guia a configuração e indica onde confirmar que o fluxo ficou a funcionar.</p>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {firstTests.map(({ icon: Icon, name, detail, link, label }) => (
                <article key={name} className="flex min-w-0 flex-col rounded-2xl border border-emerald-300/15 bg-emerald-300/[0.04] p-5 sm:p-6">
                  <Icon size={24} aria-hidden="true" className="text-emerald-300" />
                  <h3 className="mt-3 text-lg font-semibold">{name}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-300">{detail}</p>
                  <Link to={link} className={guideLink + " mt-3 self-start"}>{label} <ArrowRight size={15} aria-hidden="true" /></Link>
                </article>
              ))}
            </div>
            <Link to="/docs#first-test" className={guideLink + " mt-4"}><BookOpen size={16} aria-hidden="true" /> Ler os passos do primeiro teste</Link>
          </div>
        </section>

        <Pricing />

        <section id="faq" aria-labelledby="landing-faq" className="scroll-mt-24 border-b border-white/10 py-14 sm:py-20">
          <div className={container + " max-w-4xl"}>
            <div className="mb-8 text-center">
              <h2 id="landing-faq" className="text-3xl font-black tracking-tight sm:text-4xl">Perguntas frequentes</h2>
              <p className="mt-2 text-sm text-slate-300 sm:text-base">Tudo o que precisas saber antes de ligar o teu número.</p>
            </div>
            <div className="space-y-3">
              {faqs.map((item, i) => {
                const isOpen = openFaq === i;
                return (
                  <div key={item.q} className="overflow-hidden rounded-2xl border border-white/10 bg-[#08111e]">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : i)}
                      className={"flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-sm font-bold text-white sm:text-base hover:bg-white/[0.03] " + focus}
                    >
                      <span>{item.q}</span>
                      <ChevronDown size={18} className={`shrink-0 text-emerald-300 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isOpen && (
                      <div className="border-t border-white/10 px-5 py-4 text-sm leading-relaxed text-slate-300">
                        {item.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section aria-labelledby="landing-start" className="bg-[radial-gradient(ellipse_at_center,rgba(16,185,129,0.12),transparent_75%)] py-14 sm:py-20">
          <div className={container + " text-center"}>
            <h2 id="landing-start" className="mx-auto max-w-3xl text-3xl font-bold tracking-tight sm:text-4xl">Experimenta com o teu próprio WhatsApp.</h2>
            <p className="mx-auto mt-3 max-w-lg text-sm leading-relaxed text-slate-300 sm:text-base">Cria a tua conta, liga o número do negócio e abre Primeiro teste no painel.</p>
            <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
              <Link to="/login" className={primaryLink}>Criar conta grátis <ArrowRight size={17} aria-hidden="true" /></Link>
              <Link to="/docs" className={secondaryLink}>Explorar a documentação</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-white/10 py-8">
        <div className={container + " flex flex-col gap-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between"}>
          <Link to="/" aria-label="AgentX, página inicial" className={"w-fit rounded-lg " + focus}><AgentXLogo size="md" inverted /></Link>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <Link to="/docs#messages-inbox" className={"rounded-md text-sm text-slate-300 hover:text-white " + focus}>Conversas e atendimento</Link>
            <Link to="/docs#schedule-messages" className={"rounded-md text-sm text-slate-300 hover:text-white " + focus}>Mensagens e publicações</Link>
            <Link to="/terms" className={"rounded-md text-sm text-slate-300 hover:text-white " + focus}>Termos de Uso</Link>
            <Link to="/privacy" className={"rounded-md text-sm text-slate-300 hover:text-white " + focus}>Política de Privacidade</Link>
          </div>
          <p className="text-sm text-slate-400">© {new Date().getFullYear()} AgentX</p>
        </div>
      </footer>
    </div>
  );
}
