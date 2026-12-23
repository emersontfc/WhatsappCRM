import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import {
  Building2,
  Car,
  GraduationCap,
  Pill,
  Scissors,
  Stethoscope,
  Store,
  UtensilsCrossed,
  Sparkles,
} from "lucide-react";

interface DemoNiche {
  id: string;
  label: string;
  icon: typeof Store;
  tagline: string;
  customerMsg: string;
  botMsg: string;
  botMeta?: string;
  badge: string;
}

const DEMO_NICHES: DemoNiche[] = [
  {
    id: "retail",
    label: "Comércio",
    icon: Store,
    badge: "Foto + Reserva + M-Pesa",
    tagline: "Envia foto real do produto, reserva stock e pede o comprovativo.",
    customerMsg: "quero o iphone 11 pro",
    botMsg: "Tenho o iPhone 11 Pro (256GB Dual Sim) por 15 000 MT — 3 em stock. Queres que eu reserve uma unidade?",
    botMeta: "📷 Foto real anexada · Pagamento M-Pesa / e-Mola",
  },
  {
    id: "pharmacy",
    label: "Farmácia",
    icon: Pill,
    badge: "Stock Crítico + Receita",
    tagline: "Controla validade e encaminha receitas médicas para um farmacêutico.",
    customerMsg: "tem amoxicilina 500mg?",
    botMsg: "Sim! Temos Amoxicilina 500mg em stock (Val.: 2027-06). Como exige receita médica, já avisei a nossa equipa farmacêutica para confirmar contigo.",
    botMeta: "⚠️ Exige receita médica · Transferência humana",
  },
  {
    id: "real_estate",
    label: "Imobiliária",
    icon: Building2,
    badge: "Fotos + Visitas",
    tagline: "Qualifica zona/orçamento, envia fotos e marca visitas pelo WhatsApp.",
    customerMsg: "procuro T3 na Polana",
    botMsg: "Tenho um Apartamento T3 na Polana (120 m², 2 WC) disponível para arrendamento. Queres agendar uma visita para esta semana?",
    botMeta: "📷 Fotos do imóvel · Arrendamento · T3",
  },
  {
    id: "clinic",
    label: "Clínica",
    icon: Stethoscope,
    badge: "Agenda + Lembretes",
    tagline: "Acolhe o paciente, informa consultas e envia lembretes 24h e 2h antes.",
    customerMsg: "quero marcar consulta de clínica geral",
    botMsg: "Com certeza! A Consulta de Clínica Geral dura 30 min e temos disponibilidade com o Dr. Carlos. Qual o melhor dia para ti?",
    botMeta: "🩺 Lembrete automático 24h e 2h antes",
  },
  {
    id: "auto",
    label: "Oficina",
    icon: Car,
    badge: "Peças + Revisões",
    tagline: "Identifica modelo, orçamento de peças e marcação da revisão.",
    customerMsg: "filtro de óleo para corolla 2018",
    botMsg: "Temos o filtro original Bosch compatível com Toyota Corolla 2015–2022. Queres levar só a peça ou marcar a revisão com instalação?",
    botMeta: "🔧 Compatível 2015–2022 · Inclui instalação: opcional",
  },
  {
    id: "education",
    label: "Escola",
    icon: GraduationCap,
    badge: "Cursos + Propinas",
    tagline: "Tira dúvidas de turmas, capta inscrições e lembra propinas.",
    customerMsg: "quanto custa o curso de Excel?",
    botMsg: "O Curso de Excel Profissional dura 6 semanas (turno noite, com certificado). Posso ajudar-te a fazer a inscrição agora?",
    botMeta: "🎓 Duração: 6 semanas · Turno: Noite",
  },
  {
    id: "restaurant",
    label: "Restaurante",
    icon: UtensilsCrossed,
    badge: "Cardápio + Entrega",
    tagline: "Apresenta pratos, tempo de preparo e confirma pedidos por M-Pesa/e-Mola.",
    customerMsg: "que pratos têm hoje?",
    botMsg: "Hoje temos Frango à Zambeziana c/ Arroz (preparo 25 min, serve 2 pessoas) entre outros pratos. Queres pedir para entrega ou levantamento?",
    botMeta: "🍽️ Preparo: 25 min · Serve: 2 pessoas",
  },
  {
    id: "salon",
    label: "Barbearia & Salão",
    icon: Scissors,
    badge: "Agenda da Equipa",
    tagline: "Horários por profissional e link direto de marcação online.",
    customerMsg: "têm vaga para corte hoje?",
    botMsg: "Temos sim! Diz-me a que horas preferes e qual profissional queres escolher que eu trato da marcação.",
    botMeta: "✂️ Agenda integrada por profissional",
  },
];

