import { Workflows } from "../components/Workflows";
import { NicheAnalyticsPanel } from "../components/NicheAnalyticsPanel";
import { RadarLeadsCard } from "../components/RadarLeadsCard";
import { DashboardStatusWidgets } from "../components/DashboardStatusWidgets";
import { OperationsStatus } from "../components/OperationsStatus";
import { useState, useEffect, useRef } from "react";
import type { User as AuthUser } from "@supabase/supabase-js";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { 
  QrCode, 
  RefreshCw, 
  CheckCircle2, 
  AlertCircle,
  MessageSquare, 
  Users, 
  Clock, 
  Zap, 
  ShieldAlert, 
  ChevronRight, 
  Phone, 
  Key, 
  Trash2, 
  Terminal, 
  Activity, 
  ExternalLink, 
  Pause, 
  UserPlus, 
  Bot, 
  Settings as SettingsIcon, 
  Search, 
  Copy, 
  Check, 
  Smartphone, 
  KeyRound,
  Calendar,
  CalendarCheck,
  CalendarPlus,
  Stethoscope,
  BellRing,
  Scissors,
  TrendingUp,
  Send,
  BarChart3,
  UserCheck,
  Sparkles,
  Building2,
  CheckCircle,
  User,
  MessageCircle,
  ShoppingCart,
  Package
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "../supabase";
import { Button } from "../components/ui/Button";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { cn } from "../lib/utils";
import { formatDateMZ, formatMT } from "../lib/whatsappText";
import { QuickStartBanner } from "../components/QuickStartBanner";
import { AxEmptyState } from "../components/ui/ax3";
import { useActivation } from "../lib/useActivation";
import { ApiError, apiFetch } from "../lib/api";
import { startDashboardPolling } from "../lib/dashboardPolling";
import { Badge } from "../components/ui/Badge";
import { TemplateModal } from "../components/TemplateModal";
import { QRCodeSVG } from "qrcode.react";

import { BusinessNiche, NICHE_CONFIGS, getStoredNiche, toCanonicalNiche } from "../lib/niches";

const WeeklyActivityChart = ({ 
  data, 
  metricLabel = "Mensagens",
  accentColor = "#10b981" 
}: { 
  data: { day: string; count: number; dateStr: string }[];
  metricLabel?: string;
  accentColor?: string;
}) => {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  
  const rawMax = Math.max(...data.map(d => d.count), 4);
  const maxCount = rawMax % 2 === 0 ? rawMax : rawMax + 1;
  const width = 500;
  const height = 145;
  const paddingLeft = 36;
  const paddingRight = 20;
  const paddingY = 22;
  const graphWidth = width - paddingLeft - paddingRight;
  const graphHeight = height - paddingY * 2;

  const points = data.map((d, idx) => {
    const x = paddingLeft + (idx / Math.max(data.length - 1, 1)) * graphWidth;
    const y = height - paddingY - (d.count / maxCount) * graphHeight;
    return { x, y, ...d };
  });

  const pathD = points.reduce((acc, p, i, arr) => {
    if (i === 0) return `M ${p.x} ${p.y}`;
    const prev = arr[i - 1];
    const cpX1 = prev.x + (p.x - prev.x) / 2;
    const cpY1 = prev.y;
    const cpX2 = prev.x + (p.x - prev.x) / 2;
    const cpY2 = p.y;
    return `${acc} C ${cpX1} ${cpY1}, ${cpX2} ${cpY2}, ${p.x} ${p.y}`;
  }, "");

  const areaD = points.length > 0 
    ? `${pathD} L ${points[points.length - 1].x} ${height - paddingY} L ${points[0].x} ${height - paddingY} Z`
    : "";

  return (
    <div className="w-full relative select-none">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-36 overflow-visible">
        <defs>
          <linearGradient id="chartGradient" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accentColor} stopOpacity="0.25" />
            <stop offset="100%" stopColor={accentColor} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Grid lines */}
        {[0, 0.5, 1].map((ratio, i) => {
          const y = height - paddingY - ratio * graphHeight;
          return (
            <g key={i}>
              <line
                x1={paddingLeft}
                y1={y}
                x2={width - paddingRight}
                y2={y}
                stroke="#f1f5f9"
                strokeDasharray="4 4"
                strokeWidth="1"
              />
              <text
                x={paddingLeft - 8}
                y={y + 3}
                textAnchor="end"
                className="text-[9px] font-bold fill-slate-400"
              >
                {Math.round(ratio * maxCount)}
              </text>
            </g>
          );
        })}

        {/* Area */}
        {areaD && <path d={areaD} fill="url(#chartGradient)" />}

        {/* Line */}
        {pathD && (
          <path 
            d={pathD} 
            fill="none" 
            stroke={accentColor} 
            strokeWidth="2.5" 
            strokeLinecap="round" 
            strokeLinejoin="round" 
          />
        )}

        {/* Points */}
        {points.map((p, idx) => (
          <g 
            key={idx} 
            className="cursor-pointer" 
            onMouseEnter={() => setHoveredIdx(idx)} 
            onMouseLeave={() => setHoveredIdx(null)}
            onTouchStart={() => setHoveredIdx(idx)}
          >
            {/* Larger invisible touch area for mobile taps */}
            <circle
              cx={p.x}
              cy={p.y}
              r={16}
              fill="transparent"
            />
            <circle
              cx={p.x}
              cy={p.y}
              r={hoveredIdx === idx ? 6 : 3.5}
              fill="#ffffff"
              stroke={accentColor}
              strokeWidth={hoveredIdx === idx ? 3 : 2}
              className="transition-all duration-150"
            />
            <text
              x={p.x}
              y={height - 3}
              textAnchor="middle"
              className={cn(
                "text-[10px] font-bold fill-slate-400 transition-colors",
                hoveredIdx === idx && "fill-slate-900 font-extrabold"
              )}
            >
              {p.day}
            </text>
          </g>
        ))}
      </svg>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div 
          className="absolute pointer-events-none -top-2 bg-white text-slate-900 text-[11px] font-semibold px-3 py-1.5 rounded-xl shadow-[0_8px_24px_rgba(15,23,42,0.12)] -translate-x-1/2 -translate-y-full transition-all duration-150 border border-slate-200 whitespace-nowrap"
          style={{ left: `${Math.min(88, Math.max(12, (points[hoveredIdx].x / width) * 100))}%` }}
        >
          <span className="text-slate-500">{points[hoveredIdx].day}</span>
          <span className="mx-1.5 text-slate-300">·</span>
          <span className="font-bold text-emerald-600 tabular-nums">
            {metricLabel === "Receita"
              ? formatMT(points[hoveredIdx].count)
              : `${points[hoveredIdx].count} ${metricLabel.toLowerCase()}`}
          </span>
        </div>
      )}
    </div>
  );
};

const ConnectionStatusBadge = ({ status }: { status: string | null }) => {
  let label = "Desconectado";
  let variant: "success" | "warning" | "error" | "info" = "error";
  let pulse = false;

  if (status === "connected") {
    label = "Conectado";
    variant = "success";
  } else if (status === "connecting" || status === "qr") {
    label = "Conectando";
    variant = "warning";
    pulse = true;
  }

  return (
    <Badge variant={variant} pulse={pulse} className="px-3 py-1.5 text-[10px] uppercase tracking-widest font-bold bg-white border border-slate-100 shadow-sm">
      <span className={cn("w-1.5 h-1.5 rounded-full mr-2", 
        variant === "success" ? "bg-emerald-500" : 
        variant === "warning" ? "bg-amber-500" : 
        "bg-red-500"
      )} />
      <span className="text-slate-700">{label}</span>
    </Badge>
  );
};

type DashboardUser = Pick<AuthUser, "id" | "email" | "user_metadata"> & { template_applied?: boolean };

