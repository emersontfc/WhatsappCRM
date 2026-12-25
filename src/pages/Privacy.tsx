import { useEffect } from "react";
import { Link } from "react-router-dom";
import AgentXLogo from "../components/AgentXLogo";

export default function Privacy() {
  useEffect(() => {
    document.title = "Política de Privacidade — AgentX";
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
              Política de Privacidade — AgentX
            </h1>
            <p className="mt-3 text-sm text-slate-400">
              Data de entrada em vigor: <strong className="text-slate-200">25 de dezembro de 2026</strong> · Operador:{" "}
              <strong className="text-slate-200">AgentX 2.0 by Kazix</strong> ({" "}
              <a href="https://agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                https://agentx.kazix.site
              </a>
              ), Maputo, Moçambique
            </p>
          </div>

          <div className="mt-8 space-y-8 text-sm leading-7 text-slate-300 sm:text-base">
            <section>
              <h2 className="text-xl font-semibold text-white">1. Introdução e responsável pelo tratamento</h2>
              <p className="mt-3">
                Esta Política de Privacidade explica como a plataforma <strong className="text-slate-100">AgentX 2.0 by Kazix</strong>,
                operada a partir de Maputo, Moçambique e acessível em{" "}
                <a href="https://agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  https://agentx.kazix.site
                </a>
                , recolhe, utiliza, armazena e protege os dados pessoais dos seus utilizadores e dos clientes geridos através do serviço.
                Para qualquer questão relacionada com privacidade, podes contactar-nos através de{" "}
                <a href="mailto:suporte@agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  suporte@agentx.kazix.site
                </a>
                .
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">2. Dados que recolhemos</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li>
                  <strong className="text-slate-100">Dados da conta:</strong> endereço de e-mail, nome e identificadores de autenticação
                  fornecidos no registo ou início de sessão na plataforma.
                </li>
                <li>
                  <strong className="text-slate-100">Dados operacionais geridos pelo titular do negócio:</strong> mensagens e contactos do
                  WhatsApp, pedidos, encomendas, marcações e registos de atividade introduzidos ou recebidos no âmbito do atendimento
                  ao cliente do teu negócio.
                </li>
                <li>
                  <strong className="text-slate-100">Dados da integração opcional com Google Calendar:</strong> quando escolhes ligar a tua
                  conta Google através de OAuth, acedemos apenas ao endereço de e-mail da conta Google ligada e aos eventos de calendário
                  necessários para sincronizar marcações.
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">3. Como utilizamos os dados</h2>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li>Prestar, operar e manter as funcionalidades de CRM, automação de WhatsApp, gestão de pedidos e agenda.</li>
                <li>Sincronizar marcações criadas, atualizadas ou canceladas no AgentX com o Google Calendar do titular da conta, quando ativado.</li>
                <li>Autenticar utilizadores, prevenir abuso ou acesso não autorizado e cumprir obrigações legais aplicáveis.</li>
                <li>Fornecer suporte técnico e comunicar alterações relevantes ao serviço.</li>
              </ul>
            </section>

            <section className="rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-5">
              <h2 className="text-xl font-semibold text-emerald-200">
                4. Política de Dados de Utilizador dos Serviços de API Google (Limited Use)
              </h2>
              <p className="mt-3 text-slate-200">
                A utilização e a transferência pelo AgentX para qualquer outra aplicação de informações recebidas das APIs da Google cumprem a{" "}
                <a
                  href="https://developers.google.com/terms/api-services-user-data-policy"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white"
                >
                  Google API Services User Data Policy
                </a>
                , incluindo os requisitos de <strong className="text-white">Utilização Limitada (Limited Use)</strong>.
              </p>
              <ul className="mt-3 list-disc space-y-2 pl-5 text-slate-300">
                <li>
                  Solicitamos apenas os âmbitos estritamente necessários:{" "}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-emerald-200">calendar.events</code> e{" "}
                  <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-emerald-200">userinfo.email</code>, exclusivamente para criar,
                  atualizar e remover eventos de marcação solicitados pela conta ligada e identificar o e-mail conectado.
                </li>
                <li>
                  <strong className="text-slate-100">Nunca vendemos</strong> dados de utilizadores Google nem os partilhamos com terceiros
                  para fins comerciais.
                </li>
                <li>
                  <strong className="text-slate-100">Nunca utilizamos</strong> dados de utilizadores Google para publicidade, direcionamento
                  de anúncios ou para desenvolver, melhorar ou treinar modelos generalizados de inteligência artificial ou machine learning. A sincronização com o Google Calendar é estritamente determinística e isolada: <strong className="text-slate-100">nenhum dado das APIs Google Workspace é enviado para o Gemini nem para qualquer outro modelo de IA/ML</strong>.
                </li>
                <li>
                  Podes revogar o acesso da integração Google a qualquer momento na página{" "}
                  <Link to="/connectors" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                    /connectors
                  </Link>{" "}
                  do AgentX ou diretamente nas permissões da tua{" "}
                  <a
                    href="https://myaccount.google.com/permissions"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white"
                  >
                    Conta Google
                  </a>
                  .
                </li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">5. Armazenamento e segurança</h2>
              <p className="mt-3">Protegemos os dados sensíveis e as credenciais Google OAuth através dos seguintes mecanismos técnicos:</p>
              <ul className="mt-3 list-disc space-y-2 pl-5">
                <li><strong className="text-slate-100">Encriptação em trânsito:</strong> toda a comunicação entre cliente, servidor, base de dados e APIs da Google utiliza HTTPS/TLS.</li>
                <li><strong className="text-slate-100">Encriptação em repouso:</strong> os tokens OAuth do Google Calendar (<code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-emerald-200">access_token</code> e <code className="rounded bg-white/10 px-1.5 py-0.5 text-xs text-emerald-200">refresh_token</code>) são armazenados com encriptação <strong className="text-slate-100">AES-256-CBC</strong> a nível de aplicação, exclusivamente no servidor e nunca expostos no navegador.</li>
                <li><strong className="text-slate-100">Isolamento multi-tenant:</strong> os dados são armazenados em Supabase PostgreSQL com políticas de <strong className="text-slate-100">Row Level Security (RLS)</strong>, garantindo que cada organização acede apenas aos seus próprios registos.</li>
              </ul>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">6. Retenção e eliminação de dados</h2>
              <p className="mt-3">
                Conservamos os dados apenas durante o período em que a tua conta permanecer ativa ou conforme necessário para prestar o serviço
                e cumprir obrigações legais. Quando desligas o Google Calendar em{" "}
                <Link to="/connectors" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  /connectors
                </Link>
                , deixamos imediatamente de aceder à tua agenda e removemos as credenciais de ligação armazenadas.
              </p>
              <p className="mt-3">
                Para pedir acesso, retificação, exportação ou eliminação definitiva dos teus dados pessoais ou da tua conta, envia um e-mail para{" "}
                <a href="mailto:suporte@agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  suporte@agentx.kazix.site
                </a>
                . Responderemos no menor prazo razoável.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">7. Alterações a esta política</h2>
              <p className="mt-3">
                Podemos atualizar esta Política de Privacidade periodicamente para refletir melhorias no serviço ou alterações legais.
                A data de entrada em vigor no topo da página será sempre atualizada quando ocorrerem modificações.
              </p>
            </section>

            <section>
              <h2 className="text-xl font-semibold text-white">8. Contacto</h2>
              <p className="mt-3">
                AgentX 2.0 by Kazix — Maputo, Moçambique<br />
                E-mail:{" "}
                <a href="mailto:suporte@agentx.kazix.site" className="text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 hover:text-white">
                  suporte@agentx.kazix.site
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
            <Link to="/terms" className="text-slate-300 hover:text-white">
              Termos de Utilização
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
