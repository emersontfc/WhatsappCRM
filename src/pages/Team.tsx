import React, { useCallback, useEffect, useState } from "react";
import {
  Users2,
  UserPlus,
  RefreshCw,
  Trash2,
  Check,
  X,
  Wifi,
  WifiOff,
  Crown,
  Shield,
  Headphones,
  Pencil,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { usePlanAccess } from "../lib/usePlanAccess";
import PlanLockCard from "../components/PlanLockCard";

type OrgPlan = "individual" | "team" | "enterprise";
type RoutingMode = "manual" | "round_robin";
type MemberRole = "owner" | "supervisor" | "agent";
type MemberStatus = "invited" | "active" | "disabled";

interface Organization {
  id: string;
  name: string;
  owner_user_id: string;
  plan: OrgPlan;
  max_agents: number;
  routing_mode: RoutingMode;
  created_at: string;
  updated_at: string;
}

interface OrganizationMember {
  id: string;
  organization_id: string;
  user_id: string | null;
  email: string;
  display_name: string | null;
  role: MemberRole;
  status: MemberStatus;
  is_online: boolean;
  last_assigned_at: string | null;
  created_at: string;
  updated_at: string;
}

interface TeamPayload {
  organization: Organization;
  currentMember: OrganizationMember;
  memberRole: MemberRole;
  members: OrganizationMember[];
  seats: { used: number; max: number; available: number };
}

const PLAN_LABELS: Record<OrgPlan, string> = {
  individual: "Individual",
  team: "Pacote Coletivo",
  enterprise: "Enterprise",
};

const ROLE_LABELS: Record<MemberRole, string> = {
  owner: "Proprietário",
  supervisor: "Supervisor",
  agent: "Atendente",
};

const STATUS_LABELS: Record<MemberStatus, string> = {
  invited: "Convidado",
  active: "Ativo",
  disabled: "Desativado",
};

function RoleIcon({ role }: { role: MemberRole }) {
  if (role === "owner") return <Crown className="h-3.5 w-3.5 text-amber-500" />;
  if (role === "supervisor") return <Shield className="h-3.5 w-3.5 text-blue-600" />;
  return <Headphones className="h-3.5 w-3.5 text-emerald-600" />;
}

function TeamUnlocked({ accountId }: { accountId: string }) {
  const [data, setData] = useState<TeamPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [editingName, setEditingName] = useState(false);
  const [orgNameDraft, setOrgNameDraft] = useState("");
  const [savingOrg, setSavingOrg] = useState(false);
  const [togglingOnline, setTogglingOnline] = useState(false);
  const [busyMemberId, setBusyMemberId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRole, setInviteRole] = useState<"agent" | "supervisor">("agent");
  const [inviting, setInviting] = useState(false);

  const loadTeam = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await apiFetch("/api/team", { accountId });
        if (!res?.success || !res.data) {
          throw new Error(res?.error || "Não foi possível carregar a equipa.");
        }
        setData(res.data as TeamPayload);
        setOrgNameDraft((res.data as TeamPayload).organization.name);
      } catch (err: any) {
        const msg = err?.message || "Não foi possível carregar a equipa.";
        setError(msg);
        if (silent) toast.error(msg);
      } finally {
        setLoading(false);
      }
    },
    [accountId],
  );

  useEffect(() => {
    void loadTeam();
  }, [loadTeam]);

  const canManage = data?.memberRole === "owner" || data?.memberRole === "supervisor";
  const isOwner = data?.memberRole === "owner";
  const seatPct = data ? Math.min(100, Math.round((data.seats.used / Math.max(1, data.seats.max)) * 100)) : 0;
  const seatsFull = data ? data.seats.available <= 0 : false;

  const handleSaveName = async () => {
    const clean = orgNameDraft.trim();
    if (clean.length < 2) {
      toast.error("Escreve um nome com pelo menos 2 caracteres.");
      return;
    }
    setSavingOrg(true);
    try {
      await apiFetch("/api/team/organization", {
        accountId,
        method: "PATCH",
        body: JSON.stringify({ name: clean }),
      });
      toast.success("Nome da organização atualizado.");
      setEditingName(false);
      await loadTeam(true);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar o nome.");
    } finally {
      setSavingOrg(false);
    }
  };

  const handleRoutingChange = async (mode: RoutingMode) => {
    if (!data || data.organization.routing_mode === mode || !canManage) return;
    setSavingOrg(true);
    try {
      await apiFetch("/api/team/organization", {
        accountId,
        method: "PATCH",
        body: JSON.stringify({ routing_mode: mode }),
      });
      toast.success(
        mode === "round_robin"
          ? "Rodízio automático ativado."
          : "Distribuição manual ativada.",
      );
      await loadTeam(true);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível alterar o modo de distribuição.");
    } finally {
      setSavingOrg(false);
    }
  };

  const handleToggleOnline = async () => {
    if (!data) return;
    const next = !data.currentMember.is_online;
    setTogglingOnline(true);
    try {
      await apiFetch("/api/team/me/online", {
        accountId,
        method: "POST",
        body: JSON.stringify({ is_online: next }),
      });
      toast.success(next ? "Agora estás online para atender." : "Agora estás offline.");
      await loadTeam(true);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível mudar o teu estado.");
    } finally {
      setTogglingOnline(false);
    }
  };

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail.trim()) {
      toast.error("Indica o email da pessoa que queres convidar.");
      return;
    }
    setInviting(true);
    try {
      await apiFetch("/api/team/members", {
        accountId,
        method: "POST",
        body: JSON.stringify({
          email: inviteEmail.trim(),
          display_name: inviteName.trim() || undefined,
          role: inviteRole,
        }),
      });
      toast.success("Convite adicionado à equipa.");
      setInviteOpen(false);
      setInviteEmail("");
      setInviteName("");
      setInviteRole("agent");
      await loadTeam(true);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível enviar o convite.");
    } finally {
      setInviting(false);
    }
  };

  const handleMemberPatch = async (
    memberId: string,
    patch: Partial<Pick<OrganizationMember, "role" | "status">>,
  ) => {
    setBusyMemberId(memberId);
    try {
      await apiFetch(`/api/team/members/${memberId}`, {
        accountId,
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      toast.success("Membro atualizado.");
      await loadTeam(true);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível atualizar o membro.");
    } finally {
      setBusyMemberId(null);
    }
  };

  const handleRemoveMember = async (memberId: string) => {
    setBusyMemberId(memberId);
    try {
      await apiFetch(`/api/team/members/${memberId}`, {
        accountId,
        method: "DELETE",
      });
      toast.success("Membro removido da equipa.");
      setConfirmDeleteId(null);
      await loadTeam(true);
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível remover o membro.");
    } finally {
      setBusyMemberId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[320px] flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        <p className="text-sm">A carregar a tua equipa…</p>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-red-800">
        <div className="flex items-start gap-3">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="space-y-3">
            <p className="text-sm font-medium">{error || "Não foi possível carregar os dados da equipa."}</p>
            <button
              type="button"
              onClick={() => void loadTeam()}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Tentar novamente
            </button>
          </div>
        </div>
      </div>
    );
  }

  const { organization, currentMember, members, seats } = data;

  return (
    <div className="space-y-6">
      {/* Organization & Seat Meter */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700 border border-emerald-200">
                <Users2 className="h-3.5 w-3.5" />
                {PLAN_LABELS[organization.plan] || organization.plan}
              </span>
              <span className="text-xs text-slate-500">
                Função: <strong className="text-slate-700">{ROLE_LABELS[data.memberRole]}</strong>
              </span>
            </div>

            {editingName ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={orgNameDraft}
                  onChange={(e) => setOrgNameDraft(e.target.value)}
                  maxLength={80}
                  className="w-full sm:w-72 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  placeholder="Nome da tua organização"
                />
                <button
                  type="button"
                  disabled={savingOrg}
                  onClick={() => void handleSaveName()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <Check className="h-3.5 w-3.5" />
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingName(false);
                    setOrgNameDraft(organization.name);
                  }}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancelar
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <h2 className="text-xl sm:text-2xl font-bold text-slate-900 truncate">
                  {organization.name}
                </h2>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setEditingName(true)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                    title="Editar nome"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="w-full lg:w-72 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-600">Lugares ocupados</span>
              <span className="font-bold text-slate-900">
                {seats.used} / {seats.max}
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className={`h-full rounded-full transition-all ${
                  seatsFull ? "bg-amber-500" : "bg-emerald-600"
                }`}
                style={{ width: `${seatPct}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              {seatsFull
                ? "Todos os lugares do teu plano estão ocupados."
                : `Ainda tens ${seats.available} ${seats.available === 1 ? "lugar disponível" : "lugares disponíveis"}.`}
            </p>
          </div>
        </div>

        {/* Action Bar */}
        <div className="mt-6 flex flex-col gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          {/* Routing mode toggle */}
          <div className="flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Distribuição de conversas
            </span>
            <div className="inline-flex rounded-xl border border-slate-200 bg-slate-50 p-1">
              {(["manual", "round_robin"] as RoutingMode[]).map((mode) => {
                const active = organization.routing_mode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={!canManage || savingOrg}
                    onClick={() => void handleRoutingChange(mode)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all disabled:cursor-not-allowed ${
                      active
                        ? "bg-white text-emerald-700 shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {mode === "manual" ? "Manual" : "Rodízio automático"}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Online/Offline toggle */}
            <button
              type="button"
              disabled={togglingOnline}
              onClick={() => void handleToggleOnline()}
              className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition-colors disabled:opacity-60 ${
                currentMember.is_online
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                  : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
              }`}
            >
              {currentMember.is_online ? (
                <Wifi className="h-3.5 w-3.5" />
              ) : (
                <WifiOff className="h-3.5 w-3.5" />
              )}
              {currentMember.is_online ? "Estás online" : "Estás offline"}
            </button>

            {canManage && (
              <button
                type="button"
                disabled={seatsFull}
                onClick={() => setInviteOpen(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Convidar membro
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Members List */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4 sm:px-6">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Membros da equipa</h3>
            <p className="text-xs text-slate-500">
              Gere quem pode atender conversas e acompanha quem está online.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTeam(true)}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            title="Atualizar lista"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        <div className="divide-y divide-slate-100">
          {members.map((member) => {
            const isTargetOwner = member.role === "owner";
            const isBusy = busyMemberId === member.id;
            const displayName = member.display_name || member.email.split("@")[0];

            return (
              <div
                key={member.id}
                className="flex flex-col gap-3 px-5 py-4 sm:px-6 md:flex-row md:items-center md:justify-between"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sm font-bold text-emerald-400">
                    {displayName.charAt(0).toUpperCase()}
                    <span
                      className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-white ${
                        member.is_online ? "bg-emerald-500" : "bg-slate-300"
                      }`}
                      title={member.is_online ? "Online" : "Offline"}
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{displayName}</p>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700">
                        <RoleIcon role={member.role} />
                        {ROLE_LABELS[member.role]}
                      </span>
                      {member.id === currentMember.id && (
                        <span className="text-[10px] font-semibold text-emerald-600">Tu</span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 truncate">{member.email}</p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canManage && !isTargetOwner ? (
                    <>
                      <select
                        value={member.role}
                        disabled={isBusy}
                        onChange={(e) =>
                          void handleMemberPatch(member.id, { role: e.target.value as MemberRole })
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="agent">Atendente</option>
                        <option value="supervisor">Supervisor</option>
                      </select>
                      <select
                        value={member.status}
                        disabled={isBusy}
                        onChange={(e) =>
                          void handleMemberPatch(member.id, { status: e.target.value as MemberStatus })
                        }
                        className="rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 focus:border-emerald-500 focus:outline-none"
                      >
                        <option value="invited">Convidado</option>
                        <option value="active">Ativo</option>
                        <option value="disabled">Desativado</option>
                      </select>

                      {confirmDeleteId === member.id ? (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleRemoveMember(member.id)}
                            className="rounded-xl bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="rounded-xl border border-slate-200 px-2 py-1.5 text-xs text-slate-600 hover:bg-slate-50"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => setConfirmDeleteId(member.id)}
                          className="rounded-xl p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Remover membro"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </>
                  ) : (
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                        member.status === "active"
                          ? "bg-emerald-50 text-emerald-700"
                          : member.status === "invited"
                          ? "bg-blue-50 text-blue-700"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {STATUS_LABELS[member.status]}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Invite Modal */}
      {inviteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-base font-bold text-slate-900">Convidar membro</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Adiciona alguém para te ajudar a responder no WhatsApp ({seats.available}{" "}
                  {seats.available === 1 ? "lugar livre" : "lugares livres"}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInviteOpen(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleInvite} className="mt-5 space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Email</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="exemplo@empresa.co.mz"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Nome (opcional)</label>
                <input
                  type="text"
                  maxLength={80}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="Ex.: Atendente 1"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Função</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as "agent" | "supervisor")}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                >
                  <option value="agent">Atendente</option>
                  <option value="supervisor">Supervisor</option>
                </select>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInviteOpen(false)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={inviting}
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  {inviting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Enviar convite
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}


// [plan-lock:team_inbox]
export default function Team(props: any) {
  const { hasFeature, loading, planName } = usePlanAccess();
  if (loading) return <div className="flex min-h-[260px] items-center justify-center text-sm text-slate-500">A verificar o teu plano…</div>;
  if (!hasFeature("team_inbox")) return <PlanLockCard featureName="Equipa e atendimento conjunto" requiredPlanName="Pacote Coletivo" currentPlanName={planName} description="Adiciona até 4 lugares (agentes e supervisor), notas internas e distribuição round-robin." />;
  return <TeamUnlocked {...props} />;
}
