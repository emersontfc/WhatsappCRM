import { supabaseAdmin } from "../supabaseAdmin.ts";

export type OrgPlan = "individual" | "team" | "enterprise";
export type RoutingMode = "manual" | "round_robin";
export type MemberRole = "owner" | "supervisor" | "agent";
export type MemberStatus = "invited" | "active" | "disabled";

export interface OrganizationRecord {
  id: string;
  name: string;
  owner_user_id: string;
  plan: OrgPlan;
  max_agents: number;
  routing_mode: RoutingMode;
  created_at: string;
  updated_at: string;
}

export interface OrganizationMemberRecord {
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

export interface WorkspaceContext {
  organization: OrganizationRecord;
  memberRole: MemberRole;
  ownerUserId: string;
  member: OrganizationMemberRecord;
}

export const PLAN_DEFAULT_MAX_AGENTS: Record<OrgPlan, number> = {
  individual: 1,
  team: 3,
  enterprise: 10,
};

export class OrgError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "OrgError";
  }
}

function getDb() {
  if (!supabaseAdmin) {
    throw new OrgError(503, "Base de dados indisponível neste momento.");
  }
  return supabaseAdmin;
}

function defaultOrgName(email?: string | null): string {
  const local = email?.split("@")[0]?.trim();
  if (!local) return "A minha empresa";
  return local.charAt(0).toUpperCase() + local.slice(1);
}

