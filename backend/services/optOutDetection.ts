export type OptOutLevel = 'hard' | 'soft' | 'none';

const HARD_SINGLE_WORDS = new Set([
  'stop', 'parar', 'pare', 'sair', 'descadastrar',
  'remover', 'unsubscribe', 'basta', 'chega'
]);

const NON_COMM_EXCLUDE = /\b(dor|sangramento|febre|tosse|vomito|vómito|boleto|recibo|fatura|factura|pedido|consulta|marcacao|marcação|lista de espera|medicamento|remedio|remédio)\b/i;

const HARD_PHRASE = /\b(parar|pare|stop|sair|tirar|tira-me|remover|remove-me|remova-me|descadastrar|desinscrever|bloquear|nao quero mais|não quero mais|deixa de mandar|nao me mande|não me mande|nao me envie|não me envie)\b.{0,28}\b(mensagem|mensagens|msgs|lista|contactos|contatos|grupo|promocoes|promoções|novidades|avisos|whatsapp|publicidade)\b/i;

const SOFT_PHRASE = /\b(me deixa em paz|deixa-me em paz|deixa estar|nao me interessa mais|não me interessa mais|cancelar a subscricao|cancelar a subscrição|nao tenho interesse|não tenho interesse|chega de propaganda)\b/i;

function stripAgentHeader(text: string): string {
  return text.replace(/^\*[^*\n]{1,40}:\*\s*\n?/, '').trim();
}

function normalize(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.!?,;:]+$/g, '')
    .trim();
}

export function detectOptOut(rawText: string): OptOutLevel {
  if (!rawText || typeof rawText !== 'string') return 'none';
  const candidates = [rawText, stripAgentHeader(rawText)];

  for (const c of candidates) {
    const clean = normalize(c);
    if (!clean) continue;
    if (NON_COMM_EXCLUDE.test(clean)) continue;
    if (HARD_SINGLE_WORDS.has(clean)) return 'hard';
    if (HARD_PHRASE.test(clean)) return 'hard';
  }
  for (const c of candidates) {
    const clean = normalize(c);
    if (!clean || NON_COMM_EXCLUDE.test(clean)) continue;
    if (SOFT_PHRASE.test(clean)) return 'soft';
  }
  return 'none';
}

export const OPT_OUT_REPLY_MZ =
  'Entendido! Já não te vamos enviar mensagens promocionais. Se precisares de ajuda no futuro, é só escrever.';
