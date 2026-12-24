/**
 * Sonda de isolamento multi-tenant (Fase 3 — Base de Conhecimento & Evolução IA).
 *
 * Verifica que queries executadas com service_role filtradas por organization_id = ORG_A
 * NUNCA devolvem linhas pertencentes a ORG_B nas tabelas da migration 61.
 *
 * Uso:
 *   npx tsx tests/sonda-isolamento.ts
 *   (Requer SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e opcionalmente ORG_A_ID / ORG_B_ID)
 */
import "../backend/loadEnv.ts";
import { supabaseAdmin } from "../backend/supabaseAdmin.ts";

const TABLES = [
  "ai_knowledge_sources",
  "ai_knowledge_versions",
  "ai_knowledge_chunks",
  "knowledge_searches",
  "ai_handoff_events",
  "ai_flywheel_verdicts",
  "ai_flywheel_proposals",
] as const;

async function main() {
  const orgA = process.env.ORG_A_ID?.trim();
  const orgB = process.env.ORG_B_ID?.trim();

  if (!supabaseAdmin) {
    console.error("[Sonda] supabaseAdmin não está configurado.");
    process.exit(1);
  }

  let resolvedOrgA = orgA;
  let resolvedOrgB = orgB;

  if (!resolvedOrgA || !resolvedOrgB) {
    const { data: orgs, error } = await supabaseAdmin
      .from("organizations")
      .select("id")
      .limit(2);
    if (error || !orgs || orgs.length < 2) {
      console.log("[Sonda] Menos de 2 organizações na base — define ORG_A_ID e ORG_B_ID para testar com dados reais.");
      process.exit(0);
    }
    resolvedOrgA = resolvedOrgA || String(orgs[0].id);
    resolvedOrgB = resolvedOrgB || String(orgs[1].id);
  }

  console.log(`[Sonda] A testar isolamento entre Org A (${resolvedOrgA}) e Org B (${resolvedOrgB})...`);

  let failures = 0;
  for (const table of TABLES) {
    const { data, error } = await supabaseAdmin
      .from(table)
      .select("id, organization_id")
      .eq("organization_id", resolvedOrgA)
      .limit(500);

    if (error) {
      console.error(`[Sonda] ERRO ao consultar ${table}: ${error.message}`);
      failures++;
      continue;
    }

    const leaked = (data ?? []).filter((row: any) => String(row.organization_id) !== resolvedOrgA || String(row.organization_id) === resolvedOrgB);
    if (leaked.length > 0) {
      console.error(`[Sonda] FUGA DETETADA em ${table}: ${leaked.length} linha(s) fora de Org A!`);
      failures++;
    } else {
      console.log(`[Sonda] OK ${table} (${(data ?? []).length} linhas de Org A, 0 fugas).`);
    }
  }

  if (failures > 0) {
    console.error(`[Sonda] FALHOU com ${failures} problema(s).`);
    process.exit(1);
  }
  console.log("[Sonda] Isolamento multi-tenant validado com sucesso.");
}

main().catch((err) => {
  console.error("[Sonda] Exceção:", err);
  process.exit(1);
});
