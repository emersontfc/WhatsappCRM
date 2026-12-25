export interface ResendSendOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

export interface EmailLayoutOptions {
  preheader: string;
  badge: string;
  badgeColor?: string;
  badgeBg?: string;
  title: string;
  greeting: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaUrl: string;
  expiryNote: string;
  securityNote: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getAppUrl(): string {
  return (process.env.APP_URL || "https://agentx.kazix.site").replace(/\/+$/, "");
}

export function renderAgentXEmail(opts: EmailLayoutOptions): string {
  const appUrl = getAppUrl();
  const logoUrl = `${appUrl}/agentx-mark-v2.svg`;
  const badgeColor = opts.badgeColor || "#047857";
  const badgeBg = opts.badgeBg || "#ecfdf5";
  const year = new Date().getFullYear();

  return `<!DOCTYPE html>
<html lang="pt-MZ">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="color-scheme" content="light" />
  <meta name="supported-color-schemes" content="light" />
  <title>${escapeHtml(opts.title)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;color:#0f172a;">
  <!-- Preheader -->
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">
    ${escapeHtml(opts.preheader)}
  </div>

  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;background-color:#ffffff;border-radius:20px;overflow:hidden;border:1px solid #e2e8f0;box-shadow:0 10px 30px rgba(15,23,42,0.06);">
          <!-- Top Emerald Accent Bar -->
          <tr>
            <td style="height:5px;background:linear-gradient(90deg,#059669 0%,#10b981 55%,#0f172a 100%);font-size:0;line-height:0;">&nbsp;</td>
          </tr>

          <!-- Brand Header -->
          <tr>
            <td style="padding:32px 36px 20px 36px;border-bottom:1px solid #f1f5f9;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td style="vertical-align:middle;padding-right:12px;">
                    <img src="${logoUrl}" width="40" height="40" alt="AgentX" style="display:block;border-radius:10px;border:0;" />
                  </td>
                  <td style="vertical-align:middle;">
                    <div style="font-size:22px;font-weight:900;letter-spacing:-0.02em;color:#0f172a;line-height:1;">
                      Agent<span style="color:#059669;">X</span>
                      <span style="display:inline-block;margin-left:6px;padding:2px 6px;border-radius:6px;background-color:#ecfdf5;border:1px solid #a7f3d0;color:#059669;font-size:10px;font-weight:800;letter-spacing:0.04em;vertical-align:middle;">2.0</span>
                    </div>
                    <div style="font-size:10px;font-weight:700;letter-spacing:0.14em;color:#64748b;text-transform:uppercase;margin-top:4px;">
                      BY <span style="color:#0f172a;">KAZIX</span>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:32px 36px 28px 36px;">
              <div style="display:inline-block;padding:5px 11px;border-radius:999px;background-color:${badgeBg};color:${badgeColor};font-size:11px;font-weight:700;letter-spacing:0.05em;text-transform:uppercase;margin-bottom:16px;">
                ${escapeHtml(opts.badge)}
              </div>

              <h1 style="margin:0 0 14px 0;font-size:24px;font-weight:800;line-height:1.25;letter-spacing:-0.02em;color:#0f172a;">
                ${escapeHtml(opts.title)}
              </h1>

              <p style="margin:0 0 12px 0;font-size:15px;line-height:1.6;color:#334155;">
                ${opts.greeting}
              </p>

              <div style="font-size:15px;line-height:1.65;color:#475569;margin-bottom:28px;">
                ${opts.bodyHtml}
              </div>

              <!-- CTA Button -->
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 24px 0;">
                <tr>
                  <td align="center" style="border-radius:12px;background-color:#059669;">
                    <a href="${escapeHtml(opts.ctaUrl)}" target="_blank" rel="noopener noreferrer"
                      style="display:inline-block;padding:15px 30px;font-size:15px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px;letter-spacing:0.01em;">
                      ${escapeHtml(opts.ctaLabel)} &rarr;
                    </a>
                  </td>
                </tr>
              </table>

              <!-- Expiry / Info Box -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin-bottom:20px;">
                <tr>
                  <td style="padding:14px 16px;font-size:13px;line-height:1.5;color:#475569;">
                    <strong style="color:#0f172a;">&#9201; Validade:</strong> ${escapeHtml(opts.expiryNote)}
                  </td>
                </tr>
              </table>

              <!-- Fallback Link -->
              <p style="margin:0;font-size:12px;line-height:1.55;color:#64748b;">
                Se o botão não abrir automaticamente, usa este
                <a href="${escapeHtml(opts.ctaUrl)}" style="color:#059669;font-weight:600;text-decoration:underline;">link direto de acesso</a>.
              </p>
            </td>
          </tr>

          <!-- Security Footer -->
          <tr>
            <td style="padding:20px 36px 28px 36px;background-color:#f8fafc;border-top:1px solid #e2e8f0;">
              <p style="margin:0 0 12px 0;font-size:12px;line-height:1.5;color:#64748b;">
                &#128274; ${escapeHtml(opts.securityNote)}
              </p>
              <p style="margin:0;font-size:11px;line-height:1.5;color:#94a3b8;">
                &copy; ${year} <strong style="color:#64748b;">AgentX by Kazix</strong> &middot; CRM, Vendas e IA para WhatsApp em Moçambique<br />
                <a href="${appUrl}" style="color:#059669;text-decoration:none;">agentx.kazix.site</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendResendEmail(opts: ResendSendOptions): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    console.warn("[EmailService] RESEND_API_KEY não configurada — email não enviado.");
    return false;
  }

  const from = process.env.ALERT_EMAIL_FROM?.trim() || "AgentX <alertas@agentx.kazix.site>";
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [opts.to],
      subject: opts.subject,
      html: opts.html,
      ...(opts.text ? { text: opts.text } : {}),
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    console.warn("[EmailService] Resend API error:", res.status, body.slice(0, 240));
    return false;
  }
  return true;
}

export async function sendVerificationEmail(params: {
  to: string;
  name?: string;
  confirmUrl: string;
}): Promise<boolean> {
  const safeName = params.name?.trim() ? ` ${escapeHtml(params.name.trim())}` : "";
  const html = renderAgentXEmail({
    preheader: "Confirma o teu email para ativar a tua conta no AgentX 2.0.",
    badge: "Confirmação de Conta",
    title: "Confirma o teu email",
    greeting: `Olá<strong>${safeName}</strong>, bem-vindo ao AgentX!`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;">A tua conta foi criada com sucesso. Para começar a ligar o teu WhatsApp, gerir vendas, marcações e o teu agente de IA, confirma primeiro o teu endereço de email.</p>
      <p style="margin:0;">O teu <strong>Plano Free</strong> já está pronto para começares sem cartão de crédito.</p>
    `,
    ctaLabel: "Confirmar o meu email",
    ctaUrl: params.confirmUrl,
    expiryNote: "Este link é único e expira em 24 horas.",
    securityNote: "Se não criaste uma conta no AgentX, podes ignorar este email com segurança — nenhuma conta será ativada.",
  });

  const sent = await sendResendEmail({
    to: params.to,
    subject: "Confirma o teu email — AgentX 2.0",
    html,
    text: `Olá${params.name ? ` ${params.name}` : ""}, confirma o teu email no AgentX: ${params.confirmUrl}`,
  });
  if (sent) {
    console.log(`[EmailService] Verification email sent to ${params.to}`);
  }
  return sent;
}

