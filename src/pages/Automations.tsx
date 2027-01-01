import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { VoiceRecorder } from "../components/VoiceRecorder";
import { 
  Zap, 
  Plus, 
  Play, 
  Pause, 
  Trash2, 
  MessageSquare, 
  Clock, 
  Users,
  ChevronRight,
  Settings2,
  AlertCircle,
  Info,
  Paperclip,
  Image as ImageIcon,
  FileText,
  Music,
  X,
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Rocket,
  Mic,
  Hash
} from "lucide-react";
import { toast } from "sonner";
import { supabase, getUserId, getUser, isAdmin as checkIsAdmin } from "../supabase";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { cn, slugify } from "../lib/utils";
import { useActivation } from "../lib/useActivation";
import { useSubscription } from "../lib/useSubscription";
import { UpgradePrompt } from "../components/UpgradePrompt";
import { AutomationHubNav } from "../components/AutomationHubNav";

interface Automation {
  id: string;
  name: string;
  trigger: "keyword" | "new_contact" | "scheduled";
  keyword?: string;
  response: string;
  active: boolean;
  delay?: number; // Delay in seconds
  created_at: string;
  media_url?: string;
  media_type?: string;
  media_mimetype?: string;
  media_filename?: string;
  response_type?: "text" | "audio" | "menu";
  smart_menu_id?: string;
}

