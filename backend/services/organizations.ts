import { Router, Response } from "express";
import type { AuthRequest } from "../middleware/auth.ts";
import {
  OrgError,
  resolveWorkspaceContext,
  listOrganizationMembers,
  updateOrganizationSettings,
  inviteOrganizationMember,
  updateOrganizationMember,
  removeOrganizationMember,
  setMemberOnlineStatus,
  type MemberRole,
  type MemberStatus,
  type RoutingMode,
} from "../services/organizations.ts";

const router = Router();

function handleError(res: Response, err: unknown, fallback: string) {
  if (err instanceof OrgError) {
    return res.status(err.status).json({ success: false, error: err.message });
  }
  console.error("[Team Route]", err);
  return res.status(500).json({ success: false, error: fallback });
}

function getUser(req: AuthRequest) {
  if (!req.user?.id) {
    throw new OrgError(401, "Sessão inválida. Inicia sessão novamente.");
  }
  return req.user;
}

// GET /api/team
router.get("/", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const members = await listOrganizationMembers(ctx.organization.id);
    const usedSeats = members.filter((m) => m.status === "invited" || m.status === "active").length;
    const maxSeats = Math.max(1, ctx.organization.max_agents || 1);

    return res.json({
      success: true,
      data: {
        organization: ctx.organization,
        currentMember: ctx.member,
        memberRole: ctx.memberRole,
        members,
        seats: {
          used: usedSeats,
          max: maxSeats,
          available: Math.max(0, maxSeats - usedSeats),
        },
      },
    });
  } catch (err) {
    return handleError(res, err, "Não foi possível carregar os dados da equipa.");
  }
});

// PATCH /api/team/organization
router.patch("/organization", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const { name, routing_mode } = (req.body ?? {}) as {
      name?: string;
      routing_mode?: RoutingMode;
    };

    const organization = await updateOrganizationSettings(ctx, { name, routing_mode });
    return res.json({ success: true, data: organization });
  } catch (err) {
    return handleError(res, err, "Não foi possível atualizar a organização.");
  }
});

// POST /api/team/members
router.post("/members", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const { email, display_name, role } = (req.body ?? {}) as {
      email?: string;
      display_name?: string;
      role?: MemberRole;
    };

    const member = await inviteOrganizationMember(ctx, {
      email: email ?? "",
      display_name,
      role,
    });
    return res.status(201).json({ success: true, data: member });
  } catch (err) {
    return handleError(res, err, "Não foi possível convidar o membro.");
  }
});

// PATCH /api/team/members/:id
router.patch("/members/:id", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const { display_name, role, status } = (req.body ?? {}) as {
      display_name?: string;
      role?: MemberRole;
      status?: MemberStatus;
    };

    const member = await updateOrganizationMember(ctx, req.params.id, {
      display_name,
      role,
      status,
    });
    return res.json({ success: true, data: member });
  } catch (err) {
    return handleError(res, err, "Não foi possível atualizar o membro.");
  }
});

// DELETE /api/team/members/:id
router.delete("/members/:id", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    await removeOrganizationMember(ctx, req.params.id);
    return res.json({ success: true });
  } catch (err) {
    return handleError(res, err, "Não foi possível remover o membro.");
  }
});

// POST /api/team/me/online
router.post("/me/online", async (req: AuthRequest, res: Response) => {
  try {
    const user = getUser(req);
    const ctx = await resolveWorkspaceContext(user.id, user.email);
    const { is_online } = (req.body ?? {}) as { is_online?: unknown };
    if (typeof is_online !== "boolean") {
      return res.status(400).json({ success: false, error: "Envia o estado 'is_online' como verdadeiro ou falso." });
    }

    const member = await setMemberOnlineStatus(ctx, is_online);
    return res.json({ success: true, data: member });
  } catch (err) {
    return handleError(res, err, "Não foi possível atualizar o estado online.");
  }
});

export default router;
