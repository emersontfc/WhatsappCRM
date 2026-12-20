import fs from "node:fs";
import path from "node:path";

const root = process.cwd();

function patchOnce(rel, { marker, target, replacement, label }) {
  const full = path.join(root, rel);
  const src = fs.readFileSync(full, "utf8");
  if (src.includes(marker)) {
    console.log(`[SKIP] ${rel} — ${label}`);
    return;
  }
  const idx = src.indexOf(target);
  if (idx === -1) throw new Error(`[FAIL] ${rel} — anchor not found: ${label}`);
  if (src.indexOf(target, idx + 1) !== -1) throw new Error(`[FAIL] ${rel} — multiple matches: ${label}`);
  fs.writeFileSync(full, src.slice(0, idx) + replacement + src.slice(idx + target.length), "utf8");
  console.log(`[OK]   ${rel} — ${label}`);
}

// 1. backend/routes/plans.ts
{
  const rel = "backend/routes/plans.ts";
  const full = path.join(root, rel);
  let src = fs.readFileSync(full, "utf8");
  if (!src.includes("adminListOrganizationsHandler")) {
    if (!src.includes("getCurrentMonthKey") && src.includes('from "../services/aiUsage.ts"')) {
      src = src.replace("getMonthlyAiUsage", "getCurrentMonthKey, getMonthlyAiUsage");
    }
    const block = `
const VALID_TIERS = new Set(["free", "essential", "growth", "team", "enterprise"]);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeMonthKey(tz = "Africa/Maputo"): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit" }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? String(new Date().getUTCFullYear());
  const m = parts.find((p) => p.type === "month")?.value ?? String(new Date().getUTCMonth() + 1).padStart(2, "0");
  return \`\${y}-\${m}\`;
}

export async function adminListOrganizationsHandler(req: AuthRequest, res: Response) {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const { data: orgs, error: orgErr } = await supabaseAdmin
      .from("organizations")
      .select("id, name, slug, owner_user_id, plan, billing_tier, max_agents, max_whatsapp_sessions, monthly_ai_limit, feature_overrides, updated_at")
      .order("name", { ascending: true });
    if (orgErr) throw orgErr;

    const { data: owners } = await supabaseAdmin
      .from("organization_members")
      .select("organization_id, email, display_name")
      .eq("role", "owner");
    const ownerByOrg = new Map<string, { email: string | null; display_name: string | null }>();
    for (const r of owners || []) {
      if (r?.organization_id && !ownerByOrg.has(r.organization_id)) {
        ownerByOrg.set(r.organization_id, { email: r.email || null, display_name: r.display_name || null });
      }
    }

    const missingIds = (orgs || [])
      .filter((o: any) => o.owner_user_id && !ownerByOrg.get(o.id)?.email)
      .map((o: any) => String(o.owner_user_id));
    const userById = new Map<string, { email: string | null; name: string | null }>();
    if (missingIds.length > 0) {
      try {
        const { data: users } = await supabaseAdmin.from("users").select("id, email, name").in("id", missingIds);
        for (const u of users || []) userById.set(String(u.id), { email: u.email || null, name: u.name || null });
      } catch { /* ignore if public.users differs */ }
    }

    const monthKey = typeof getCurrentMonthKey === "function" ? getCurrentMonthKey() : safeMonthKey();
    const usageByOrg = new Map<string, number>();
    try {
      const { data: usage } = await supabaseAdmin
        .from("organization_ai_usage")
        .select("organization_id, ai_replies_used")
        .eq("month_key", monthKey);
      for (const u of usage || []) usageByOrg.set(String(u.organization_id), Number(u.ai_replies_used || 0));
    } catch { /* soft-fail */ }

    const data = (orgs || []).map((o: any) => {
      const m = ownerByOrg.get(o.id);
      const u = o.owner_user_id ? userById.get(String(o.owner_user_id)) : undefined;
      return { ...o, owner_email: m?.email ?? u?.email ?? null, owner_name: m?.display_name ?? u?.name ?? null, ai_replies_used: usageByOrg.get(o.id) ?? 0 };
    });
    return res.json({ success: true, monthKey, data });
  } catch (err) {
    console.error("[AdminPlans] list orgs error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível carregar as organizações." });
  }
}

export async function adminUpdateOrganizationPlanHandler(req: AuthRequest, res: Response) {
  try {
    if (!isPlatformAdmin(req.user)) return res.status(403).json({ success: false, error: "Acesso reservado ao Super-Admin." });
    if (!supabaseAdmin) return res.status(503).json({ success: false, error: "Base de dados indisponível." });

    const orgId = String(req.params.id || "").trim();
    if (!UUID_RE.test(orgId)) return res.status(400).json({ success: false, error: "ID de organização inválido." });

    const billing_tier = String(req.body?.billing_tier || "").trim().toLowerCase();
    if (!VALID_TIERS.has(billing_tier)) return res.status(400).json({ success: false, error: "Plano inválido." });

    const max_agents = Number(req.body?.max_agents);
    const max_whatsapp_sessions = Number(req.body?.max_whatsapp_sessions);
    const rawAi = req.body?.monthly_ai_limit;
    const monthly_ai_limit = rawAi === null || rawAi === "" || rawAi === undefined ? null : Number(rawAi);

    if (!Number.isInteger(max_agents) || max_agents < 1) return res.status(400).json({ success: false, error: "Lugares tem de ser >= 1." });
    if (!Number.isInteger(max_whatsapp_sessions) || max_whatsapp_sessions < 1) return res.status(400).json({ success: false, error: "Sessões WhatsApp tem de ser >= 1." });
    if (monthly_ai_limit !== null && (!Number.isInteger(monthly_ai_limit) || monthly_ai_limit < 0)) {
      return res.status(400).json({ success: false, error: "Limite IA/mês inválido." });
    }

    const { data, error } = await supabaseAdmin
      .from("organizations")
      .update({ billing_tier, plan: billing_tier, max_agents, max_whatsapp_sessions, monthly_ai_limit, updated_at: new Date().toISOString() })
      .eq("id", orgId)
      .select("id, name, slug, owner_user_id, plan, billing_tier, max_agents, max_whatsapp_sessions, monthly_ai_limit, feature_overrides, updated_at")
      .maybeSingle();
    if (error) throw error;
    if (!data) return res.status(404).json({ success: false, error: "Organização não encontrada." });

    return res.json({ success: true, message: \`Plano de \${data.name || data.slug} atualizado!\`, data });
  } catch (err) {
    console.error("[AdminPlans] update org error:", err);
    return res.status(500).json({ success: false, error: "Não foi possível atualizar a organização." });
  }
}
`;
    fs.writeFileSync(full, src.trimEnd() + "\n" + block, "utf8");
    console.log(`[OK]   ${rel} — added admin org handlers`);
  } else {
    console.log(`[SKIP] ${rel} — already patched`);
  }
}