export default function Automations() {
  const navigate = useNavigate();
  const { isActivated, planDetails, loading: activationLoading } = useActivation();
  const { subscription, loading: subLoading } = useSubscription();
  const [loading, setLoading] = useState(true);
  const [automations, setAutomations] = useState<Automation[]>([]);
  const [menus, setMenus] = useState<any[]>([]);
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [recentMessages, setRecentMessages] = useState<any[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const responseTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [newAutomation, setNewAutomation] = useState<Partial<Automation>>({
    name: "",
    trigger: "keyword",
    keyword: "",
    response: "",
    active: true,
    delay: 2,
    media_type: "",
    response_type: "text",
    smart_menu_id: ""
  });

  const [previewAutoId, setPreviewAutoId] = useState<string | null>(null);
  const activePreviewAuto = automations.find((a) => a.id === previewAutoId) ?? automations[0] ?? null;

  // WhatsApp Preview Component
  const WhatsAppPreview = ({ automation }: { automation: Partial<Automation> }) => {
    const selectedMenu = menus.find(m => m.id === automation.smart_menu_id);
    
    return (
      <div className="w-full max-w-[320px] mx-auto bg-[#E5DDD5] rounded-[2.5rem] border-[8px] border-slate-900 aspect-[9/18] overflow-hidden shadow-2xl relative flex flex-col">
        {/* Phone Header */}
        <div className="bg-[#075E54] p-4 pt-8 flex items-center gap-3 text-white">
          <div className="h-8 w-8 rounded-full bg-slate-200/20 flex items-center justify-center">
            <Users size={16} />
          </div>
          <div className="flex-1">
            <p className="text-xs font-bold">O teu cliente</p>
            <p className="text-[10px] opacity-70">online</p>
          </div>
        </div>

        {/* Chat Area */}
        <div className="flex-1 p-3 space-y-4 overflow-y-auto custom-scrollbar bg-[url('https://user-images.githubusercontent.com/15075759/28719144-86dc0f70-73b1-11e7-911d-60d70fcded21.png')] bg-repeat">
          {/* Incoming Message (Trigger) */}
          {automation.trigger === 'keyword' && automation.keyword && (
            <div className="flex justify-start">
              <div className="bg-white p-2 rounded-lg rounded-tl-none shadow-sm max-w-[80%]">
                <p className="text-[11px] text-slate-900">{automation.keyword}</p>
                <p className="text-[9px] text-slate-400 text-right mt-1">10:00</p>
              </div>
            </div>
          )}

          {/* Outgoing Message (Response) */}
          <div className="flex justify-end animate-in fade-in slide-in-from-bottom-2 duration-500 delay-500">
            <div className="bg-[#DCF8C6] p-2 rounded-lg rounded-tr-none shadow-sm max-w-[85%] space-y-2">
              {automation.media_url && (
                <div className="rounded-md overflow-hidden bg-black/5 p-1">
                  {automation.media_type === 'image' ? (
                    <img src={automation.media_url} alt="Preview" className="w-full h-32 object-cover rounded" />
                  ) : (
                    <div className="flex items-center gap-2 p-2">
                      <FileText size={16} className="text-emerald-600" />
                      <span className="text-[10px] truncate">Documento anexo</span>
                    </div>
                  )}
                </div>
              )}

              {automation.response_type === 'menu' && selectedMenu ? (
                <div className="space-y-2">
                  <p className="text-[11px] text-slate-900 font-bold">{selectedMenu.message}</p>
                  <div className="space-y-1">
                    {selectedMenu.options?.map((opt: any, i: number) => (
                      <p key={i} className="text-[10px] text-slate-700">
                        {["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"][i + 1] || `${i + 1}️⃣`} {opt.label}
                      </p>
                    ))}
                  </div>
                  {selectedMenu.footer && (
                    <p className="text-[9px] text-slate-400 italic border-t border-emerald-100 pt-1 mt-1">
                      {selectedMenu.footer}
                    </p>
                  )}
                </div>
              ) : automation.response_type === 'audio' ? (
                <div className="flex items-center gap-2 bg-white/20 p-2 rounded-lg">
                  <Mic size={16} className="text-emerald-600" />
                  <div className="h-1 flex-1 bg-slate-200 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 w-1/3"></div>
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-900 whitespace-pre-wrap">
                  {automation.response || "Sua resposta aparecerá aqui..."}
                </p>
              )}
              <p className="text-[9px] text-slate-400 text-right">10:01</p>
            </div>
          </div>
        </div>

        {/* Chat Input */}
        <div className="p-2 bg-white flex items-center gap-2">
          <div className="flex-1 bg-slate-100 h-8 rounded-full px-3 flex items-center text-slate-400 text-[10px]">
            Mensagem
          </div>
          <div className="h-8 w-8 rounded-full bg-[#128C7E] flex items-center justify-center text-white">
            <Play size={14} fill="currentColor" />
          </div>
        </div>
      </div>
    );
  };

  const createResponseForButton = (label: string) => {
    const slug = slugify(label);
    setNewAutomation({
      name: `Resposta para: ${label}`,
      trigger: "keyword",
      keyword: slug,
      response: "",
      active: true,
      delay: 2,
      response_type: "text",
    });
    setIsAdding(true);
    setEditingId(null);
    setTimeout(() => responseTextareaRef.current?.focus(), 100);
  };

  useEffect(() => {
    if (activationLoading) return;
    const init = async () => {
      const userId = await getUserId();
      if (!userId) {
        setLoading(false);
        return;
      }
      setUserId(userId);

      // Initial automations fetch
      const { data: initialAutomations } = await supabase
        .from("automations")
        .select("*")
        .eq("user_id", userId);
      
      if (initialAutomations) {
        setAutomations(initialAutomations);
      }

      // Fetch smart menus
      const { data: initialMenus } = await supabase
        .from("smart_menus")
        .select("*")
        .eq("user_id", userId)
        .eq("active", true);
      
      if (initialMenus) {
        setMenus(initialMenus);
      }

      // Real-time automations subscription
      const channel = supabase
        .channel(`automations-${userId}`)
        .on('postgres_changes', { 
          event: '*', 
          schema: 'public', 
          table: 'automations',
          filter: `user_id=eq.${userId}`
        }, (payload) => {
          console.log("Realtime update:", payload);
          if (payload.eventType === 'INSERT') {
            setAutomations(prev => [...prev, payload.new as Automation]);
          } else if (payload.eventType === 'UPDATE') {
            setAutomations(prev => prev.map(a => a.id === payload.new.id ? payload.new as Automation : a));
          } else if (payload.eventType === 'DELETE') {
            setAutomations(prev => prev.filter(a => a.id !== payload.old.id));
          }
        })
        .subscribe();

      setLoading(false);

      return () => {
        supabase.removeChannel(channel);
      };
    };
    init();
  }, [activationLoading]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Check size (max 10MB)
    if (file.size > 10 * 1024 * 1024) {
      toast.error("O arquivo deve ter no máximo 10MB.");
      return;
    }

    setUploadingMedia(true);
    try {
      const userId = await getUserId();
      if (!userId) throw new Error("Usuário não identificado.");

      const fileExt = file.name.split('.').pop();
      const fileName = `${userId}/${Date.now()}.${fileExt}`;

      const { data, error } = await supabase.storage
        .from('media')
        .upload(fileName, file);

      if (error) throw error;

      const { data: { publicUrl } } = supabase.storage
        .from('media')
        .getPublicUrl(fileName);

      let mediaType = "document";
      if (file.type.startsWith("image/")) mediaType = "image";
      else if (file.type.startsWith("audio/")) mediaType = "audio";
      else if (file.type.startsWith("video/")) mediaType = "video";

      setNewAutomation(prev => ({
        ...prev,
        media_url: publicUrl,
        media_type: mediaType,
        media_mimetype: file.type,
        media_filename: file.name
      }));

      toast.success("Mídia anexada com sucesso!");
    } catch (err: any) {
      console.error("Upload error:", err);
      toast.error(err.message || "Erro ao fazer upload da mídia.");
    } finally {
      setUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAdd = async () => {
    const maxAutomations = planDetails?.automation_level === 'basic' ? 5 : 100;
    if (automations.length >= maxAutomations) {
      toast.error("Limite de automações atingido!");
      return;
    }
    
    if (!newAutomation.name || (!newAutomation.response && newAutomation.response_type === 'text')) {
      if (newAutomation.response_type === 'menu' && !newAutomation.smart_menu_id) {
        toast.error("Selecione um menu inteligente.");
        return;
      }
      if (newAutomation.response_type === 'text') {
        toast.error("Preencha o nome e a resposta.");
        return;
      }
    }
    
    try {
      const userId = await getUserId();
      if (!userId) throw new Error("Usuário não identificado.");
      
      const payload = {
        ...newAutomation,
        user_id: userId,
      };

      if (editingId) {
        const { data, error } = await supabase
          .from("automations")
          .update(payload)
          .eq("id", editingId)
          .select()
          .single();

        if (error) throw error;

        setAutomations(prev => prev.map(a => a.id === editingId ? data : a));
        toast.success("Automação atualizada com sucesso!");
      } else {
        const { data, error } = await supabase.from("automations").insert({
          ...payload,
          created_at: new Date().toISOString()
        }).select().single();

        if (error) throw error;

        if (data) {
          setAutomations(prev => [...prev, data]);
        }
        toast.success("Automação criada com sucesso!");
      }

      setIsAdding(false);
      setEditingId(null);
      setNewAutomation({
        name: "",
        trigger: "keyword",
        keyword: "",
        response: "",
        active: true,
        delay: 2,
        media_url: "",
        media_type: "",
        response_type: "text",
        smart_menu_id: ""
      });
    } catch (err: any) {
      console.error("Error saving automation:", err);
      toast.error(err.message || "Erro ao guardar automação.");
    }
  };

  const handleEdit = (auto: Automation) => {
    setNewAutomation({
      name: auto.name,
      trigger: auto.trigger,
      keyword: auto.keyword,
      response: auto.response,
      active: auto.active,
      delay: auto.delay,
      media_url: auto.media_url,
      media_type: auto.media_type,
      response_type: auto.response_type || "text",
      smart_menu_id: auto.smart_menu_id || ""
    });
    setEditingId(auto.id);
    setIsAdding(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const cancelEdit = () => {
    setIsAdding(false);
    setEditingId(null);
    setNewAutomation({
      name: "",
      trigger: "keyword",
      keyword: "",
      response: "",
      active: true,
      delay: 2,
      media_url: "",
      media_type: "",
      response_type: "text",
      smart_menu_id: ""
    });
  };

  const toggleActive = async (id: string, current: boolean) => {
    // Optimistic update
    setAutomations(prev => prev.map(a => a.id === id ? { ...a, active: !current } : a));
    
    try {
      const { error } = await supabase
        .from("automations")
        .update({ active: !current })
        .eq("id", id);
      if (error) throw error;
      toast.success(`Automação ${!current ? 'ativada' : 'desativada'}.`);
    } catch (err) {
      console.error("Failed to toggle automation:", err);
      // Rollback
      setAutomations(prev => prev.map(a => a.id === id ? { ...a, active: current } : a));
      toast.error("Erro ao alterar status da automação.");
    }
  };

  const handleDelete = async (id: string) => {
    // Optimistic update
    const original = [...automations];
    setAutomations(prev => prev.filter(a => a.id !== id));

    try {
      const { error } = await supabase
        .from("automations")
        .delete()
        .eq("id", id);
      if (error) throw error;
      toast.success("Automação excluída.");
    } catch (err) {
      console.error("Failed to delete automation:", err);
      // Rollback
      setAutomations(original);
      toast.error("Erro ao excluir automação.");
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  if (!isActivated) {
    return (
      <div className="space-y-8">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Automações</h2>
            <p className="text-slate-500">Crie fluxos automáticos para responder seus clientes.</p>
          </div>
        </div>

        <Card className="bg-amber-50 border-amber-200">
          <CardContent className="py-12 text-center space-y-4">
            <Zap size={48} className="mx-auto text-amber-400" />
            <h3 className="text-xl font-bold text-amber-900">Conta não Ativada</h3>
            <p className="text-amber-700 max-w-md mx-auto">
              Você precisa ativar sua conta com um código de licença para usar as automações.
            </p>
            <Button onClick={() => navigate("/activate")} className="bg-amber-600 hover:bg-amber-700">
              Ativar Agora
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-700">
      <AutomationHubNav />
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div>
          <h2 className="text-3xl font-bold text-slate-900 tracking-tight">Automações Inteligentes</h2>
          <p className="text-slate-500 mt-1">Cria fluxos automáticos e menus interativos para o teu atendimento.</p>
          {planDetails && automations.length >= (planDetails.automation_level === 'basic' ? 5 : 100) && (
            <div className="mt-4">
              <UpgradePrompt 
                title="Limite de Automações Atingido"
                description={`Você atingiu o limite de ${planDetails.automation_level === 'basic' ? 5 : 100} automações do seu plano.`} 
              />
            </div>
          )}
        </div>
        <Button 
          onClick={() => {
            setEditingId(null);
            setNewAutomation({
              name: "",
              trigger: "keyword",
              keyword: "",
              response: "",
              active: true,
              delay: 2,
              media_url: "",
              media_type: "",
              response_type: "text"
            });
            setIsAdding(true);
          }} 
          className="gap-2 bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl px-6 py-6 h-auto font-bold shadow-lg shadow-emerald-500/20 transition-all hover:scale-105 active:scale-95"
        >
          <Plus size={20} />
          Nova Automação
        </Button>
      </div>

      {isAdding && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start animate-in fade-in slide-in-from-top-4 duration-500">
          <div className="lg:col-span-8">
            <Card className="border-emerald-200 bg-emerald-50/30 backdrop-blur-xl overflow-hidden relative">
              <div className="absolute top-0 right-0 p-4 opacity-5">
                <Zap size={120} />
              </div>
              <CardHeader className="pb-4">
                <CardTitle className="text-xl font-bold text-slate-900">
                  {editingId ? "Editar Automação" : "Configurar Nova Automação"}
                </CardTitle>
                <CardDescription>
                  {editingId ? "Atualize os dados da sua automação." : "Defina o gatilho e a resposta automática para seus clientes."}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6 relative z-10">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Nome da Automação</label>
                    <Input 
                      placeholder="Ex: Boas-vindas" 
                      value={newAutomation.name}
                      onChange={e => setNewAutomation({...newAutomation, name: e.target.value})}
                      className="bg-white border-slate-200 rounded-xl focus:ring-emerald-500/20"
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Quando acontece</label>
                    <select 
                      className="flex h-10 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/20"
                      value={newAutomation.trigger}
                      onChange={e => setNewAutomation({...newAutomation, trigger: e.target.value as any})}
                    >
                      <option value="keyword">Palavra-chave</option>
                      <option value="new_contact">Novo contacto</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1">
                      Atraso (segundos)
                      <div className="group relative">
                        <Info size={12} className="text-slate-400 cursor-help" />
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block w-48 p-3 bg-slate-900 text-white text-[10px] rounded-xl shadow-xl z-50 leading-relaxed">
                          Tempo de espera antes de enviar a resposta. Recomendado: 2–5 s para parecer natural.
                        </div>
                      </div>
                    </label>
                    <Input 
                      type="number"
                      min="0"
                      max="60"
                      value={newAutomation.delay}
                      onChange={e => setNewAutomation({...newAutomation, delay: parseInt(e.target.value) || 0})}
                      className="bg-white border-slate-200 rounded-xl focus:ring-emerald-500/20"
                    />
                  </div>
                </div>

                {newAutomation.trigger === "keyword" && (
                  <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400 flex items-center gap-1">
                      Palavra-chave
                      <div className="group relative">
                        <Info size={12} className="text-slate-400 cursor-help" />
                        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block w-48 p-3 bg-slate-900 text-white text-[10px] rounded-xl shadow-xl z-50 leading-relaxed">
                          O bot responderá se a mensagem contiver esta palavra. Não diferencia maiúsculas/minúsculas.
                        </div>
                      </div>
                    </label>
                    <Input 
                      placeholder="Ex: preco, ajuda, ola" 
                      value={newAutomation.keyword}
                      onChange={e => setNewAutomation({...newAutomation, keyword: e.target.value})}
                      className="bg-white border-slate-200 rounded-xl focus:ring-emerald-500/20"
                    />
                  </div>
                )}

                <div className="space-y-2">
                  <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Tipo de Resposta</label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'text', label: 'Texto', icon: MessageSquare },
                      { id: 'audio', label: 'Áudio', icon: Music },
                      { id: 'menu', label: 'Menu Inteligente', icon: Hash }
                    ].map((type) => (
                      <button
                        type="button"
                        key={type.id}
                        onClick={() => setNewAutomation({...newAutomation, response_type: type.id as any})}
                        className={cn(
                          "flex flex-col items-center justify-center gap-2 p-4 rounded-2xl border transition-all",
                          newAutomation.response_type === type.id 
                            ? "bg-emerald-500 border-emerald-500 text-white shadow-lg shadow-emerald-500/20" 
                            : "bg-white border-slate-200 text-slate-500 hover:border-emerald-200"
                        )}
                      >
                        <type.icon size={20} />
                        <span className="text-xs font-bold">{type.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {newAutomation.response_type === "menu" && (
                  <div className="space-y-2 animate-in zoom-in-95">
                    <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Selecionar Menu Inteligente</label>
                    <select 
                      className="flex h-12 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/20"
                      value={newAutomation.smart_menu_id}
                      onChange={e => setNewAutomation({...newAutomation, smart_menu_id: e.target.value})}
                    >
                      <option value="">Selecione um menu...</option>
                      {menus.map(menu => (
                        <option key={menu.id} value={menu.id}>{menu.name}</option>
                      ))}
                    </select>
                    {menus.length === 0 && (
                      <p className="text-[10px] text-amber-600 font-medium">Você ainda não criou nenhum menu inteligente. <button onClick={() => navigate('/menu-builder')} className="underline">Criar agora</button></p>
                    )}
                  </div>
                )}

            {(newAutomation.response_type === "text" || newAutomation.response_type === "audio") && (
              <div className="space-y-2">
                <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Resposta Automática</label>
                <textarea 
                  className="flex min-h-[120px] w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/20 resize-none"
                  placeholder="Escreve a mensagem que será enviada..."
                  value={newAutomation.response}
                  onChange={e => setNewAutomation({...newAutomation, response: e.target.value})}
                />
              </div>
            )}

            <div className="space-y-2">
              <label className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Anexo (Opcional)</label>
              <div className="flex flex-wrap items-center gap-4">
                <input 
                  type="file" 
                  ref={fileInputRef}
                  className="hidden" 
                  accept="image/*,audio/*,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/zip"
                  onChange={handleFileUpload}
                />
                <Button 
                  type="button" 
                  variant="outline" 
                  className="gap-2 rounded-xl border-slate-200"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingMedia}
                >
                  {uploadingMedia ? (
                    <RefreshCw size={16} className="animate-spin" />
                  ) : (
                    <Paperclip size={16} />
                  )}
                  {uploadingMedia ? "A enviar..." : "Anexar ficheiro"}
                </Button>

                <Button 
                  type="button" 
                  variant="outline" 
                  className="gap-2 rounded-xl border-slate-200"
                  onClick={() => setIsRecording(!isRecording)}
                  disabled={uploadingMedia}
                >
                  <Mic size={16} />
                  {isRecording ? "Cancelar Áudio" : "Gravar Áudio"}
                </Button>

                {isRecording && (
                  <div className="w-full mt-4">
                    <VoiceRecorder 
                      onSend={(url) => {
                        setNewAutomation(prev => ({ ...prev, media_url: url, media_type: "audio", media_mimetype: "audio/ogg", media_filename: "audio.ogg" }));
                        setIsRecording(false);
                      }} 
                      onCancel={() => setIsRecording(false)} 
                    />
                  </div>
                )}

                {newAutomation.media_url && !isRecording && (
                  <div className="flex items-center gap-2 px-4 py-2 bg-emerald-500/10 text-emerald-600 rounded-xl text-sm border border-emerald-500/20 animate-in fade-in zoom-in-95">
                    {newAutomation.media_type === 'image' && <ImageIcon size={16} />}
                    {newAutomation.media_type === 'audio' && <Music size={16} />}
                    {newAutomation.media_type === 'document' && <FileText size={16} />}
                    <span className="font-medium">Mídia anexada</span>
                    <button 
                      type="button"
                      onClick={() => setNewAutomation(prev => ({ ...prev, media_url: "", media_type: "" }))}
                      className="ml-2 hover:text-red-500 transition-colors"
                    >
                      <X size={16} />
                    </button>
                  </div>
                )}
              </div>
              <p className="text-[10px] text-slate-400 italic">Suporta imagens, áudios e PDFs (Máx 10MB).</p>
            </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
                  <Button variant="ghost" onClick={cancelEdit} className="rounded-xl">Cancelar</Button>
                  <Button 
                    onClick={handleAdd}
                    className="bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl px-8 font-bold"
                  >
                    {editingId ? "Atualizar Automação" : "Guardar Automação"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="lg:col-span-4 sticky top-24">
            <div className="space-y-4">
              <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 text-center">Pré-visualização WhatsApp</p>
              <WhatsAppPreview automation={newAutomation} />
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6">
        {automations.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 md:py-32 bg-white rounded-3xl md:rounded-[3rem] border border-dashed border-slate-200 text-slate-400 space-y-6">
            <div className="w-20 h-20 md:w-24 md:h-24 bg-slate-50 rounded-full flex items-center justify-center">
              <Zap strokeWidth={1} className="size-10 md:size-12 text-slate-200" />
            </div>
            <div className="text-center space-y-2 px-4">
              <p className="text-lg md:text-xl font-bold text-slate-900">Nenhuma automação ativa</p>
              <p className="text-sm md:text-base text-slate-500 max-w-xs mx-auto">Comece criando sua primeira resposta automática para otimizar seu tempo.</p>
            </div>
            <Button 
              variant="outline" 
              onClick={() => setIsAdding(true)}
              className="rounded-2xl px-8 py-6 h-auto font-bold border-slate-200 hover:bg-emerald-50 hover:border-emerald-200"
            >
              Criar Agora
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="lg:col-span-7 space-y-3">
              {automations.map((auto) => {
                const isSelected = activePreviewAuto?.id === auto.id;
                return (
                  <div
                    key={auto.id}
                    onClick={() => setPreviewAutoId(auto.id)}
                    className={cn(
                      "rounded-2xl border bg-white p-4 sm:p-5 transition-all cursor-pointer",
                      isSelected
                        ? "border-emerald-300 ring-2 ring-emerald-500/15 shadow-sm"
                        : "border-slate-200 hover:border-slate-300",
                      !auto.active && "opacity-65"
                    )}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={cn(
                          "h-10 w-10 rounded-xl flex items-center justify-center shrink-0",
                          auto.active ? "bg-emerald-50 text-emerald-600 border border-emerald-200/70" : "bg-slate-100 text-slate-400"
                        )}>
                          <Zap className="size-5" />
                        </div>
                        <div className="min-w-0">
                          <h3 className="text-sm sm:text-base font-bold text-slate-900 leading-snug break-words">{auto.name}</h3>
                          <div className="flex flex-wrap items-center gap-2 mt-0.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              {auto.trigger === "keyword" ? <MessageSquare className="size-3" /> : <Users className="size-3" />}
                              {auto.trigger === "keyword" ? `"${auto.keyword}"` : "Novo cliente"}
                            </span>
                            <span className="text-slate-300">•</span>
                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                              <Clock className="size-3" />
                              {auto.delay || 0}s
                            </span>
                            <span className={cn(
                              "px-2 py-0.5 rounded-full text-[10px] font-bold",
                              auto.active ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
                            )}>
                              {auto.active ? "Ativa" : "Pausada"}
                            </span>
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0 self-end sm:self-start" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Editar automação"
                          className="text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-xl h-8 w-8"
                          onClick={() => handleEdit(auto)}
                        >
                          <Settings2 size={16} />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title={auto.active ? "Pausar" : "Ativar"}
                          className={cn("rounded-xl h-8 w-8", auto.active ? "text-amber-500 hover:bg-amber-50" : "text-emerald-600 hover:bg-emerald-50")}
                          onClick={() => toggleActive(auto.id, auto.active)}
                        >
                          {auto.active ? <Pause size={16} /> : <Play size={16} />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Apagar"
                          className="text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-xl h-8 w-8"
                          onClick={() => handleDelete(auto.id)}
                        >
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    </div>

                    <div className="mt-3 p-3 bg-slate-50 rounded-xl border border-slate-100">
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1">Resposta automática</p>
                      <p className="text-xs sm:text-sm text-slate-700 line-clamp-2 leading-relaxed">
                        {auto.response}
                      </p>
                      {auto.media_url && (
                        <div className="mt-2 inline-flex items-center gap-1.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-100">
                          {auto.media_type === 'image' && <ImageIcon size={12} />}
                          {auto.media_type === 'audio' && <Music size={12} />}
                          {auto.media_type === 'document' && <FileText size={12} />}
                          <span>Anexo incluído</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {activePreviewAuto && (
              <div className="lg:col-span-5 lg:sticky lg:top-6 rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Prévia no WhatsApp</h4>
                    <p className="text-xs text-slate-500 truncate">{activePreviewAuto.name}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleEdit(activePreviewAuto)}
                    className="text-xs shrink-0"
                  >
                    Editar fluxo
                  </Button>
                </div>
                <WhatsAppPreview automation={activePreviewAuto} />
              </div>
            )}
          </div>
        )}
      </div>

      <Card className="bg-slate-900 text-white border-none overflow-hidden relative shadow-2xl rounded-3xl md:rounded-[3rem]">
        <div className="absolute top-0 right-0 p-6 md:p-12 opacity-10 rotate-12">
          <Zap className="size-[120px] md:size-[180px]" />
        </div>
        <div className="absolute bottom-0 left-0 w-full h-1 bg-gradient-to-r from-emerald-500 via-blue-500 to-purple-500" />
        <CardContent className="p-8 md:p-12 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 md:gap-12 items-center">
            <div className="space-y-6">
              <div className="flex items-center gap-3 text-emerald-400">
                <div className="h-10 w-10 rounded-xl bg-emerald-500/20 flex items-center justify-center">
                  <AlertCircle size={20} />
                </div>
                <span className="text-[10px] font-bold uppercase tracking-[0.3em]">Dica de Especialista</span>
              </div>
              <div className="space-y-4">
                <h3 className="text-2xl md:text-4xl font-bold tracking-tight leading-tight">Potencializa o teu atendimento 24/7</h3>
                <p className="text-slate-400 text-base md:text-lg leading-relaxed">
                  Use automações inteligentes para responder perguntas frequentes instantaneamente. Isso economiza tempo e garante que seu cliente nunca fique sem resposta.
                </p>
              </div>
              <div className="flex flex-wrap gap-3 pt-4">
                <a href="/menu-builder" className="inline-flex items-center justify-center bg-emerald-500 hover:bg-emerald-600 text-white rounded-2xl px-6 py-3.5 text-sm font-bold shadow-lg shadow-emerald-500/20 transition-all">
                  Abrir Menu Inteligente
                </a>
                <a href="/models" className="inline-flex items-center justify-center text-white border border-white/20 hover:bg-white/10 rounded-2xl px-6 py-3.5 text-sm font-bold transition-all">
                  Modelos prontos
                </a>
                <a href="/docs" className="inline-flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 rounded-2xl px-5 py-3.5 text-sm font-bold transition-all">
                  Guia
                </a>
              </div>
            </div>
            <div className="hidden lg:grid grid-cols-2 gap-4 pb-8">
              {[
                { label: 'Total criadas', value: String(automations.length), icon: Zap },
                { label: 'Ativas agora', value: String(automations.filter((a) => a.active).length), icon: CheckCircle2 },
                { label: 'Pausadas', value: String(automations.filter((a) => !a.active).length), icon: Pause },
                { label: 'Por palavra-chave', value: String(automations.filter((a) => a.trigger === 'keyword').length), icon: MessageSquare }
              ].map((stat, i) => (
                <div key={i} className="p-6 bg-white/5 backdrop-blur-lg border border-white/10 rounded-3xl space-y-2">
                  <stat.icon size={24} className="text-emerald-400 mb-2" />
                  <p className="text-2xl font-bold">{stat.value}</p>
                  <p className="text-[10px] text-slate-400 uppercase tracking-widest font-bold">{stat.label}</p>
                </div>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
      <div className="h-16" aria-hidden="true" />
    </div>
  );
}
