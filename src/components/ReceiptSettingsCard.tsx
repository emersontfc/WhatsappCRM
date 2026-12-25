import { useEffect, useRef, useState } from "react";
import { FileText, Upload, Save, Image as ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { apiFetch } from "../lib/api";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "./ui/Card";
import { Button } from "./ui/Button";
import { Input } from "./ui/Input";

export function ReceiptSettingsCard() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [profile, setProfile] = useState({
    name: "",
    type: "general",
    description: "",
    timezone: "Africa/Maputo",
  });
  const [fields, setFields] = useState({
    nuit: "",
    address: "",
    phone: "",
    email: "",
    logo_url: "",
    receipt_footer: "",
  });

  useEffect(() => {
    apiFetch("/api/company/profile")
      .then((res) => {
        if (res?.success && res?.data) {
          const d = res.data;
          setProfile({
            name: d.name || "",
            type: d.type || "general",
            description: d.description || "",
            timezone: d.timezone || "Africa/Maputo",
          });
          const s = (d.settings && typeof d.settings === "object" ? d.settings : {}) as Record<string, any>;
          setFields({
            nuit: String(s.nuit || ""),
            address: String(s.address || ""),
            phone: String(s.phone || ""),
            email: String(s.email || ""),
            logo_url: String(s.logo_url || ""),
            receipt_footer: String(s.receipt_footer || ""),
          });
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  async function handleLogoUpload(file?: File) {
    if (!file) return;
    setUploading(true);
    try {
      const form = new FormData();
      form.append("logo", file);
      const res = await apiFetch("/api/company/logo", {
        method: "POST",
        body: form,
      });
      if (!res?.success || !res?.logo_url) throw new Error(res?.error || "Erro ao enviar logo.");
      setFields((f) => ({ ...f, logo_url: res.logo_url }));
      toast.success("Logo da empresa guardada! Já vai aparecer nos teus recibos PDF.");
    } catch (err: any) {
      toast.error(err?.message || "Não foi possível guardar a logo.");
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function handleSave() {
    setSaving(true);
    try {
      const current = await apiFetch("/api/company/profile");
      const existingSettings =
        current?.data?.settings && typeof current.data.settings === "object"
          ? current.data.settings
          : {};
      const res = await apiFetch("/api/company/profile", {
        method: "PUT",
        body: JSON.stringify({
          ...profile,
          settings: {
            ...existingSettings,
            nuit: fields.nuit.trim(),
            address: fields.address.trim(),
            phone: fields.phone.trim(),
            email: fields.email.trim(),
            logo_url: fields.logo_url.trim(),
            receipt_footer: fields.receipt_footer.trim(),
          },
        }),
      });
      if (!res?.success) throw new Error(res?.error || "Erro ao guardar.");
      toast.success("Dados fiscais e de recibos guardados!");
    } catch (err: any) {
      toast.error(err?.message || "Erro ao guardar dados do recibo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-slate-200 bg-white">
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2 text-slate-900">
          <FileText className="text-emerald-600" size={18} />
          Recibos Digitais PDF (Logo, NUIT e Localização)
        </CardTitle>
        <CardDescription>
          Personaliza os teus recibos em A4 e talão 80mm. Se deixares o NUIT em branco, o recibo sai em formato simples automaticamente.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {loading ? (
          <p className="text-sm text-slate-500">A carregar dados...</p>
        ) : (
          <>
            {/* Logo Upload */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-4 p-3.5 rounded-xl border border-slate-200 bg-slate-50">
              <div className="h-16 w-16 rounded-xl border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {fields.logo_url ? (
                  <img src={fields.logo_url} alt="Logo da empresa" className="h-full w-full object-contain" />
                ) : (
                  <ImageIcon size={22} className="text-slate-300" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-800">Logo da empresa nos recibos</p>
                <p className="text-[11px] text-slate-500">PNG, JPEG ou WebP até 3 MB.</p>
              </div>
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void handleLogoUpload(e.target.files?.[0])}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => fileRef.current?.click()}
                disabled={uploading}
                className="rounded-xl shrink-0"
              >
                <Upload size={14} className="mr-1.5" />
                {uploading ? "A enviar..." : "Carregar logo"}
              </Button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">NUIT (opcional)</label>
                <Input
                  placeholder="Ex.: 400123456"
                  value={fields.nuit}
                  onChange={(e) => setFields((f) => ({ ...f, nuit: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Telefone / WhatsApp</label>
                <Input
                  placeholder="Ex.: +258 84 123 4567"
                  value={fields.phone}
                  onChange={(e) => setFields((f) => ({ ...f, phone: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Localização / Endereço</label>
                <Input
                  placeholder="Ex.: Av. Julius Nyerere, nº 123, Maputo"
                  value={fields.address}
                  onChange={(e) => setFields((f) => ({ ...f, address: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600 block mb-1">Email institucional (opcional)</label>
                <Input
                  placeholder="Ex.: geral@empresa.co.mz"
                  value={fields.email}
                  onChange={(e) => setFields((f) => ({ ...f, email: e.target.value }))}
                  className="rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600 block mb-1">
                Rodapé do recibo (opcional)
              </label>
              <Input
                placeholder="Ex.: Obrigado pela sua preferência! Trocas até 7 dias."
                value={fields.receipt_footer}
                onChange={(e) => setFields((f) => ({ ...f, receipt_footer: e.target.value }))}
                className="rounded-xl"
              />
            </div>

            <Button onClick={handleSave} disabled={saving} className="rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold">
              <Save size={15} className="mr-1.5" />
              {saving ? "A guardar..." : "Guardar dados do recibo"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