export async function sendPasswordResetEmail(params: {
  to: string;
  name?: string;
  resetUrl: string;
}): Promise<boolean> {
  const safeName = params.name?.trim() ? ` ${escapeHtml(params.name.trim())}` : "";
  const html = renderAgentXEmail({
    preheader: "Usa este link seguro para redefinir a palavra-passe da tua conta AgentX.",
    badge: "Recuperação de Acesso",
    badgeColor: "#b45309",
    badgeBg: "#fef3c7",
    title: "Redefinir palavra-passe",
    greeting: `Olá<strong>${safeName}</strong>,`,
    bodyHtml: `
      <p style="margin:0 0 12px 0;">Recebemos um pedido para redefinir a palavra-passe da tua conta no <strong>AgentX</strong>.</p>
      <p style="margin:0;">Clica no botão abaixo para escolheres uma nova palavra-passe segura e voltares a aceder ao teu painel.</p>
    `,
    ctaLabel: "Criar nova palavra-passe",
    ctaUrl: params.resetUrl,
    expiryNote: "Este link só pode ser utilizado uma vez e expira em 1 hora.",
    securityNote: "Se não pediste a alteração da palavra-passe, ignora este email. A tua palavra-passe atual continuará protegida.",
  });

  const sent = await sendResendEmail({
    to: params.to,
    subject: "Redefinir palavra-passe — AgentX 2.0",
    html,
    text: `Redefine a tua palavra-passe no AgentX: ${params.resetUrl}`,
  });
  if (sent) {
    console.log(`[EmailService] Password reset email sent to ${params.to}`);
  }
  return sent;
}