function defaultDisplayName(email?: string | null): string {
  const local = email?.split("@")[0]?.trim();
  if (!local) return "Proprietário";
  return local.charAt(0).toUpperCase() + local.slice(1);
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function defaultOrgSlug(name: string, userId: string): string {
  const base = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "empresa";
  return `${base}-${userId.replace(/-/g, "").slice(0, 8)}`;
}

function isMissingColError(err: { code?: string; message?: string } | null | undefined): boolean {
  const code = String(err?.code || "");
  const msg = String(err?.message || "");
  return code === "42703" || code === "PGRST204" || /column .* does not exist|could not find .* column/i.test(msg);
}

export async function ensureOwnerOrganization(
  userId: string,
  email?: string | null,
): Promise<{ organization: OrganizationRecord; member: OrganizationMemberRecord }> {
  const db = getDb();

  // 1. Look up existing organization owned by this user
  let { data: org, error: orgErr } = await db
    .from("organizations")
    .select("*")
    .eq("owner_user_id", userId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle<OrganizationRecord>();

  if (orgErr) {
    console.error("[Organizations] Error loading org:", { userId, code: orgErr.code, message: orgErr.message });
    throw new OrgError(500, "Não foi possível carregar a organização.");
  }

  // 2. Create organization if missing
  if (!org) {
    const orgName = defaultOrgName(email);
    const orgSlug = defaultOrgSlug(orgName, userId);

    const baseRow = {
      name: orgName,
      owner_user_id: userId,
      plan: "individual",
      max_agents: PLAN_DEFAULT_MAX_AGENTS.individual,
      routing_mode: "manual",
    };

    const fullRow = {
      ...baseRow,
      slug: orgSlug,
      billing_tier: "free",
      max_whatsapp_sessions: 1,
      monthly_ai_limit: 100,
    };

    let { data: created, error: createErr } = await db
      .from("organizations")
      .insert(fullRow)
      .select("*")
      .single<OrganizationRecord>();

    // Fallback if some optional billing columns don't exist in this environment
    if (createErr && isMissingColError(createErr)) {
      console.warn("[Organizations] Retrying insert with slug only:", createErr.message);
      const retrySlug = await db
        .from("organizations")
        .insert({ ...baseRow, slug: orgSlug })
        .select("*")
        .single<OrganizationRecord>();
      created = retrySlug.data;
      createErr = retrySlug.error;
    }

    if (createErr && isMissingColError(createErr)) {
      console.warn("[Organizations] Retrying insert without slug:", createErr.message);
      const retryBase = await db
        .from("organizations")
        .insert(baseRow)
        .select("*")
        .single<OrganizationRecord>();
      created = retryBase.data;
      createErr = retryBase.error;
    }

    if (createErr) {
      console.error("[Organizations] Failed to create organization:", {
        userId,
        code: createErr.code,
        message: createErr.message,
        details: (createErr as any).details,
        hint: (createErr as any).hint,
      });
      // Handle concurrent first-load race cleanly
      if (createErr.code === "23505") {
        const retry = await db
          .from("organizations")
          .select("*")
          .eq("owner_user_id", userId)
          .order("created_at", { ascending: true })
          .limit(1)
          .maybeSingle<OrganizationRecord>();
        if (retry.error || !retry.data) {
          throw new OrgError(500, `Não foi possível criar a organização. (${createErr.message})`);
        }
        org = retry.data;
      } else {
        throw new OrgError(500, "Não foi possível criar a organização.");
      }
    } else {
      org = created;
    }
  }

  // 3. Ensure owner member row exists
  let { data: member, error: memberErr } = await db
    .from("organization_members")
    .select("*")
    .eq("organization_id", org.id)
    .eq("user_id", userId)
    .limit(1)
    .maybeSingle<OrganizationMemberRecord>();

  if (memberErr) {
    throw new OrgError(500, "Não foi possível carregar o membro proprietário.");
  }

  if (!member) {
    const resolvedEmail = email ? normalizeEmail(email) : `${userId}@local.agentx`;
    const { data: createdMember, error: createMemberErr } = await db
      .from("organization_members")
      .insert({
        organization_id: org.id,
        user_id: userId,
        email: resolvedEmail,
        display_name: defaultDisplayName(email),
        role: "owner",
        status: "active",
        is_online: true,
      })
      .select("*")
      .single<OrganizationMemberRecord>();

    if (createMemberErr) {
      if (createMemberErr.code === "23505") {
        const retry = await db
          .from("organization_members")
          .select("*")
          .eq("organization_id", org.id)
          .eq("user_id", userId)
          .limit(1)
          .maybeSingle<OrganizationMemberRecord>();
        if (retry.error || !retry.data) {
          throw new OrgError(500, "Não foi possível registar o proprietário na equipa.");
        }
        member = retry.data;
      } else {
        throw new OrgError(500, "Não foi possível registar o proprietário na equipa.");
      }
    } else {
      member = createdMember;
    }
  }

  return { organization: org, member };
}

export async function resolveWorkspaceContext(
  userId: string,
  email?: string | null,
): Promise<WorkspaceContext> {
  const db = getDb();

  const { data: memberships, error: memErr } = await db
    .from("organization_members")
    .select("*")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("created_at", { ascending: true });

  if (memErr) {
    throw new OrgError(500, "Não foi possível resolver o contexto da equipa.");
  }

  const activeMember = (memberships as OrganizationMemberRecord[] | null)?.sort((a, b) => {
    if (a.role === "owner" && b.role !== "owner") return -1;
    if (b.role === "owner" && a.role !== "owner") return 1;
    return a.created_at.localeCompare(b.created_at);
  })[0];

  if (activeMember) {
    const { data: org, error: orgErr } = await db
      .from("organizations")
      .select("*")
      .eq("id", activeMember.organization_id)
      .maybeSingle<OrganizationRecord>();

    if (orgErr || !org) {
      throw new OrgError(500, "Organização associada não encontrada.");
    }

    return {
      organization: org,
      memberRole: activeMember.role,
      ownerUserId: org.owner_user_id,
      member: activeMember,
    };
  }

  const { organization, member } = await ensureOwnerOrganization(userId, email);
  return {
    organization,
    memberRole: member.role,
    ownerUserId: organization.owner_user_id,
    member,
  };
}

export async function countUsedSeats(organizationId: string): Promise<number> {
  const db = getDb();
  const { count, error } = await db
    .from("organization_members")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", organizationId)
    .in("status", ["invited", "active"]);

  if (error) {
    throw new OrgError(500, "Não foi possível verificar os lugares da equipa.");
  }
  return count ?? 0;
}

export async function assertSeatAvailable(organization: OrganizationRecord): Promise<number> {
  const used = await countUsedSeats(organization.id);
  const max = Math.max(1, organization.max_agents || PLAN_DEFAULT_MAX_AGENTS[organization.plan] || 1);
  if (used >= max) {
    throw new OrgError(
      409,
      `Atingiste o limite de ${max} ${max === 1 ? "lugar" : "lugares"} no teu plano atual. Atualiza o plano para convidar mais pessoas.`,
    );
  }
  return used;
}

export async function listOrganizationMembers(
  organizationId: string,
): Promise<OrganizationMemberRecord[]> {
  const db = getDb();
  const { data, error } = await db
    .from("organization_members")
    .select("*")
    .eq("organization_id", organizationId)
    .order("created_at", { ascending: true });

  if (error) {
    throw new OrgError(500, "Não foi possível listar os membros da equipa.");
  }

  return (data as OrganizationMemberRecord[] | null) ?? [];
}

export async function updateOrganizationSettings(
  ctx: WorkspaceContext,
  patch: { name?: string; routing_mode?: RoutingMode },
): Promise<OrganizationRecord> {
  const db = getDb();
  if (ctx.memberRole !== "owner" && ctx.memberRole !== "supervisor") {
    throw new OrgError(403, "Não tens permissão para alterar as definições da organização.");
  }

  const update: Partial<Pick<OrganizationRecord, "name" | "routing_mode" | "updated_at">> = {};

  if (patch.name !== undefined) {
    if (ctx.memberRole !== "owner") {
      throw new OrgError(403, "Só o proprietário pode mudar o nome da organização.");
    }
    const cleanName = patch.name.trim();
    if (cleanName.length < 2 || cleanName.length > 80) {
      throw new OrgError(400, "O nome da organização deve ter entre 2 e 80 caracteres.");
    }
    update.name = cleanName;
  }

  if (patch.routing_mode !== undefined) {
    if (patch.routing_mode !== "manual" && patch.routing_mode !== "round_robin") {
      throw new OrgError(400, "Modo de distribuição inválido.");
    }
    update.routing_mode = patch.routing_mode;
  }

  if (Object.keys(update).length === 0) {
    return ctx.organization;
  }

  update.updated_at = new Date().toISOString();

  const { data, error } = await db
    .from("organizations")
    .update(update)
    .eq("id", ctx.organization.id)
    .select("*")
    .single<OrganizationRecord>();

  if (error || !data) {
    throw new OrgError(500, "Não foi possível guardar as alterações da organização.");
  }

  return data;
}

export async function inviteOrganizationMember(
  ctx: WorkspaceContext,
  input: { email: string; display_name?: string | null; role?: MemberRole },
): Promise<OrganizationMemberRecord> {
  const db = getDb();
  if (ctx.memberRole !== "owner" && ctx.memberRole !== "supervisor") {
    throw new OrgError(403, "Não tens permissão para convidar membros.");
  }

  const email = normalizeEmail(input.email || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new OrgError(400, "Indica um email válido para o convite.");
  }

  const role: MemberRole = input.role === "supervisor" ? "supervisor" : "agent";
  if (input.role === "owner") {
    throw new OrgError(400, "Não podes convidar outro proprietário.");
  }

  // Enforce plan seat limit before inserting
  await assertSeatAvailable(ctx.organization);

  // Check if already exists in this org
  const { data: existing, error: existingErr } = await db
    .from("organization_members")
    .select("id, status")
    .eq("organization_id", ctx.organization.id)
    .eq("email", email)
    .limit(1)
    .maybeSingle<{ id: string; status: MemberStatus }>();

  if (existingErr) {
    throw new OrgError(500, "Não foi possível verificar se o email já faz parte da equipa.");
  }
  if (existing) {
    throw new OrgError(
      409,
      existing.status === "disabled"
        ? "Este email já existe na equipa (desativado). Reativa o membro na lista."
        : "Este email já está na tua equipa.",
    );
  }

  const displayName = input.display_name?.trim() || defaultDisplayName(email);

  const { data, error } = await db
    .from("organization_members")
    .insert({
      organization_id: ctx.organization.id,
      user_id: null,
      email,
      display_name: displayName.slice(0, 80),
      role,
      status: "invited",
      is_online: false,
    })
    .select("*")
    .single<OrganizationMemberRecord>();

  if (error || !data) {
    throw new OrgError(500, "Não foi possível enviar o convite.");
  }

  return data;
}

export async function updateOrganizationMember(
  ctx: WorkspaceContext,
  memberId: string,
  patch: { display_name?: string; role?: MemberRole; status?: MemberStatus },
): Promise<OrganizationMemberRecord> {
  const db = getDb();
  if (ctx.memberRole !== "owner" && ctx.memberRole !== "supervisor") {
    throw new OrgError(403, "Não tens permissão para gerir membros.");
  }

  const { data: target, error: targetErr } = await db
    .from("organization_members")
    .select("*")
    .eq("id", memberId)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle<OrganizationMemberRecord>();

  if (targetErr) {
    throw new OrgError(500, "Não foi possível carregar o membro.");
  }
  if (!target) {
    throw new OrgError(404, "Membro não encontrado nesta equipa.");
  }

  if (target.role === "owner") {
    if (patch.role && patch.role !== "owner") {
      throw new OrgError(400, "Não podes alterar a função do proprietário.");
    }
    if (patch.status && patch.status !== "active") {
      throw new OrgError(400, "Não podes desativar o proprietário.");
    }
    if (ctx.memberRole !== "owner") {
      throw new OrgError(403, "Só o proprietário pode editar o próprio perfil aqui.");
    }
  }

  const update: Partial<Pick<OrganizationMemberRecord, "display_name" | "role" | "status" | "is_online" | "updated_at">> = {};

  if (patch.display_name !== undefined) {
    const clean = patch.display_name.trim();
    if (!clean || clean.length > 80) {
      throw new OrgError(400, "O nome deve ter entre 1 e 80 caracteres.");
    }
    update.display_name = clean;
  }

  if (patch.role !== undefined && target.role !== "owner") {
    if (patch.role !== "supervisor" && patch.role !== "agent") {
      throw new OrgError(400, "Função inválida.");
    }
    update.role = patch.role;
  }

  if (patch.status !== undefined && target.role !== "owner") {
    if (!["invited", "active", "disabled"].includes(patch.status)) {
      throw new OrgError(400, "Estado inválido.");
    }
    // Re-activating a disabled member consumes a seat
    if (target.status === "disabled" && (patch.status === "invited" || patch.status === "active")) {
      await assertSeatAvailable(ctx.organization);
    }
    update.status = patch.status;
    if (patch.status === "disabled") {
      update.is_online = false;
    }
  }

  if (Object.keys(update).length === 0) {
    return target;
  }

  update.updated_at = new Date().toISOString();

  const { data, error } = await db
    .from("organization_members")
    .update(update)
    .eq("id", target.id)
    .eq("organization_id", ctx.organization.id)
    .select("*")
    .single<OrganizationMemberRecord>();

  if (error || !data) {
    throw new OrgError(500, "Não foi possível atualizar o membro.");
  }

  return data;
}

export async function removeOrganizationMember(
  ctx: WorkspaceContext,
  memberId: string,
): Promise<void> {
  const db = getDb();
  if (ctx.memberRole !== "owner" && ctx.memberRole !== "supervisor") {
    throw new OrgError(403, "Não tens permissão para remover membros.");
  }

  const { data: target, error: targetErr } = await db
    .from("organization_members")
    .select("id, role, user_id")
    .eq("id", memberId)
    .eq("organization_id", ctx.organization.id)
    .maybeSingle<{ id: string; role: MemberRole; user_id: string | null }>();

  if (targetErr) {
    throw new OrgError(500, "Não foi possível verificar o membro.");
  }
  if (!target) {
    throw new OrgError(404, "Membro não encontrado nesta equipa.");
  }
  if (target.role === "owner") {
    throw new OrgError(400, "Não podes remover o proprietário da organização.");
  }
  if (target.user_id && target.user_id === ctx.member.user_id) {
    throw new OrgError(400, "Não podes remover a tua própria conta a partir daqui.");
  }

  const { error } = await db
    .from("organization_members")
    .delete()
    .eq("id", target.id)
    .eq("organization_id", ctx.organization.id);

  if (error) {
    throw new OrgError(500, "Não foi possível remover o membro.");
  }
}

export async function setMemberOnlineStatus(
  ctx: WorkspaceContext,
  isOnline: boolean,
): Promise<OrganizationMemberRecord> {
  const db = getDb();
  const { data, error } = await db
    .from("organization_members")
    .update({
      is_online: isOnline,
      updated_at: new Date().toISOString(),
    })
    .eq("id", ctx.member.id)
    .eq("organization_id", ctx.organization.id)
    .select("*")
    .single<OrganizationMemberRecord>();

  if (error || !data) {
    throw new OrgError(500, "Não foi possível atualizar o teu estado de disponibilidade.");
  }

  return data;
}
