import { useEffect } from "react";
import { Link } from "react-router-dom";
import AgentXLogo from "../components/AgentXLogo";

export default function Terms() {
  useEffect(() => {
    document.title = "Termos de Utilização — AgentX";
  }, []);

  return (
    <div className="min-h-screen bg-[#030712] text-slate-200 selection:bg-emerald-400/30 selection:text-emerald-100">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#030712]/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link to="/" className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400">
            <AgentXLogo size="md" inverted />
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-white/5 px-3.5 py-2 text-sm font-medium text-slate-200 transition hover:border-emerald-400/50 hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-emerald-400"
          >
            <svg aria-hidden="true" className="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5" />
              <path d="m12 19-7-7 7-7" />
            </svg>
            Voltar ao início
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12 sm:py-16">
        <article className="rounded-2xl border border-white/10 bg-[#08111e] p-6 shadow-2xl sm:p-10">
          <div className="border-b border-white/10 pb-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-emerald-300">
              AgentX 2.0 by Kazix
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Termos de Utilização — AgentX
            </h1>
            <p className="mt-3 text-sm text-slate-400">
              Data de entrada em vigor: <strong className="text-slate-200">19 de dezembro de 2026</strong> · Operador:{" "}
              <strong className="text-slate-200">AgentX 2.0 by Kazix</strong> ({" "}
              <a href="https://agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                https://agentx.kazix.site
              </a>
              ), Maputo, Moçambique
            </p>
          </div>

          <div className="mt-8 space-y-8 text-sm leading-7 text-slate-300 sm:text-base">
            <section>
              <h2 className="text-xl font-semibold text-white">1. Aceitação dos termos</h2>
              <p className="mt-3">
                Ao aceder ou utilizar a plataforma <strong className="text-slate-100">AgentX 2.0 by Kazix</strong> ({" "}
                <a href="https://agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  https://agentx.kazix.site
                </a>
                ), concordas em cumprir estes Termos de Utilização e a nossa{" "}
                <Link to="/privacy" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  Política de Privacidade
                </Link>
                . Se não concordares com qualquer parte destes termos, não deves utilizar o serviço.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">2. Descrição do serviço</h2>
              <p className="mt-3">
                O AgentX é uma plataforma SaaS de gestão de relacionamento com clientes (CRM) e automação comercial que oferece
                atendimento e automação via WhatsApp, gestão de contactos, pedidos e encomendas, agendamento de marcações e
                integrações opcionais de terceiros, incluindo o <strong className="text-slate-100">Google Calendar</strong>.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">3. Responsabilidade da conta</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li>És responsável por manter a confidencialidade das credenciais da tua conta e de todas as atividades realizadas com ela.</li>
                <li>Deves fornecer informações corretas e atualizadas e notificar-nos em caso de acesso não autorizado ou suspeita de violação de segurança.</li>
                <li>O titular da conta é responsável por garantir que tem base legal e consentimento adequado para contactar e tratar dados dos seus clientes.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">4. Utilização aceitável</h2>
              <p className="mt-3">Ao utilizar o AgentX, comprometes-te a não:</p>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li>Enviar spam, mensagens não solicitadas em massa ou comunicações enganosas através do WhatsApp ou de outros canais ligados.</li>
                <li>Praticar fraude, burla, phishing, assédio ou qualquer atividade ilegal ou prejudicial a terceiros.</li>
                <li>Tentar aceder a contas, dados ou sistemas de outros utilizadores, nem comprometer a segurança ou disponibilidade da plataforma.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">5. Integrações de terceiros</h2>
              <p className="mt-3">
                O serviço pode integrar-se com plataformas externas como o <strong className="text-slate-100">WhatsApp</strong> e o{" "}
                <strong className="text-slate-100">Google Calendar</strong>. O uso dessas integrações está igualmente sujeito aos termos e
                políticas dos respetivos fornecedores. Não nos responsabilizamos por interrupções, limites ou alterações impostas por
                serviços de terceiros. Podes desligar integrações opcionais a qualquer momento nas definições da plataforma (por exemplo, em{" "}
                <Link to="/connectors" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  /connectors
                </Link>
                ).
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">6. Planos e pagamentos</h2>
              <p className="mt-3">
                O acesso a determinadas funcionalidades ou limites de utilização pode depender do plano subscrito. Os valores, condições
                de ativação e renovação aplicáveis são apresentados no momento da contratação ou atualização do plano. O não pagamento ou
                a violação destes termos pode resultar na suspensão temporária ou definitiva do acesso.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">7. Disponibilidade e limitação de responsabilidade</h2>
              <p className="mt-3">
                Trabalhamos para manter o AgentX disponível e fiável, mas o serviço é prestado «tal como está», sem garantia de
                disponibilidade ininterrupta ou isenção total de erros. Na máxima extensão permitida por lei, a AgentX 2.0 by Kazix não
                responde por lucros cessantes, perdas indiretas ou falhas decorrentes de serviços externos, ligações de rede ou utilização
                indevida da plataforma.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">8. Alterações aos termos</h2>
              <p className="mt-3">
                Podemos rever estes Termos de Utilização periodicamente. As alterações entram em vigor após a publicação da versão atualizada
                nesta página, indicada pela nova data de entrada em vigor. A continuação da utilização do serviço após a publicação implica
                a aceitação dos termos revistos.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">9. Contacto</h2>
              <p className="mt-3">
                Para dúvidas, reclamações ou pedidos relacionados com estes termos, contacta:<br />
                AgentX 2.0 by Kazix — Maputo, Moçambique<br />
                E-mail:{" "}
                <a href="mailto:emersontorres42@gmail.com" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  emersontorres42@gmail.com
                </a>
              </p>
            </section>
          </div>
        </article>
      </main>

      <footer className="border-t border-white/10 py-8 text-center text-xs text-slate-400">
        <div className="mx-auto flex max-w-4xl flex-col items-center justify-between gap-3 px-6 sm:flex-row">
          <p>© 2026 AgentX 2.0 by Kazix. Maputo, Moçambique.</p>
          <div className="flex items-center gap-5">
            <Link to="/privacy" className="text-slate-300 hover:text-white">
              Política de Privacidade
            </Link>
            <Link to="/" className="text-slate-300 hover:text-white">
              Início
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