export async function sendPlanExpiryEmail(params: {
  to: string;
  name?: string;
  planName: string;
  daysLeft: number;
  expiresAtLabel: string;
}): Promise<boolean> {
  const appUrl = getAppUrl();
  const safeName = params.name?.trim() ? ` ${escapeHtml(params.name.trim())}` : "";
  const safePlan = escapeHtml(params.planName);
  const isExpired = params.daysLeft < 0;
  const isUrgent = params.daysLeft <= 1;

  const badge = isExpired
    ? "Plano Expirado"
    : isUrgent
      ? "Aviso Urgente"
      : "Lembrete de Renovação";
  const badgeColor = isExpired ? "#be123c" : isUrgent ? "#b45309" : "#047857";
  const badgeBg = isExpired ? "#ffe4e6" : isUrgent ? "#fef3c7" : "#ecfdf5";

  const title = isExpired
    ? `O teu plano ${params.planName} expirou`
    : params.daysLeft === 0
      ? `O teu plano ${params.planName} expira hoje`
      : params.daysLeft === 1
        ? `O teu plano ${params.planName} expira amanhã`
        : `Faltam ${params.daysLeft} dias para renovar o teu plano`;

  const bodyHtml = isExpired
    ? `<p style="margin:0 0 12px 0;">A validade do teu plano <strong>${safePlan}</strong> terminou em <strong>${escapeHtml(params.expiresAtLabel)}</strong> e a conta voltou temporariamente ao Plano Free.</p><p style="margin:0;">Renova agora em poucos segundos via <strong>M-Pesa</strong> ou <strong>e-Mola</strong> para reativar todos os teus limites e automações sem perder os teus dados.</p>`
    : `<p style="margin:0 0 12px 0;">O teu plano <strong>${safePlan}</strong> no <strong>AgentX</strong> está previsto terminar em <strong>${escapeHtml(params.expiresAtLabel)}</strong>.</p><p style="margin:0;">Para evitar qualquer interrupção nas tuas respostas automáticas, pedidos e agenda do WhatsApp, renova antecipadamente via <strong>M-Pesa</strong> ou <strong>e-Mola</strong>.</p>`;

  const html = renderAgentXEmail({
    preheader: title,
    badge,
    badgeColor,
    badgeBg,
    title,
    greeting: `Olá<strong>${safeName}</strong>,`,
    bodyHtml,
    ctaLabel: isExpired ? "Reativar o meu plano" : "Renovar agora",
    ctaUrl: `${appUrl}/plans`,
    expiryNote: isExpired
      ? "Os teus contactos, histórico e catálogo continuam guardados em segurança."
      : `Data de renovação: ${params.expiresAtLabel} (hora de Maputo).`,
    securityNote: "Recebeste este aviso automático porque tens um plano ativo ou recentemente expirado no AgentX.",
  });

  const sent = await sendResendEmail({
    to: params.to,
    subject: `${isExpired ? "⚠️" : isUrgent ? "⏰" : "📅"} ${title} — AgentX 2.0`,
    html,
    text: `Olá${params.name ? ` ${params.name}` : ""}, ${title} (${params.expiresAtLabel}). Renova em: ${appUrl}/plans`,
  });
  if (sent) {
    console.log(`[EmailService] Plan expiry email (${params.daysLeft}d) sent to ${params.to}`);
  }
  return sent;
}