// 2. server.ts
{
  const rel = "server.ts";
  const full = path.join(root, rel);
  let src = fs.readFileSync(full, "utf8");
  if (!src.includes("adminListOrganizationsHandler")) {
    const importRe = /import\s*\{([^}]+)\}\s*from\s*["']\.\/backend\/routes\/plans\.ts["'];/;
    const m = src.match(importRe);
    if (!m) throw new Error(`[FAIL] ${rel} — plans.ts import not found`);
    src = src.replace(
      importRe,
      `import { ${m[1].trim().replace(/,$/, "")}, adminListOrganizationsHandler, adminUpdateOrganizationPlanHandler } from "./backend/routes/plans.ts";`,
    );
    const routeRe = /(app\.put\(\s*["']\/api\/admin\/plans\/:id["'][^;\n]+;)/;
    if (!routeRe.test(src)) throw new Error(`[FAIL] ${rel} — PUT /api/admin/plans/:id not found`);
    src = src.replace(
      routeRe,
      `$1\n  app.get("/api/admin/organizations", authenticate, adminListOrganizationsHandler);\n  app.put("/api/admin/organizations/:id/plan", authenticate, adminUpdateOrganizationPlanHandler);`,
    );
    fs.writeFileSync(full, src, "utf8");
    console.log(`[OK]   ${rel} — mounted /api/admin/organizations routes`);
  } else {
    console.log(`[SKIP] ${rel} — already patched`);
  }
}

// 3. src/pages/AdminPlans.tsx
patchOnce("src/pages/AdminPlans.tsx", {
  marker: "interface EditableOrg",
  label: "import Users icon and add EditableOrg + tier labels",
  target: `import { ArrowLeft, Loader2, Save, Sparkles } from "lucide-react";`,
  replacement: `import { ArrowLeft, Loader2, Save, Sparkles, Users } from "lucide-react";

interface EditableOrg {
  id: string;
  name: string;
  slug: string;
  owner_email: string | null;
  billing_tier: string;
  max_agents: number;
  max_whatsapp_sessions: number;
  monthly_ai_limit: number | null;
  ai_replies_used: number;
}

const TIER_LABELS: Record<string, string> = {
  free: "Gratuito",
  essential: "Essencial",
  growth: "Crescimento",
  team: "Pacote Coletivo",
  enterprise: "Enterprise",
};`,
});

patchOnce("src/pages/AdminPlans.tsx", {
  marker: 'const [tab, setTab] = useState<"catalog" | "orgs">("catalog");',
  label: "add orgs state",
  target: `  const [plans, setPlans] = useState<EditablePlan[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);`,
  replacement: `  const [tab, setTab] = useState<"catalog" | "orgs">("catalog");
  const [plans, setPlans] = useState<EditablePlan[]>([]);
  const [orgs, setOrgs] = useState<EditableOrg[]>([]);
  const [monthKey, setMonthKey] = useState("");
  const [loading, setLoading] = useState(true);
  const [orgsLoading, setOrgsLoading] = useState(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [savingOrgId, setSavingOrgId] = useState<string | null>(null);`,
});

patchOnce("src/pages/AdminPlans.tsx", {
  marker: "const loadOrgs = useCallback",
  label: "load organizations alongside catalog",
  target: `  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);`,
  replacement: `  const loadOrgs = useCallback(async () => {
    setOrgsLoading(true);
    try {
      const res = await apiFetch("/api/admin/organizations");
      if (!res?.success || !Array.isArray(res.data)) throw new Error(res?.error || "Erro ao carregar contas.");
      setMonthKey(String(res.monthKey || ""));
      setOrgs(res.data.map((o: any) => ({
        id: String(o.id),
        name: String(o.name || o.slug || "Sem nome"),
        slug: String(o.slug || ""),
        owner_email: o.owner_email ? String(o.owner_email) : null,
        billing_tier: String(o.billing_tier || o.plan || "free"),
        max_agents: Number(o.max_agents ?? 1),
        max_whatsapp_sessions: Number(o.max_whatsapp_sessions ?? 1),
        monthly_ai_limit: o.monthly_ai_limit == null ? null : Number(o.monthly_ai_limit),
        ai_replies_used: Number(o.ai_replies_used ?? 0),
      })));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível carregar as organizações.");
    } finally {
      setOrgsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    void loadOrgs();
  }, [loadCatalog, loadOrgs]);

  const setOrgField = <K extends keyof EditableOrg>(id: string, field: K, value: EditableOrg[K]) => {
    setOrgs((prev) => prev.map((o) => (o.id === id ? { ...o, [field]: value } : o)));
  };

  const handleTierChange = (orgId: string, tier: string) => {
    const def = plans.find((p) => p.id === tier);
    setOrgs((prev) => prev.map((o) => o.id !== orgId ? o : {
      ...o,
      billing_tier: tier,
      ...(def ? { max_agents: def.max_agents, max_whatsapp_sessions: def.max_whatsapp_sessions, monthly_ai_limit: def.monthly_ai_limit } : {}),
    }));
  };

  const handleSaveOrg = async (org: EditableOrg) => {
    setSavingOrgId(org.id);
    try {
      const res = await apiFetch(\`/api/admin/organizations/\${encodeURIComponent(org.id)}/plan\`, {
        method: "PUT",
        body: JSON.stringify({
          billing_tier: org.billing_tier,
          max_agents: org.max_agents,
          max_whatsapp_sessions: org.max_whatsapp_sessions,
          monthly_ai_limit: org.monthly_ai_limit,
        }),
      });
      if (res?.success) toast.success(res.message || \`Plano de \${org.name} atualizado!\`);
      else toast.error(res?.error || "Não foi possível guardar este utilizador.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao atualizar organização.");
    } finally {
      setSavingOrgId(null);
    }
  };`,
});

patchOnce("src/pages/AdminPlans.tsx", {
  marker: "Contas & add-ons",
  label: "add toggle tabs",
  target: `      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">`,
  replacement: `      <div className="inline-flex rounded-xl border border-white/10 bg-[#08111e] p-1 text-xs font-semibold">
        <button type="button" onClick={() => setTab("catalog")} className={\`rounded-lg px-4 py-2 transition \${tab === "catalog" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}\`}>Catálogo de planos</button>
        <button type="button" onClick={() => setTab("orgs")} className={\`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 transition \${tab === "orgs" ? "bg-emerald-400 text-slate-950" : "text-slate-300 hover:text-white"}\`}><Users size={13} /> Contas & add-ons ({orgs.length})</button>
      </div>

      {tab === "catalog" ? (
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">`,
});

patchOnce("src/pages/AdminPlans.tsx", {
  marker: "handleSaveOrg(o)",
  label: "append Utilizadores & Planos tab panel",
  target: `            <button
              type="button"
              disabled={savingId === p.id}
              onClick={() => void handleSave(p)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
            >
              {savingId === p.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingId === p.id ? "A guardar…" : \`Guardar \${p.name}\`}
            </button>
          </section>
        ))}
      </div>
    </div>`,
  replacement: `            <button
              type="button"
              disabled={savingId === p.id}
              onClick={() => void handleSave(p)}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60"
            >
              {savingId === p.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingId === p.id ? "A guardar…" : \`Guardar \${p.name}\`}
            </button>
          </section>
        ))}
      </div>
      ) : orgsLoading ? (
        <div className="flex min-h-[200px] items-center justify-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin text-emerald-400" /> A carregar contas…</div>
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {orgs.map((o) => (
            <section key={o.id} className="space-y-4 rounded-2xl border border-white/10 bg-[#08111e] p-5">
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-3">
                <div>
                  <h2 className="text-base font-bold text-white">{o.name}</h2>
                  <p className="text-xs text-slate-400">{o.slug}{o.owner_email ? \` · \${o.owner_email}\` : ""}</p>
                </div>
                <span className="rounded-full border border-emerald-400/20 bg-emerald-400/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  IA {monthKey ? \`(\${monthKey})\` : "mês"}: {o.ai_replies_used} / {o.monthly_ai_limit ?? "∞"}
                </span>
              </div>
              <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-slate-300">Plano (preenche limites base)</span>
                  <select className={inputCls} value={o.billing_tier} onChange={(e) => handleTierChange(o.id, e.target.value)}>
                    {["free", "essential", "growth", "team", "enterprise"].map((t) => <option key={t} value={t}>{TIER_LABELS[t] || t}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300">Lugares (add-on)</span>
                  <input type="number" min={1} className={inputCls} value={o.max_agents} onChange={(e) => setOrgField(o.id, "max_agents", Math.max(1, Number(e.target.value) || 1))} />
                </label>
                <label className="space-y-1">
                  <span className="font-semibold text-slate-300">Sessões WhatsApp (add-on)</span>
                  <input type="number" min={1} className={inputCls} value={o.max_whatsapp_sessions} onChange={(e) => setOrgField(o.id, "max_whatsapp_sessions", Math.max(1, Number(e.target.value) || 1))} />
                </label>
                <label className="space-y-1 sm:col-span-2">
                  <span className="font-semibold text-slate-300">Limite IA/mês (vazio = ilimitado)</span>
                  <input type="number" min={0} className={inputCls} value={o.monthly_ai_limit ?? ""} onChange={(e) => setOrgField(o.id, "monthly_ai_limit", e.target.value === "" ? null : Math.max(0, Number(e.target.value)))} />
                </label>
              </div>
              <button type="button" disabled={savingOrgId === o.id} onClick={() => void handleSaveOrg(o)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300 disabled:opacity-60">
                {savingOrgId === o.id ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
                {savingOrgId === o.id ? "A guardar…" : "Guardar"}
              </button>
            </section>
          ))}
        </div>
      )}
    </div>`,
});

console.log("[DONE] wire-admin-org-plans.mjs completed.");
