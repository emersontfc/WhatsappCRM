import { supabaseAdmin } from "../supabaseAdmin.ts";
import { getStarterMenuTemplate, type CanonicalBusinessType } from "../../shared/smartMenuTemplates.ts";
import { clearUserMenuStates } from "../automationManager.ts";

export interface ProvisionStarterResult {
  action: "created" | "updated" | "unchanged" | "kept_custom";
  menu: any | null;
  automation: any | null;
  niche: CanonicalBusinessType;
}

async function ensureStarterAutomation(
  userId: string,
  menuId: string,
  name: string,
  keywords: string,
  fallbackMessage: string,
  forceReplace: boolean
) {
  // Deactivate orphaned menu automations pointing to missing menus so they never fire blank replies
  try {
    await supabaseAdmin
      .from("automations")
      .update({ active: false })
      .eq("user_id", userId)
      .eq("response_type", "menu")
      .is("smart_menu_id", null);
  } catch {
    // Non-fatal cleanup
  }

  const { data: existing } = await supabaseAdmin
    .from("automations")
    .select("*")
    .eq("user_id", userId)
    .eq("smart_menu_id", menuId)
    .limit(1)
    .maybeSingle();

  if (existing) {
    if (!forceReplace && existing.active && existing.name === `Gatilho — ${name}` && existing.response) {
      return existing;
    }
    const { data: updated, error } = await supabaseAdmin
      .from("automations")
      .update({
        name: `Gatilho — ${name}`,
        trigger: "keyword",
        keyword: forceReplace ? keywords : existing.keyword || keywords,
        response: fallbackMessage,
        response_type: "menu",
        smart_menu_id: menuId,
        active: true,
      })
      .eq("id", existing.id)
      .eq("user_id", userId)
      .select()
      .single();
    if (error) throw error;
    return updated;
  }

  const { data: created, error } = await supabaseAdmin
    .from("automations")
    .insert({
      user_id: userId,
      name: `Gatilho — ${name}`,
      trigger: "keyword",
      keyword: keywords,
      response: fallbackMessage,
      response_type: "menu",
      smart_menu_id: menuId,
      delay: 0,
      active: true,
    })
    .select()
    .single();
  if (error) throw error;
  return created;
}

export async function provisionStarterFlowForNiche(
  userId: string,
  businessType?: string | null,
  options: { forceReplace?: boolean } = {}
): Promise<ProvisionStarterResult> {
  const forceReplace = Boolean(options.forceReplace);
  const template = getStarterMenuTemplate(businessType);

  const { data: existingMenus, error: listErr } = await supabaseAdmin
    .from("smart_menus")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (listErr) throw listErr;

  const menus = existingMenus ?? [];
  const starterMenu = menus.find((m: any) => Boolean(m.is_starter));
  const customMenus = menus.filter((m: any) => !m.is_starter);

  if (!forceReplace && !starterMenu && customMenus.length > 0) {
    return {
      action: "kept_custom",
      menu: null,
      automation: null,
      niche: template.niche,
    };
  }

  if (starterMenu) {
    if (!forceReplace && starterMenu.niche_template === template.niche && starterMenu.active) {
      const automation = await ensureStarterAutomation(
        userId,
        starterMenu.id,
        starterMenu.name || template.name,
        template.keywords,
        starterMenu.message || template.message,
        false
      );
      return {
        action: "unchanged",
        menu: starterMenu,
        automation,
        niche: template.niche,
      };
    }

    const { data: updatedMenu, error: updateErr } = await supabaseAdmin
      .from("smart_menus")
      .update({
        name: template.name,
        message: template.message,
        footer: template.footer,
        options: template.options,
        active: true,
        is_starter: true,
        niche_template: template.niche,
        updated_at: new Date().toISOString(),
      })
      .eq("id", starterMenu.id)
      .eq("user_id", userId)
      .select()
      .single();

    if (updateErr) throw updateErr;

    const automation = await ensureStarterAutomation(
      userId,
      updatedMenu.id,
      template.name,
      template.keywords,
      template.message,
      true
    );

    await clearUserMenuStates(userId);

    return {
      action: "updated",
      menu: updatedMenu,
      automation,
      niche: template.niche,
    };
  }

  const { data: createdMenu, error: createErr } = await supabaseAdmin
    .from("smart_menus")
    .insert({
      user_id: userId,
      name: template.name,
      message: template.message,
      footer: template.footer,
      options: template.options,
      active: true,
      is_starter: true,
      niche_template: template.niche,
      updated_at: new Date().toISOString(),
    })
    .select()
    .single();

  if (createErr) throw createErr;

  const automation = await ensureStarterAutomation(
    userId,
    createdMenu.id,
    template.name,
    template.keywords,
    template.message,
    false
  );

  await clearUserMenuStates(userId);

  return {
    action: "created",
    menu: createdMenu,
    automation,
    niche: template.niche,
  };
}

export async function loadActiveSmartMenu(userId: string): Promise<any | null> {
  try {
    const { data, error } = await supabaseAdmin
      .from("smart_menus")
      .select("*")
      .eq("user_id", userId)
      .eq("active", true)
      .order("is_starter", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error || !data) return null;
    return data;
  } catch {
    return null;
  }
}