export function LandingNicheShowcase() {
  const [activeId, setActiveId] = useState<string>(DEMO_NICHES[0].id);
  const current = DEMO_NICHES.find((n) => n.id === activeId) || DEMO_NICHES[0];

  return (
    <section
      id="modes"
      aria-labelledby="landing-modes-title"
      className="scroll-mt-24 border-b border-white/10 bg-[#050b16] py-16 sm:py-24 overflow-hidden"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-300">
            <Sparkles size={13} /> 9 Modos de Negócio Prontos
          </span>
          <h2 id="landing-modes-title" className="mt-4 text-3xl font-black tracking-tight text-white sm:text-4xl">
            O AgentX transforma-se no teu setor em 1 clique.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
            Menus, campos do catálogo, relatórios e a própria inteligência do agente adaptam-se automaticamente ao teu negócio. Experimenta abaixo:
          </p>
        </div>

        {/* Interactive pill selector */}
        <div className="mt-8 flex flex-wrap gap-2">
          {DEMO_NICHES.map((niche) => {
            const Icon = niche.icon;
            const active = niche.id === activeId;
            return (
              <button
                key={niche.id}
                type="button"
                onClick={() => setActiveId(niche.id)}
                className={`relative inline-flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs sm:text-sm font-semibold transition-all min-h-[42px] ${
                  active
                    ? "border-emerald-400/60 text-white"
                    : "border-white/10 bg-white/[0.03] text-slate-300 hover:bg-white/[0.07] hover:text-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="activeNichePill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 -z-10 rounded-xl bg-emerald-500/20"
                  />
                )}
                <Icon size={15} className={active ? "text-emerald-300" : "text-slate-400"} />
                <span>{niche.label}</span>
              </button>
            );
          })}
        </div>

        {/* Live animated preview card */}
        <div className="mt-8 grid items-center gap-6 lg:grid-cols-12 rounded-3xl border border-white/10 bg-gradient-to-br from-white/[0.06] to-white/[0.02] p-5 sm:p-8 backdrop-blur-sm">
          <div className="lg:col-span-5 min-w-0">
            <AnimatePresence mode="wait">
              <motion.div
                key={current.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.24 }}
                className="space-y-3"
              >
                <span className="inline-block rounded-full bg-emerald-400/15 px-3 py-1 text-[11px] font-bold text-emerald-300">
                  {current.badge}
                </span>
                <h3 className="text-2xl font-black text-white">{current.label}</h3>
                <p className="text-sm sm:text-base leading-relaxed text-slate-300">
                  {current.tagline}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="lg:col-span-7 min-w-0">
            <div className="rounded-2xl border border-white/10 bg-[#0b141a] p-4 sm:p-5 shadow-2xl">
              <div className="mb-3 flex items-center gap-2 border-b border-white/10 pb-2.5">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <span className="text-xs font-bold text-slate-200">WhatsApp — Modo {current.label}</span>
              </div>
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, scale: 0.98 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.25 }}
                  className="space-y-3 text-xs sm:text-sm"
                >
                  <div className="ml-auto max-w-[85%] rounded-2xl rounded-tr-sm bg-[#005c4b] px-3.5 py-2.5 text-white shadow-xs">
                    {current.customerMsg}
                  </div>
                  <div className="mr-auto max-w-[92%] rounded-2xl rounded-tl-sm bg-[#202c33] px-3.5 py-2.5 text-slate-100 shadow-xs space-y-1.5">
                    <p className="leading-relaxed">{current.botMsg}</p>
                    {current.botMeta && (
                      <p className="border-t border-white/10 pt-1.5 text-[11px] font-medium text-emerald-300">
                        {current.botMeta}
                      </p>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
