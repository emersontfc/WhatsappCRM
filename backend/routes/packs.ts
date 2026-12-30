import express from "express";
import { supabaseAdmin } from "../supabaseAdmin.ts";
import { AuthRequest } from "../middleware/auth.ts";

const router = express.Router();

// List public packs (includes optional niche; falls back gracefully before migration 51)
router.get("/list", async (_req: AuthRequest, res) => {
  try {
    let { data: packs, error } = await supabaseAdmin
      .from("model_packs")
      .select("id, name, description, niche")
      .eq("is_public", true)
      .order("name", { ascending: true });

    if (error && (error.code === "42703" || error.code === "PGRST204" || /niche/i.test(String(error.message || "")))) {
      const legacy = await supabaseAdmin
        .from("model_packs")
        .select("id, name, description")
        .eq("is_public", true)
        .order("name", { ascending: true });
      packs = (legacy.data ?? []).map((p) => ({ ...p, niche: null })) as typeof packs;
      error = legacy.error;
    }

    if (error) throw error;
    res.json({ success: true, data: packs });
  } catch (err: any) {
    console.error("Error fetching packs:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Debug route to list tables
router.get("/debug/tables", async (req: AuthRequest, res) => {
  try {
    const { data, error } = await supabaseAdmin
      .from("information_schema.tables")
      .select("table_name")
      .eq("table_schema", "public");
    
    if (error) throw error;
    res.json({ success: true, data });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Import pack into user's quick_replies
router.post("/import/:packId", async (req: AuthRequest, res) => {
  const userId = req.user?.id;
  const { packId } = req.params;

  if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

  try {
    // 1. Fetch pack items
    const { data: items, error: iError } = await supabaseAdmin
      .from("model_items")
      .select("*")
      .eq("pack_id", packId);

    if (iError) throw iError;
    if (!items || items.length === 0) throw new Error("Pack vazio ou não encontrado");

    // 2. Insert into quick_replies
    const repliesToInsert = items.map((item) => ({
      user_id: userId,
      trigger: item.trigger,
      response_text: item.response_text,
      response_type: item.response_type,
      audio_url: item.audio_url,
      match_type: item.match_type,
      created_at: new Date().toISOString(),
    }));

    const { error: insertError } = await supabaseAdmin
      .from("quick_reply")
      .insert(repliesToInsert);

    if (insertError) throw insertError;

    res.json({ success: true });
  } catch (err: any) {
    console.error("Error importing pack:", err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// Create a manual quick reply for the authenticated user
router.post("/my", async (req: AuthRequest, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });
    const trigger = typeof req.body?.trigger === "string" ? req.body.trigger.trim().slice(0, 80) : "";
    const responseText = typeof req.body?.response_text === "string" ? req.body.response_text.trim().slice(0, 2000) : "";
    if (!trigger || !responseText) {
      return res.status(400).json({ success: false, error: "Preenche o atalho e o texto da resposta." });
    }
    const { data, error } = await supabaseAdmin
      .from("quick_reply")
      .insert({
        user_id: userId,
        trigger,
        response_text: responseText,
        response_type: "text",
      })
      .select("*")
      .single();
    if (error) throw error;
    return res.status(201).json({ success: true, data });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message || "Erro ao criar resposta rápida." });
  }
});

// List user's quick replies
router.get("/my", async (req: AuthRequest, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    const { data, error } = await supabaseAdmin
      .from("quick_reply")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false });

    if (error) throw error;
    res.json({ success: true, data });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

// Delete a quick reply
router.delete("/:id", async (req: AuthRequest, res) => {
  try {
    const { id } = req.params;
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ success: false, error: "Unauthorized" });

    console.log(`[QuickReply] Attempting to delete reply ${id} for user ${userId}`);

    const { data, error, count } = await supabaseAdmin
      .from("quick_reply")
      .delete()
      .eq("id", id)
      .eq("user_id", userId)
      .select();

    if (error) {
      console.error(`[QuickReply] Delete error:`, error);
      throw error;
    }

    console.log(`[QuickReply] Delete result:`, { count, data });
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ success: false, error: error.message });
  }
});

export default router;