export default function Dashboard({ user }: { user: DashboardUser }) {
  const navigate = useNavigate();
  const { hash } = useLocation();
  const userId = user.id;
  const { isActivated, plan, error: activationError, loading: activationLoading, retry: retryActivation } = useActivation(userId);
  const displayName = user.user_metadata?.full_name;
  const userName = typeof displayName === "string" && displayName ? displayName : user.email?.split("@")[0] || "Usuário";
  const [status, setStatus] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [me, setMe] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [connectionMethod, setConnectionMethod] = useState<"qr" | "code">("qr");
  const [pairingCountryCode, setPairingCountryCode] = useState("258");
  const [pairingPhone, setPairingPhone] = useState("");
  const [pairingCode, setPairingCode] = useState<string | null>(null);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [stats, setStats] = useState({
    contacts: 0,
    messages: 0,
    actions: 0
  });
  const [agent, setAgent] = useState<any>(null);
  const [recentMessages, setRecentMessages] = useState<any[]>([]);
  const [systemLogs, setSystemLogs] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<"messages" | "logs" | "leads">("messages");
  const [leads, setLeads] = useState<any[]>([]);
  const [showTemplateModal, setShowTemplateModal] = useState(user.template_applied === false);
  const [niche, setNiche] = useState<BusinessNiche>("general");
  const [chartMetric, setChartMetric] = useState<"messages" | "revenue">("messages");
  const [period, setPeriod] = useState<"today" | "7d" | "30d">("7d");
  const [productSort, setProductSort] = useState<"stock" | "price">("stock");
  const [messagesUsed, setMessagesUsed] = useState(0);
  const [weeklyActivity, setWeeklyActivity] = useState<{ day: string; count: number; dateStr: string }[]>([]);
  const [weeklyRevenue, setWeeklyRevenue] = useState<{ day: string; count: number; dateStr: string }[]>([]);
  const [ordersSummary, setOrdersSummary] = useState({ count: 0, total: 0 });
  const [topProducts, setTopProducts] = useState<{ id: string; name: string; stock: number; price: number; currency?: string }[]>([]);
  const [lowStockProducts, setLowStockProducts] = useState<{ id: string; name: string; stock: number }[]>([]);
  const [todayAppointments, setTodayAppointments] = useState<{ id: string; service_name?: string; appointment_date?: string }[]>([]);

  useEffect(() => {
    const handleNicheChange = () => {
      setNiche(getStoredNiche());
    };
    window.addEventListener("crm_niche_changed", handleNicheChange);
    return () => window.removeEventListener("crm_niche_changed", handleNicheChange);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    void apiFetch("/api/company/profile", { accountId: userId, signal, timeout: 8_000 }).then((response) => {
      if (!signal.aborted && response?.success && response.data?.userId === userId && typeof response.data.type === "string") {
        setNiche(toCanonicalNiche(response.data.type));
      }
    }).catch(() => {});
    void apiFetch("/api/agent", { accountId: userId, signal, timeout: 8_000 }).then((response) => {
      if (!signal.aborted && response?.success && response.data?.user_id === userId) setAgent(response.data);
    }).catch(() => {});
    return () => controller.abort();
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const { signal } = controller;
    let pendingMessages: Promise<void> | undefined;
    let newMessagesDuringRefresh = false;

    const fetchLeads = async () => {
      const { data, error } = await supabase
        .from("leads")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20)
        .abortSignal(signal);
      if (signal.aborted || error) return;
      
      const cleanLeads = (data || []).filter((l: any) => {
        const p = (l.phone || "").replace(/\D/g, "");
        return p && !p.startsWith("120363") && p.length >= 8 && p.length <= 14;
      });
      setLeads(cleanLeads);
    };

    const refreshMessages = (newMessage = false) => {
      if (signal.aborted || document.hidden) return;
      if (pendingMessages && newMessage) newMessagesDuringRefresh = true;
      pendingMessages ??= (async () => {
        do {
          newMessagesDuringRefresh = false;
          await fetchRecentMessages(userId, signal);
        } while (newMessagesDuringRefresh && !signal.aborted && !document.hidden);
      })().finally(() => { pendingMessages = undefined; });
      return pendingMessages;
    };

    const activity = supabase.channel(`dashboard-activity-${userId}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `user_id=eq.${userId}` }, () => {
        void refreshMessages(true)?.catch((error) => console.error("Dashboard messages refresh failed:", error));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "logs", filter: `user_id=eq.${userId}` }, (payload) => {
        if (signal.aborted || document.hidden) return;
        setSystemLogs((previous) => [payload.new, ...previous.filter((log) => log.id !== payload.new.id)].slice(0, 20));
      })
      .subscribe();

    const stopPolling = startDashboardPolling(async () => {
      await Promise.all([fetchStats(userId, signal), refreshMessages(), fetchSystemLogs(userId, signal), fetchLeads()]);
    }, 30_000);

    return () => {
      stopPolling();
      controller.abort();
      void supabase.removeChannel(activity);
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const { signal } = controller;

    const fetchWeeklyData = async () => {
      try {
        const days = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
        const now = new Date();
        const last7Days: { day: string; count: number; dateStr: string; start: Date; end: Date }[] = [];

        for (let i = 6; i >= 0; i--) {
          const d = new Date();
          d.setDate(now.getDate() - i);
          const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
          const end = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
          const dayName = days[d.getDay()];
          const dateStr = `${d.getDate()}/${d.getMonth() + 1}`;
          last7Days.push({ day: dayName, count: 0, dateStr, start, end });
        }

        const sevenDaysAgo = last7Days[0].start.toISOString();

        const [msgRes, ordRes] = await Promise.all([
          supabase
            .from("messages")
            .select("timestamp")
            .eq("user_id", userId)
            .gte("timestamp", sevenDaysAgo)
            .abortSignal(signal),
          supabase
            .from("orders")
            .select("total_amount,status,created_at")
            .eq("user_id", userId)
            .gte("created_at", sevenDaysAgo)
            .abortSignal(signal),
        ]);

        if (signal.aborted) return;

        const msgBuckets = last7Days.map((b) => ({ ...b, count: 0 }));
        if (!msgRes.error && msgRes.data) {
          msgRes.data.forEach((m) => {
            const t = new Date(m.timestamp).getTime();
            const bucket = msgBuckets.find((b) => t >= b.start.getTime() && t <= b.end.getTime());
            if (bucket) bucket.count++;
          });
        }

        const revBuckets = last7Days.map((b) => ({ ...b, count: 0 }));
        if (!ordRes.error && ordRes.data) {
          ordRes.data.forEach((o: any) => {
            const statusStr = String(o.status || "").toLowerCase();
            if (statusStr === "cancelled" || statusStr === "canceled") return;
            const t = new Date(o.created_at).getTime();
            const bucket = revBuckets.find((b) => t >= b.start.getTime() && t <= b.end.getTime());
            if (bucket) bucket.count += Number(o.total_amount || 0);
          });
        }

        setWeeklyActivity(msgBuckets.map((b) => ({ day: b.day, count: b.count, dateStr: b.dateStr })));
        setWeeklyRevenue(revBuckets.map((b) => ({ day: b.day, count: Math.round(b.count), dateStr: b.dateStr })));
      } catch (e) {
        console.error("Error fetching weekly data:", e);
      }
    };

    const stopPolling = startDashboardPolling(fetchWeeklyData, 30_000);
    return () => {
      stopPolling();
      controller.abort();
    };
  }, [userId]);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    const { signal } = controller;

    const fetchOperationalData = async () => {
      try {
        const now = new Date();
        const sinceDate = new Date(now);
        if (period === "today") {
          sinceDate.setHours(0, 0, 0, 0);
        } else {
          sinceDate.setDate(now.getDate() - (period === "30d" ? 29 : 6));
          sinceDate.setHours(0, 0, 0, 0);
        }
        const todayStr = now.toISOString().slice(0, 10);

        const [ordersRes, productsRes, apptRes] = await Promise.all([
          supabase
            .from("orders")
            .select("id,total_amount,status,created_at")
            .eq("user_id", userId)
            .gte("created_at", sinceDate.toISOString())
            .abortSignal(signal),
          supabase
            .from("products")
            .select("id,name,stock,price,currency,is_active")
            .eq("user_id", userId)
            .eq("is_active", true)
            .limit(50)
            .abortSignal(signal),
          supabase
            .from("appointments")
            .select("id,service_name,appointment_date,status")
            .eq("user_id", userId)
            .gte("appointment_date", `${todayStr}T00:00:00`)
            .lte("appointment_date", `${todayStr}T23:59:59`)
            .abortSignal(signal),
        ]);

        if (signal.aborted) return;

        if (!ordersRes.error && ordersRes.data) {
          const valid = ordersRes.data.filter((o: any) => {
            const s = String(o.status || "").toLowerCase();
            return s !== "cancelled" && s !== "canceled";
          });
          setOrdersSummary({
            count: valid.length,
            total: valid.reduce((acc: number, o: any) => acc + Number(o.total_amount || 0), 0),
          });
        }

        if (!productsRes.error && productsRes.data) {
          const items = productsRes.data.map((p: any) => ({
            id: String(p.id),
            name: String(p.name || "Produto"),
            stock: Number(p.stock ?? 0),
            price: Number(p.price ?? 0),
            currency: p.currency ? String(p.currency) : "MT",
          }));
          setTopProducts(items);
          setLowStockProducts(items.filter((p) => p.stock > 0 && p.stock <= 5));
        }

        if (!apptRes.error && apptRes.data) {
          const active = apptRes.data.filter((a: any) => {
            const s = String(a.status || "").toLowerCase();
            return s !== "cancelled" && s !== "canceled";
          });
          setTodayAppointments(active.map((a: any) => ({
            id: String(a.id),
            service_name: a.service_name ? String(a.service_name) : "Agendamento",
            appointment_date: a.appointment_date ? String(a.appointment_date) : undefined,
          })));
        }
      } catch {
        // Non-fatal optional dashboard enrichments
      }
    };

    const stopPolling = startDashboardPolling(fetchOperationalData, 30_000);
    return () => {
      stopPolling();
      controller.abort();
    };
  }, [userId, period]);

  const fetchRecentMessages = async (uId: string, signal: AbortSignal) => {
    const { data: initialMessages, error } = await supabase
      .from("messages")
      .select("*")
      .eq("user_id", uId)
      .order("timestamp", { ascending: false })
      .limit(20)
      .abortSignal(signal);
    if (signal.aborted || error) return;

    const messages = initialMessages ?? [];
    const contactIds = [...new Set(messages.map((message) => message.contact_id).filter(Boolean))];
    const { data: contactsData } = contactIds.length
      ? await supabase
        .from("contacts")
        .select("id, name, phone")
        .eq("user_id", uId)
        .in("id", contactIds)
        .abortSignal(signal)
      : { data: [] };
    if (signal.aborted) return;

    const contactsById = new Map((contactsData ?? []).map((contact) => [contact.id, contact]));
    const enriched = messages
      .map((message) => ({ ...message, contacts: contactsById.get(message.contact_id) }))
      .filter((m) => {
        const phone = String(m.contacts?.phone || "");
        const jid = String((m as any).jid || (m as any).remote_jid || "");
        if (phone.includes("@g.us") || phone.endsWith("g.us") || jid.includes("@g.us")) return false;
        if ((m.contacts as any)?.is_group === true) return false;
        return true;
      });
    setRecentMessages(enriched);
  };

  const fetchSystemLogs = async (uId: string, signal: AbortSignal) => {
    const { data, error } = await supabase
      .from("logs")
      .select("*")
      .eq("user_id", uId)
      .order("created_at", { ascending: false })
      .limit(20)
      .abortSignal(signal);
    if (!signal.aborted && !error) setSystemLogs(data ?? []);
  };

  const fetchStats = async (userId: string, signal: AbortSignal) => {
    const count = (table: "contacts" | "messages" | "agent_logs") => supabase.from(table)
      .select("id", { count: "exact", head: true }).eq("user_id", userId).abortSignal(signal);
    const { count: contactsCount } = await count("contacts");
    const { count: messagesCount } = await count("messages").eq("type", "outbound");
    const { count: actionsCount } = await count("agent_logs");
    const { data: subscription } = await supabase.from("subscriptions")
      .select("messages_used").eq("user_id", userId).abortSignal(signal).maybeSingle();
    if (signal.aborted) return;

    if (subscription) setMessagesUsed(subscription.messages_used ?? 0);
    setStats((current) => ({
      contacts: contactsCount ?? current.contacts,
      messages: messagesCount ?? current.messages,
      actions: actionsCount ?? current.actions
    }));
  };

  const statusRequest = useRef<AbortController | null>(null);

  const checkStatus = async (manual = false) => {
    if (statusRequest.current) return;

    const request = new AbortController();
    statusRequest.current = request;
    const statusTimeout = window.setTimeout(() => request.abort(), 8_000);
    const signal = request.signal;
    try {
      const data = await apiFetch("/api/whatsapp/status", { accountId: userId, signal });
      if (signal.aborted) return;
      if (data?.success !== true || typeof data.status !== "string") throw new Error("O WhatsApp não confirmou o estado da ligação.");
      
      if (data.status === "connected") {
        setStatus("connected");
        setQr(null);
        setPairingCode(null);
        if (manual) toast.success("Conectado com sucesso!");
        
        // Fetch 'me' info if connected
        try {
          const meData = await apiFetch("/api/whatsapp/me", { accountId: userId, signal });
          if (!signal.aborted && meData?.me) setMe(meData.me);
        } catch (e) {}
      } else if (data.status === "qr") {
        // Fetch QR code specifically FIRST to avoid UI flicker
        const qrData = await apiFetch("/api/whatsapp/qr", { accountId: userId, signal });
        if (signal.aborted) return;
        
        if (qrData.qr) {
          setQr(qrData.qr);
          setStatus("qr");
        } else {
          // If status is QR but no code yet, just wait
          setStatus("connecting");
          setQr(null);
        }
      } else if (data.status === "connecting") {
        // Just wait if it's still connecting
        setStatus("connecting");
        setQr(null);
      } else if (data.status === "pairing_code") {
        setStatus("pairing_code");
        setQr(null);
        if (data.pairingCode) setPairingCode(data.pairingCode);
      } else {
        setStatus(data.status || "disconnected");
        setQr(null);
        if (data.status === "disconnected") setPairingCode(null);
        if (manual && data.status === "disconnected") toast.info("Desconectado.");
      }
      
      if (!signal.aborted) setError(null);
    } catch (failure) {
      if (!manual || request.signal.aborted) return;
      toast.error(failure instanceof ApiError && failure.status === 401
        ? "A sessão terminou. Inicia sessão novamente."
        : "Não foi possível verificar a ligação ao WhatsApp. Tenta novamente.");
    } finally {
      window.clearTimeout(statusTimeout);
      if (statusRequest.current === request) statusRequest.current = null;
    }
  };

  const connect = async (refreshQr = false) => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch(`/api/whatsapp/connect`, {
        accountId: userId,
        method: "POST",
        body: JSON.stringify({ refreshQr }),
      });
      
      setStatus(data.status || "connecting");
      if (data.status === "connected") toast.success("WhatsApp ligado.");
      else toast.info("A iniciar a ligação…");
    } catch (err: any) {
      console.error("[WhatsApp] Failed to connect:", err);
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const resetSession = async () => {
    if (!userId) return;
    setLoading(true);
    setError(null);
    try {
      const response = await apiFetch("/api/whatsapp/reset", {
        accountId: userId,
        method: "POST",
        timeout: 20_000
      });
      if (response?.success !== true) throw new Error("Não foi possível confirmar a reposição da sessão.");
      setStatus("disconnected");
      setQr(null);
      setPairingCode(null);
      setMe(null);
      toast.success("Sessão desligada.");
    } catch (err: any) {
      console.error("Failed to reset:", err);
      setError(err.message);
      toast.error("Erro ao resetar sessão.");
    } finally {
      setLoading(false);
    }
  };

  const handleRequestPairingCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!userId) return;
    const typedDigits = pairingPhone.replace(/\D/g, "");
    const countryDigits = pairingCountryCode.replace(/\D/g, "");
    const fullPhone = /^8[2-7]\d{7}$/.test(typedDigits)
      ? `258${typedDigits}`
      : typedDigits.length >= 10 && (!countryDigits || typedDigits.startsWith(countryDigits))
        ? typedDigits
        : `${countryDigits}${typedDigits}`;
    if (!fullPhone || fullPhone.length < 10 || fullPhone.length > 15) {
      toast.error("Escreve um número válido (ex: 84 123 4567 ou 258841234567).");
      return;
    }
    setGeneratingCode(true);
    try {
      toast.info("A gerar código no WhatsApp...");
      const data = await apiFetch("/api/whatsapp/pairing-code", {
        accountId: userId,
        method: "POST",
        body: JSON.stringify({ phone: fullPhone })
      });
      const displayCode = data.formattedCode || data.code;
      if (data.success && displayCode) {
        setPairingCode(displayCode);
        setStatus("pairing_code");
        toast.success("Código gerado! Escreve-o no WhatsApp do teu telemóvel.");
      } else {
        throw new Error(data.error || "Não foi possível gerar o código.");
      }
    } catch (err: any) {
      console.error("Pairing code error:", err);
      toast.error(err.message || "Erro ao pedir código de ligação.");
    } finally {
      setGeneratingCode(false);
    }
  };

  const copyPairingCode = () => {
    if (!pairingCode) return;
    navigator.clipboard.writeText(pairingCode.replace(/-/g, ""));
    setCopiedCode(true);
    toast.success("Código copiado!");
    setTimeout(() => setCopiedCode(false), 3000);
  };

  const pauseSession = async () => {
    setLoading(true);
    setError(null);
    try {
      await apiFetch(`/api/whatsapp/pause`, {
        accountId: userId,
        method: "POST",
      });
      setStatus("paused");
      setMe(null);
      toast.success("Conexão pausada com sucesso!");
    } catch (err: any) {
      console.error("Failed to pause:", err);
      setError(err.message);
      toast.error("Erro ao pausar conexão.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (activationLoading || !isActivated || !userId) return;
    const stopPolling = startDashboardPolling(checkStatus, 5_000);
    return () => {
      stopPolling();
      statusRequest.current?.abort();
      statusRequest.current = null;
    };
  }, [activationLoading, isActivated, userId]);

  const toggleAgent = async () => {
    if (!userId) return;
    const currentActive = Boolean(agent?.is_active);
    const newState = !currentActive;

    // Optimistic UI update
    setAgent((prev: any) => ({ ...(prev || {}), is_active: newState }));

    try {
      const response = await apiFetch("/api/agent/toggle", {
        accountId: userId,
        method: "POST",
        body: JSON.stringify({ is_active: newState })
      });
      if (response?.success && response?.data) {
        setAgent(response.data);
      }
      toast.success(newState ? "Smart Bot ativado!" : "Smart Bot desativado.");
    } catch (err: any) {
      // Revert optimistic update on error
      setAgent((prev: any) => ({ ...(prev || {}), is_active: currentActive }));
      console.error("Erro ao alternar status do bot:", err);
      toast.error(err.message || "Erro ao alterar estado do bot.");
    }
  };

  const isFree = !plan || plan === "Free";
  const currentNicheConfig = NICHE_CONFIGS[niche];

  // Daily message limit based on subscription plan
  const dailyMessageLimit = plan === "Pro" ? 5000 : plan === "Business" ? 20000 : 500;
  const currentMessagesUsed = messagesUsed || stats.messages;
  const usagePercentage = Math.min(100, Math.round((currentMessagesUsed / dailyMessageLimit) * 100));

  const { kpi1, kpi2, kpi3 } = NICHE_CONFIGS.general;
  const Kpi1Icon = kpi1.icon;
  const Kpi2Icon = kpi2.icon;
  const Kpi3Icon = kpi3.icon;

  useEffect(() => {
    if (!activationLoading && hash === "#ligar-whatsapp") {
      document.getElementById("ligar-whatsapp")?.scrollIntoView({ block: "start" });
    }
  }, [activationLoading, hash]);

  if (activationLoading) {
    return (
      <div role="status" className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-slate-600">
        <div aria-hidden="true" className="h-8 w-8 animate-spin rounded-full border-4 border-emerald-600 border-t-transparent" />
        A consultar a subscrição…
      </div>
    );
  }

  const awaitingReplyCount = recentMessages.filter((m) => {
    const t = String(m.type || m.direction || "").toLowerCase();
    return t === "inbound" || m.from_me === false;
  }).length;
  const aiResolvedPct = stats.messages > 0
    ? Math.min(100, Math.round((stats.actions / Math.max(stats.messages, 1)) * 100))
    : 0;
  const sortedProducts = [...topProducts]
    .sort((a, b) => (productSort === "price" ? b.price - a.price : b.stock - a.stock))
    .slice(0, 4);
  const recentConvos = (() => {
    const seen = new Set<string>();
    const list: any[] = [];
    for (const msg of recentMessages) {
      const key = String(msg.contact_id || msg.contacts?.phone || msg.id);
      if (seen.has(key)) continue;
      seen.add(key);
      list.push(msg);
      if (list.length >= 4) break;
    }
    return list;
  })();
  const attentionTotal =
    (awaitingReplyCount > 0 ? 1 : 0) +
    (todayAppointments.length > 0 ? 1 : 0) +
    (lowStockProducts.length > 0 ? 1 : 0);
  const todayFormatted = formatDateMZ(new Date());
  const isAppointmentMode = [
    "clinica", "clinic", "barbearia", "salon", "beleza", "servicos", "services", "escola", "education",
  ].includes(String(niche || "").toLowerCase());

  return (
    <div className="space-y-4 sm:space-y-5 w-full pb-24">
      {activationError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <p role="alert">{activationError}</p>
          <Button variant="outline" size="sm" onClick={retryActivation}>Tentar novamente</Button>
        </div>
      )}

      {/* Clean Blueprint Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
              Dashboard
            </h2>
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border",
                status === "connected"
                  ? "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                  : status === "connecting" || status === "qr" || status === "pairing_code"
                    ? "bg-amber-50 text-amber-700 border-amber-200/80"
                    : "bg-slate-100 text-slate-600 border-slate-200"
              )}
            >
              <span
                className={cn(
                  "h-1.5 w-1.5 rounded-full",
                  status === "connected"
                    ? "bg-emerald-500"
                    : status === "connecting" || status === "qr" || status === "pairing_code"
                      ? "bg-amber-500 animate-pulse"
                      : "bg-slate-400"
                )}
              />
              {status === "connected"
                ? "WhatsApp Ligado"
                : status === "connecting" || status === "qr" || status === "pairing_code"
                  ? "A ligar..."
                  : "WhatsApp Desligado"}
            </span>
            <button
              type="button"
              onClick={() => navigate("/settings?tab=niche")}
              title="Alterar modo de negócio"
              className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/50 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
            >
              <currentNicheConfig.icon size={12} className="text-emerald-600 shrink-0" />
              <span className="truncate max-w-[170px]">{currentNicheConfig.badge}</span>
            </button>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Resumo da tua operação · {todayFormatted}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap shrink-0">
          <select
            aria-label="Período do dashboard"
            value={period}
            onChange={(e) => setPeriod(e.target.value as "today" | "7d" | "30d")}
            className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-400 cursor-pointer"
          >
            <option value="today">Hoje</option>
            <option value="7d">Últimos 7 dias</option>
            <option value="30d">Últimos 30 dias</option>
          </select>

          {!isFree && (
            <button
              type="button"
              onClick={toggleAgent}
              title={agent?.is_active ? "Pausar Smart Bot" : "Ativar Smart Bot"}
              className={cn(
                "h-9 inline-flex items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors cursor-pointer",
                agent?.is_active
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100/70"
                  : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
              )}
            >
              <Bot size={14} className={agent?.is_active ? "text-emerald-600" : "text-slate-400"} />
              <span>{agent?.is_active ? "IA Ativa" : "IA Pausada"}</span>
            </button>
          )}

          <Button
            onClick={() => void checkStatus(true)}
            variant="outline"
            size="sm"
            className="h-9 w-9 p-0 rounded-xl border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/50 flex items-center justify-center"
            title="Sincronizar estado do WhatsApp"
          >
            <RefreshCw size={14} className={cn(loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* Row 1: 4 Clean KPI Cards (matches blueprint exactly) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-slate-500">
            <TrendingUp size={15} className="text-emerald-600 shrink-0" />
            <span className="text-xs font-medium truncate">Receita</span>
          </div>
          <p className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums leading-tight truncate">
            {formatMT(ordersSummary.total)}
          </p>
          <div>
            <span className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
              ordersSummary.total > 0 ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"
            )}>
              {ordersSummary.total > 0
                ? `${ordersSummary.count} ${ordersSummary.count === 1 ? "venda" : "vendas"}`
                : "Sem vendas no período"}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-slate-500">
            <MessageSquare size={15} className="text-slate-600 shrink-0" />
            <span className="text-xs font-medium truncate">Conversas</span>
          </div>
          <p className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums leading-tight truncate">
            {stats.contacts.toLocaleString("pt-MZ")}
          </p>
          <div>
            <span className={cn(
              "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold",
              awaitingReplyCount > 0 ? "bg-amber-50 text-amber-700" : "bg-emerald-50 text-emerald-700"
            )}>
              {awaitingReplyCount > 0 ? `${awaitingReplyCount} por responder` : "Tudo em dia"}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-slate-500">
            {isAppointmentMode ? (
              <Calendar size={15} className="text-slate-600 shrink-0" />
            ) : (
              <ShoppingCart size={15} className="text-slate-600 shrink-0" />
            )}
            <span className="text-xs font-medium truncate">
              {isAppointmentMode ? "Agenda hoje" : "Pedidos"}
            </span>
          </div>
          <p className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums leading-tight truncate">
            {isAppointmentMode
              ? todayAppointments.length.toLocaleString("pt-MZ")
              : ordersSummary.count.toLocaleString("pt-MZ")}
          </p>
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-slate-500 tabular-nums truncate">
              {isAppointmentMode
                ? (todayAppointments[0]?.service_name || "Agenda livre hoje")
                : `${formatMT(ordersSummary.total)} total`}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col gap-2 min-w-0">
          <div className="flex items-center gap-1.5 text-slate-500">
            <Bot size={15} className="text-emerald-600 shrink-0" />
            <span className="text-xs font-medium truncate">Resolvidas por IA</span>
          </div>
          <p className="text-2xl sm:text-[26px] font-bold tracking-tight text-slate-900 tabular-nums leading-tight truncate">
            {aiResolvedPct}%
          </p>
          <div>
            <span className="inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold bg-emerald-50 text-emerald-700">
              {stats.actions.toLocaleString("pt-MZ")} ações IA
            </span>
          </div>
        </div>
      </div>

      {/* Row 2: Desempenho Semanal (7 cols) + Requer Atenção (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <section className="lg:col-span-7 xl:col-span-8 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              Desempenho Semanal
            </h3>
            <div className="inline-flex rounded-xl bg-slate-100 p-0.5 border border-slate-200/70">
              <button
                type="button"
                onClick={() => setChartMetric("messages")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  chartMetric === "messages"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                )}
              >
                Mensagens
              </button>
              <button
                type="button"
                onClick={() => setChartMetric("revenue")}
                className={cn(
                  "px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  chartMetric === "revenue"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-500 hover:text-slate-800"
                )}
              >
                Receita
              </button>
            </div>
          </div>
          <WeeklyActivityChart
            data={chartMetric === "messages" ? weeklyActivity : weeklyRevenue}
            metricLabel={chartMetric === "messages" ? "Mensagens" : "Receita"}
          />
        </section>

        <section className="lg:col-span-5 xl:col-span-4 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)] flex flex-col">
          <div className="mb-3">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              Requer Atenção
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {attentionTotal === 0
                ? "Tudo em ordem agora"
                : `${attentionTotal} ${attentionTotal === 1 ? "pendente" : "pendentes"}`}
            </p>
          </div>

          <div className="space-y-2.5 flex-1 flex flex-col justify-center">
            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-amber-50 border border-amber-200/70 text-amber-600 flex items-center justify-center shrink-0">
                  <MessageSquare size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {awaitingReplyCount} {awaitingReplyCount === 1 ? "conversa por responder" : "conversas a aguardar resposta"}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {awaitingReplyCount > 0 ? "Verifica a caixa de entrada" : "Nenhuma mensagem pendente"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate("/messages")}
                className="shrink-0 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Abrir
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-sky-50 border border-sky-200/70 text-sky-600 flex items-center justify-center shrink-0">
                  <Calendar size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {todayAppointments.length} {todayAppointments.length === 1 ? "agendamento hoje" : "agendamentos hoje"}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {todayAppointments[0]?.service_name
                      ? `Próximo: ${todayAppointments[0].service_name}`
                      : "Agenda livre hoje"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate("/appointments")}
                className="shrink-0 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Abrir
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="h-9 w-9 rounded-xl bg-rose-50 border border-rose-200/70 text-rose-600 flex items-center justify-center shrink-0">
                  <Package size={16} />
                </span>
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {lowStockProducts.length} {lowStockProducts.length === 1 ? "produto com stock baixo" : "produtos com stock baixo"}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {lowStockProducts.length > 0
                      ? lowStockProducts.slice(0, 2).map((p) => p.name).join(", ")
                      : "Stock equilibrado"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate("/orders")}
                className="shrink-0 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
              >
                Abrir
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Row 3: Conversas Recentes (7 cols) + Mais Vendidos / Catálogo (5 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        <section className="lg:col-span-7 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              Conversas Recentes
            </h3>
            <button
              type="button"
              onClick={() => navigate("/messages")}
              className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
            >
              Ver todas
            </button>
          </div>

          {recentConvos.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {recentConvos.map((msg) => {
                const rawName = String(msg.contacts?.name || "").trim();
                const display = !rawName || /^\d+$/.test(rawName)
                  ? String(msg.contacts?.phone || "Cliente")
                  : rawName;
                const initials = display
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w.charAt(0).toUpperCase())
                  .join("") || "C";
                const isInbound = String(msg.type || msg.direction || "").toLowerCase() === "inbound" || msg.from_me === false;
                const timeStr = msg.timestamp
                  ? new Intl.DateTimeFormat("pt-MZ", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Maputo" }).format(new Date(msg.timestamp))
                  : "";
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => navigate("/messages")}
                    className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-full bg-slate-100 border border-slate-200/70 text-slate-700 text-xs font-bold flex items-center justify-center shrink-0">
                        {initials}
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">{display}</p>
                        <p className="text-[11px] sm:text-xs text-slate-500 truncate">{msg.content || msg.body || "Mensagem"}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {timeStr && <span className="text-[11px] text-slate-400 tabular-nums hidden sm:inline">{timeStr}</span>}
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[10px] font-semibold border",
                          isInbound
                            ? "bg-amber-50 text-amber-700 border-amber-200/70"
                            : "bg-emerald-50 text-emerald-700 border-emerald-200/70"
                        )}
                      >
                        {isInbound ? "Aguardando" : "Em atendimento"}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          ) : (
            <AxEmptyState
              icon={MessageSquare}
              title="Sem conversas recentes"
              description="Assim que receberes mensagens no WhatsApp, aparecem aqui."
            />
          )}
        </section>

        <section className="lg:col-span-5 rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              {isAppointmentMode ? "Agenda de Hoje" : "Mais Vendidos"}
            </h3>
            {isAppointmentMode ? (
              <button
                type="button"
                onClick={() => navigate("/appointments")}
                className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 cursor-pointer"
              >
                Ver agenda
              </button>
            ) : (
              <select
                aria-label="Ordenar produtos"
                value={productSort}
                onChange={(e) => setProductSort(e.target.value as "stock" | "price")}
                className="h-7 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-600 focus:outline-none cursor-pointer"
              >
                <option value="stock">Por stock</option>
                <option value="price">Por preço</option>
              </select>
            )}
          </div>

          {isAppointmentMode ? (
            todayAppointments.length > 0 ? (
              <div className="divide-y divide-slate-100">
                {todayAppointments.slice(0, 4).map((appt) => (
                  <button
                    key={appt.id}
                    type="button"
                    onClick={() => navigate("/appointments")}
                    className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="h-9 w-9 rounded-xl bg-sky-50 border border-sky-200/70 text-sky-600 flex items-center justify-center shrink-0">
                        <Calendar size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                          {appt.service_name || "Agendamento"}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {appt.appointment_date
                            ? new Intl.DateTimeFormat("pt-MZ", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Maputo" }).format(new Date(appt.appointment_date))
                            : "Hoje"}
                        </p>
                      </div>
                    </div>
                    <span className="rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/70 px-2.5 py-0.5 text-[10px] font-semibold shrink-0">
                      Confirmado
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <AxEmptyState
                icon={Calendar}
                title="Sem agendamentos hoje"
                description="Quando marcares consultas ou serviços para hoje, aparecem aqui."
                action={
                  <Button size="sm" onClick={() => navigate("/appointments")} className="bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs">
                    Abrir Agenda
                  </Button>
                }
              />
            )
          ) : sortedProducts.length > 0 ? (
            <div className="divide-y divide-slate-100">
              {sortedProducts.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => navigate("/orders")}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50/80 rounded-xl px-2 -mx-2 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="h-9 w-9 rounded-xl bg-slate-100 border border-slate-200/70 text-slate-500 flex items-center justify-center shrink-0">
                      <Package size={16} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs sm:text-sm font-semibold text-slate-900 truncate">{product.name}</p>
                      <p className="text-[11px] text-slate-500">{product.stock} un em stock</p>
                    </div>
                  </div>
                  <span className="text-xs sm:text-sm font-bold text-slate-900 tabular-nums shrink-0">
                    {formatMT(product.price, product.currency || "MT")}
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <AxEmptyState
              icon={ShoppingCart}
              title="Sem produtos no catálogo"
              description="Adiciona produtos para acompanhar stock e preços aqui."
              action={
                <Button size="sm" onClick={() => navigate("/orders")} className="bg-emerald-500 hover:bg-emerald-600 text-white rounded-xl text-xs">
                  Ir ao Catálogo
                </Button>
              }
            />
          )}
        </section>
      </div>

      {/* Onboarding card only shows while setup is incomplete */}
      <QuickStartBanner
        whatsappConnected={status === "connected"}
        hasProductsOrModels={topProducts.length > 0 || stats.actions > 0}
        hasMessages={stats.messages > 0}
      />

      {/* Collapsible Advanced Section: WhatsApp QR, Workflows, Analytics & Logs */}
      <details
        open={hash === "#ligar-whatsapp" || status === "qr" || status === "pairing_code"}
        className="group rounded-2xl border border-slate-200 bg-white overflow-hidden"
      >
        <summary className="cursor-pointer list-none px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50/80 transition-colors select-none">
          <div>
            <p className="text-sm font-bold text-slate-900">Mais ferramentas &amp; ligação WhatsApp</p>
            <p className="text-xs text-slate-500">QR Code, código de ligação, atalhos do modo, estado operacional e métricas por nicho</p>
          </div>
          <span className="text-xs font-semibold text-emerald-600 group-open:hidden">Mostrar</span>
          <span className="text-xs font-semibold text-slate-500 hidden group-open:inline">Ocultar</span>
        </summary>
        <div className="p-4 sm:p-5 space-y-5 border-t border-slate-100 bg-slate-50/40">
          <Workflows accountId={userId} niche={niche} whatsappStatus={status} free={isFree} />
          {userId && <OperationsStatus key={userId} accountId={userId} />}
          <DashboardStatusWidgets whatsappConnected={status === "connected"} />
          <NicheAnalyticsPanel niche={niche} />
          <RadarLeadsCard niche={niche} />
          <div className="max-w-xl">
            <div className="space-y-6">
              {/* Enriched WhatsApp Connection Status Card */}
              <Card id="ligar-whatsapp" className="scroll-mt-4 border-slate-100 shadow-xs overflow-hidden bg-white">
                <CardHeader className="p-5 border-b border-slate-50">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base font-bold text-slate-900">Conexão WhatsApp</CardTitle>
                <Badge variant={status === "connected" ? "success" : "warning"} className="text-[10px] font-bold whitespace-nowrap shrink-0">
                  {status === "connected" ? "Instância Ativa" : "Desconectado"}
                </Badge>
              </div>
              <CardDescription className="text-xs">
                {status === "connected" ? "WhatsApp ligado" : "Liga a tua conta do WhatsApp"}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 flex flex-col items-center justify-center text-center">
              <AnimatePresence mode="wait">
                {status === "connected" ? (
                  <motion.div 
                    key="connected"
                    initial={{ opacity: 0, scale: 0.95 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className="w-full space-y-4"
                  >
                    {/* Active instance display */}
                    <div className="p-4 bg-emerald-50/70 rounded-2xl border border-emerald-100 text-left space-y-3">
                      <div className="flex items-center gap-3">
                        <div className="relative">
                          <div className="h-12 w-12 rounded-2xl bg-emerald-500 text-white flex items-center justify-center shadow-md shadow-emerald-500/20">
                            <Phone size={22} />
                          </div>
                          <span className="absolute -top-1 -right-1 flex h-3.5 w-3.5">
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                            <span className="relative inline-flex rounded-full h-3.5 w-3.5 bg-emerald-600 border-2 border-white"></span>
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-widest text-emerald-800">Número do Aparelho</p>
                          <p className="text-base font-bold text-slate-900 truncate">
                            {me?.id ? `+${me.id.split(':')[0]}` : "WhatsApp Operacional"}
                          </p>
                          <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                            <Users size={12} className="text-emerald-600" />
                            <span>{stats.contacts} contactos na base</span>
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-100/60">
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-100/60">
                          <p className="text-[9px] font-bold text-slate-400 uppercase">Status do Bot</p>
                          <p className="text-xs font-extrabold text-emerald-700">{agent?.is_active ? "Ativo 24/7" : "Pausado"}</p>
                        </div>
                        <div className="bg-white/80 p-2 rounded-xl border border-emerald-100/60">
                          <p className="text-[9px] font-bold text-slate-400 uppercase">Mensagens (total)</p>
                          <p className="text-xs font-extrabold text-slate-800">{stats.messages}</p>
                        </div>
                      </div>
                    </div>

                    {/* Quick Instance Actions */}
                    <div className="grid grid-cols-2 gap-2">
                      <Button 
                        variant="outline" 
                        size="sm"
                        className="rounded-xl border-slate-200 text-slate-700 hover:bg-slate-100 font-bold text-xs h-10 gap-1.5" 
                        onClick={pauseSession}
                      >
                        <Pause size={14} />
                        Desligar WhatsApp
                      </Button>
                      <Button 
                        variant="outline" 
                        size="sm"
                        className="rounded-xl border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-xs h-10 gap-1.5" 
                        onClick={() => void resetSession()}
                      >
                        <Trash2 size={14} />
                        Sair
                      </Button>
                    </div>

                    <Button 
                      onClick={() => navigate("/schedule")}
                      className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all"
                    >
                      <Send size={14} /> Disparar Mensagens
                    </Button>
                  </motion.div>
                ) : (
                  <motion.div 
                    key="disconnected"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="w-full space-y-4"
                  >
                    {/* Method Selector Tabs */}
                    <div className="flex items-center justify-center p-1 bg-slate-100 rounded-xl w-full">
                      <button
                        type="button"
                        onClick={() => { setConnectionMethod("qr"); }}
                        className={cn(
                          "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5",
                          connectionMethod === "qr" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500 hover:text-slate-800"
                        )}
                      >
                        <QrCode size={14} />
                        QR Code
                      </button>
                      <button
                        type="button"
                        onClick={() => { setConnectionMethod("code"); }}
                        className={cn(
                          "flex-1 py-1.5 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5",
                          connectionMethod === "code" ? "bg-white text-emerald-700 shadow-xs" : "text-slate-500 hover:text-slate-800"
                        )}
                      >
                        <Smartphone size={14} />
                        Código por número
                      </button>
                    </div>

                    {/* Content Area */}
                    <div className="relative min-h-[220px] flex flex-col items-center justify-center w-full">
                      {connectionMethod === "code" ? (
                        pairingCode ? (
                          <div className="space-y-4 w-full">
                            <div className="p-4 bg-emerald-50/80 rounded-2xl border border-emerald-200 text-center space-y-3">
                              <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">Código de Conexão WhatsApp</p>
                              <div className="flex items-center justify-center gap-2">
                                <span className="font-mono text-2xl font-black tracking-widest text-slate-900 bg-white px-4 py-2 rounded-xl border border-emerald-300 shadow-xs select-all">
                                  {pairingCode}
                                </span>
                              </div>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={copyPairingCode}
                                className="w-full rounded-xl font-bold text-xs gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-100"
                              >
                                {copiedCode ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                                {copiedCode ? "Código copiado!" : "Copiar código"}
                              </Button>
                            </div>

                            {/* Step by step instructions */}
                            <div className="bg-slate-50 p-3 rounded-2xl border border-slate-200 text-left space-y-1.5">
                              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                                <KeyRound size={14} className="text-emerald-600" /> No WhatsApp do telemóvel:
                              </p>
                              <ol className="text-[11px] text-slate-600 space-y-1 list-decimal list-inside font-medium leading-relaxed">
                                <li>Abre o WhatsApp no telemóvel.</li>
                                <li>Vai a <span className="font-semibold text-slate-800">Dispositivos ligados</span> → <span className="font-semibold text-slate-800">Ligar um dispositivo</span>.</li>
                                <li>Toca em <span className="font-semibold text-emerald-700">"Ligar com número de telefone"</span> e escreve este código.</li>
                              </ol>
                            </div>

                            <div className="flex gap-2">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => { setPairingCode(null); }}
                                className="flex-1 text-xs font-bold text-slate-500 hover:text-slate-700"
                              >
                                Gerar outro
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => void resetSession()}
                                className="text-xs font-bold text-red-500 hover:text-red-700"
                              >
                                Cancelar
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <form onSubmit={handleRequestPairingCode} className="space-y-4 w-full">
                            <div className="h-14 w-14 bg-emerald-50 rounded-2xl flex items-center justify-center text-emerald-600 mx-auto border border-emerald-100">
                              <Smartphone size={28} />
                            </div>
                            <div className="text-center space-y-1">
                              <p className="text-sm font-bold text-slate-900">Conectar por Código Oficial</p>
                              <p className="text-xs text-slate-500">
                                Digite o número que tem WhatsApp para receber o código.
                              </p>
                            </div>

                            <div className="space-y-1.5 text-left">
                              <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                                Número do WhatsApp
                              </label>
                              <div className="flex gap-2">
                                <div className="w-20 shrink-0">
                                  <div className="relative">
                                    <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">+</span>
                                    <input
                                      type="text"
                                      value={pairingCountryCode}
                                      onChange={(e) => setPairingCountryCode(e.target.value.replace(/\D/g, ''))}
                                      placeholder="258"
                                      className="w-full pl-5 pr-1 h-10 text-xs font-bold rounded-xl border border-slate-200 bg-white text-slate-800 text-center"
                                      maxLength={4}
                                      title="Código do País"
                                    />
                                  </div>
                                </div>
                                <input
                                  type="tel"
                                  value={pairingPhone}
                                  onChange={(e) => setPairingPhone(e.target.value)}
                                  placeholder="84 123 4567"
                                  className="flex-1 px-3 h-10 text-sm font-medium rounded-xl border border-slate-200 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                                />
                              </div>
                              <p className="text-[10px] text-slate-400 font-medium">Ex: Moçambique (+258), Angola (+244), Brasil (+55)</p>
                            </div>

                            <Button
                              type="submit"
                              disabled={generatingCode || !pairingPhone.trim()}
                              className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-emerald-600/20 transition-all"
                            >
                              {generatingCode ? (
                                <span className="flex items-center gap-2">
                                  <RefreshCw size={14} className="animate-spin" /> A gerar código...
                                </span>
                              ) : (
                                "GERAR CÓDIGO"
                              )}
                            </Button>
                          </form>
                        )
                      ) : (
                        /* QR Code flow */
                        loading || status === "connecting" ? (
                          <div className="flex flex-col items-center gap-4 py-8 px-2 w-full">
                            {/* Animated Pulse Waves around WhatsApp Icon */}
                            <div className="relative flex items-center justify-center my-2">
                              <div className="absolute w-20 h-20 rounded-full bg-emerald-500/15 animate-ping" />
                              <div className="absolute w-16 h-16 rounded-full bg-emerald-500/25 animate-pulse" />
                              <div className="relative w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-emerald-400 text-white flex items-center justify-center shadow-lg shadow-emerald-600/30">
                                <MessageCircle size={28} className="animate-bounce" />
                              </div>
                            </div>

                            <div className="text-center space-y-1 max-w-xs">
                              <p className="text-xs font-black uppercase tracking-widest text-emerald-700 flex items-center justify-center gap-1.5">
                                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                                Conectando ao WhatsApp...
                              </p>
                              <p className="text-[11px] text-slate-500 leading-relaxed">
                                Estabelecendo canal seguro com criptografia de ponta a ponta.
                              </p>
                            </div>

                            {/* Shimmering Progress Bar */}
                            <div className="w-48 h-1.5 bg-slate-100 rounded-full overflow-hidden relative mt-1">
                              <div className="absolute inset-y-0 left-0 w-full bg-gradient-to-r from-emerald-400 via-teal-400 to-emerald-600 rounded-full animate-pulse" />
                            </div>

                            <Button
                                variant="ghost" 
                                size="sm" 
                                className="text-[10px] text-red-500 hover:text-red-600 font-bold uppercase tracking-widest mt-2 hover:bg-red-50 rounded-xl"
                                onClick={pauseSession}
                              >
                                Cancelar ligação
                              </Button>
                          </div>
                        ) : qr ? (
                          <motion.div 
                            initial={{ opacity: 0, scale: 0.9 }}
                            animate={{ opacity: 1, scale: 1 }}
                            className="space-y-3"
                          >
                            <div className="p-3 bg-white rounded-2xl border border-slate-100 shadow-xl mx-auto w-fit">
                              <QRCodeSVG value={qr} size={170} level="M" includeMargin={false} />
                            </div>
                            <div className="space-y-0.5">
                              <p className="text-xs font-bold text-slate-900">Escaneie o QR Code</p>
                              <p className="text-[10px] text-slate-400 font-medium">WhatsApp {">"} Aparelhos Conectados</p>
                            </div>
                            <Button 
                              variant="ghost" 
                              size="sm" 
                              className="text-[10px] font-bold text-emerald-600 hover:text-emerald-700 uppercase tracking-widest"
                              onClick={() => void connect(true)}
                            >
                              Atualizar QR Code
                            </Button>
                          </motion.div>
                        ) : (
                          <div className="flex flex-col items-center gap-4 py-4 w-full">
                            <div className="h-20 w-20 bg-slate-50 rounded-2xl border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-300 relative">
                              <QrCode size={36} className="opacity-30" />
                              <div className="absolute -bottom-1 -right-1 bg-white p-1 rounded-full shadow-xs border border-slate-100">
                                <Zap size={13} className="text-emerald-500" />
                              </div>
                            </div>
                            <div className="space-y-3 w-full">
                              <div className="space-y-0.5 text-center">
                                <p className="text-sm font-bold text-slate-900">Pronto para ligar?</p>
                                <p className="text-xs text-slate-400">Gera um QR Code para leres com o teu telemóvel.</p>
                              </div>
                              <Button 
                                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-emerald-500/20 transition-all"
                                onClick={() => void connect()}
                                disabled={loading}
                              >
                                {loading ? <RefreshCw className="animate-spin" /> : "GERAR QR CODE"}
                              </Button>
                            </div>
                          </div>
                        )
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </CardContent>
          </Card>

          {/* Smart Bot Card */}
          {!isFree && (
            <Card className="border-slate-100 shadow-xs overflow-hidden bg-white">
              <div className={cn(
                "p-5 flex flex-col items-center text-center space-y-3.5 transition-all",
                agent?.is_active ? "bg-emerald-50/40" : "bg-slate-50/50"
              )}>
                <div className="flex items-center justify-between w-full">
                  <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Atendente IA</span>
                  <span className={cn(
                    "text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full",
                    agent?.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                  )}>
                    {agent?.is_active ? "Ativo" : "Pausado"}
                  </span>
                </div>

                <div className={cn(
                  "h-14 w-14 rounded-2xl flex items-center justify-center shadow-md transition-transform hover:scale-105",
                  agent?.is_active ? "bg-emerald-500 text-white shadow-emerald-500/20" : "bg-slate-200 text-slate-400"
                )}>
                  <Bot size={28} />
                </div>

                <div className="space-y-0.5">
                  <h4 className="font-bold text-slate-900 text-sm">Smart Bot com IA</h4>
                  <p className="text-xs text-slate-500 leading-relaxed max-w-xs">
                    {agent?.is_active 
                      ? "Atendendo pacientes e clientes, respondendo dúvidas e capturando contatos 24/7." 
                      : "O assistente está pausado. As mensagens recebidas não terão resposta automática."}
                  </p>
                </div>

                <Button 
                  onClick={toggleAgent}
                  className={cn(
                    "w-full h-10 rounded-xl font-bold text-xs uppercase tracking-wider transition-all",
                    agent?.is_active 
                      ? "bg-white text-emerald-700 border-2 border-emerald-300 hover:bg-emerald-50 shadow-xs" 
                      : "bg-emerald-600 text-white hover:bg-emerald-500 shadow-md shadow-emerald-600/20"
                  )}
                >
                  {agent?.is_active ? "Pausar Atendente IA" : "Ativar Atendente IA"}
                </Button>

                <div className="w-full pt-2 border-t border-slate-100 flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">Personalizar Respostas</span>
                  <Button variant="ghost" size="sm" onClick={() => navigate("/agent")} className="text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 font-bold text-xs gap-1 h-8">
                    Treinar IA <ChevronRight size={13} />
                  </Button>
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Real-time Monitor (Full 12 Columns across the bottom) */}
        <div className="lg:col-span-12">
          <Card className="border-slate-100 shadow-sm overflow-hidden flex flex-col">
            <div className="p-3.5 sm:p-5 border-b border-slate-100 bg-white flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 sm:gap-4">
              <div className="flex items-center gap-2.5 sm:gap-3">
                <div className="h-9 w-9 sm:h-10 sm:w-10 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600 shrink-0">
                  <Activity size={18} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 text-sm sm:text-base">Monitor em Tempo Real</h3>
                  <p className="text-[11px] sm:text-xs text-slate-500">Acompanha as atividades do teu bot</p>
                </div>
              </div>
              <div className="flex bg-slate-100 p-1 rounded-xl w-full sm:w-auto">
                <button 
                  onClick={() => setActiveTab("messages")}
                  className={cn(
                    "flex-1 sm:flex-none px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all",
                    activeTab === "messages" ? "bg-white text-emerald-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Mensagens
                </button>
                <button 
                  onClick={() => setActiveTab("logs")}
                  className={cn(
                    "flex-1 sm:flex-none px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all",
                    activeTab === "logs" ? "bg-white text-emerald-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                  )}
                >
                  Logs
                </button>
                {!isFree && (
                  <button 
                    onClick={() => setActiveTab("leads")}
                    className={cn(
                      "flex-1 sm:flex-none px-3.5 py-1.5 text-xs font-bold rounded-lg transition-all",
                      activeTab === "leads" ? "bg-white text-emerald-600 shadow-sm" : "text-slate-500 hover:text-slate-700"
                    )}
                  >
                    Leads
                  </button>
                )}
              </div>
            </div>
            <CardContent className="p-0 flex-1">
              <div className="h-[320px] sm:h-[400px] overflow-y-auto custom-scrollbar">
                {activeTab === "messages" ? (
                  <div className="divide-y divide-slate-50">
                    {recentMessages.length > 0 ? (
                      recentMessages.map((msg, i) => (
                        <div key={i} className="p-3 sm:p-4 hover:bg-slate-50/50 transition-colors flex items-start gap-2.5 sm:gap-4">
                          <div className={cn(
                            "h-8 w-8 sm:h-10 sm:w-10 rounded-full flex items-center justify-center shrink-0 shadow-sm font-bold text-xs",
                            msg.type === "inbound" ? "bg-blue-50 text-blue-600" : "bg-emerald-50 text-emerald-600"
                          )}>
                            {(msg.contacts?.name || msg.contacts?.phone || "D").charAt(0).toUpperCase()}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start mb-1">
                              <p className="font-bold text-sm text-slate-900 truncate">
                                {msg.contacts?.name || msg.contacts?.phone || "Desconhecido"}
                              </p>
                              <span className="text-[10px] font-medium text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                                {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-sm text-slate-600 line-clamp-2 leading-relaxed">
                              {msg.text}
                            </p>
                            <div className="flex items-center gap-3 mt-2">
                              <span className={cn(
                                "text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded",
                                msg.type === "inbound" ? "bg-blue-100 text-blue-700" : "bg-emerald-100 text-emerald-700"
                              )}>
                                {msg.type === "inbound" ? "Recebida" : "Enviada"}
                              </span>
                              {msg.is_automated && (
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-amber-100 text-amber-700 flex items-center gap-1">
                                  <Zap size={10} />
                                  Automática
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                        <MessageSquare size={32} className="text-slate-200 mb-3" />
                        <p className="text-sm font-bold text-slate-400">Aguardando mensagens...</p>
                      </div>
                    )}
                  </div>
                ) : activeTab === "logs" ? (
                  <div className="divide-y divide-slate-50 font-mono">
                    {systemLogs.length > 0 ? (
                      systemLogs.map((log) => (
                        <div key={log.id} className="p-4 hover:bg-slate-50/50 transition-colors flex items-start gap-4">
                          <div className={cn(
                            "h-2 w-2 rounded-full mt-2 shrink-0",
                            log.level === "error" ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]" :
                            log.level === "warn" ? "bg-amber-500 shadow-[0_0_8px_rgba(245,158,11,0.5)]" :
                            log.level === "success" ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.5)]" :
                            "bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.5)]"
                          )} />
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start mb-1">
                              <span className={cn(
                                "text-[10px] font-bold uppercase tracking-widest",
                                log.level === "error" ? "text-red-600" :
                                log.level === "warn" ? "text-amber-600" :
                                log.level === "success" ? "text-emerald-600" :
                                "text-blue-600"
                              )}>
                                {log.level}
                              </span>
                              <span className="text-[10px] text-slate-400">
                                {new Date(log.created_at).toLocaleTimeString()}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700 leading-relaxed">
                              {log.message}
                            </p>
                            {log.details && Object.keys(log.details).length > 0 && (
                              <pre className="mt-2 text-[10px] bg-slate-900 text-slate-300 p-2 rounded-lg overflow-x-auto max-h-32">
                                {JSON.stringify(log.details, null, 2)}
                              </pre>
                            )}
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                        <Terminal size={32} className="text-slate-200 mb-3" />
                        <p className="text-sm font-bold text-slate-400">Nenhum log disponível...</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-slate-50">
                    {leads.length > 0 ? (
                      leads.map((lead) => (
                        <div key={lead.id} className="p-4 hover:bg-slate-50/50 transition-colors flex items-start gap-4">
                          <div className="h-10 w-10 bg-blue-50 text-blue-600 rounded-full flex items-center justify-center shrink-0 shadow-sm">
                            <UserPlus size={18} />
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex justify-between items-start mb-1">
                              <p className="font-bold text-sm text-slate-900 truncate">
                                {lead.name || lead.phone}
                              </p>
                              <span className="text-[10px] font-medium text-slate-400 bg-slate-100 px-2 py-0.5 rounded-full">
                                {new Date(lead.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mb-2">
                              {lead.intent ? `Intenção: ${lead.intent}` : "Interação inicial"}
                            </p>
                            <p className="text-sm text-slate-600 line-clamp-1 italic">
                              "{lead.last_message}"
                            </p>
                          </div>
                        </div>
                      ))
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center p-8 text-center">
                        <UserPlus size={32} className="text-slate-200 mb-3" />
                        <p className="text-sm font-bold text-slate-400">Nenhum lead capturado ainda.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
            <div className="p-4 bg-slate-50/50 border-t border-slate-50">
              <Button 
                variant="ghost" 
                className="w-full h-9 rounded-lg text-xs font-bold text-slate-500 hover:text-slate-900"
                onClick={() => navigate(activeTab === "messages" ? "/messages" : activeTab === "logs" ? "/activity" : "/leads")}
              >
                {activeTab === "messages" ? "Ver Histórico Completo" : activeTab === "logs" ? "Ver Todos os Logs" : "Ver Todos os Leads"}
                <ChevronRight size={14} className="ml-1" />
              </Button>
            </div>
          </Card>
            </div>
          </div>
        </div>
      </details>

      <TemplateModal 
        isOpen={showTemplateModal} 
        onClose={() => setShowTemplateModal(false)} 
      />
    </div>
  );
}
