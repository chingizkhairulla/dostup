import ModeratorReportsPanel from "@/components/moderator/ModeratorReportsPanel";
import { useLanguage } from "@/contexts/LanguageContext";
import MessengerLayout from "@/components/messages/MessengerLayout";
import type { ProductReport } from "@/lib/moderationTypes";
import { FUNCTIONS_URL } from "@/lib/functionsApi";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import {
  Loader2,
  LogOut,
  Lock,
  Unlock,
  Trash2,
  Users,
  School,
  GraduationCap,
  Search,
  BookOpen,
  Lightbulb,
  AlertTriangle,
  MessageCircle,
  MessageSquarePlus,
  Check,
  X,
  Edit,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import SupportChat from "@/components/SupportChat";
import { AppLogoLink } from "@/components/auth/AuthMark";
import { clearAppSession, endModeratorSession, exchangeCreatorSession } from "@/lib/creatorAuth";
import { useFCMRegistration } from "@/hooks/useFCMRegistration";
import { cn } from "@/lib/utils";

interface CreatorRow {
  id: string;
  login: string;
  display_name: string;
  account_type: string;
  is_blocked: boolean;
  created_at: string;
  students_count: number;
  revenue: number;
  products_count: number;
}

interface Totals {
  students: number;
  pending_topics?: number;
  course_creators?: { students: number };
}

interface TopicSuggestion {
  id: string;
  name: string;
  normalized_name: string;
  category_id: string;
  subcategory_id?: string;
  category_name: string;
  subcategory_name?: string;
  status: "pending" | "approved" | "rejected";
  created_at: string;
  created_by?: string;
}

interface Thread {
  id: string;
  user_type: string;
  user_ref: string;
  display_name: string;
  last_message_at: string;
  last_message_preview: string | null;
  unread_for_moderator: number;
}

type SellerMode = "all" | "course_creator";

type ModeratorSection = "sellers" | "topic_suggestions" | "reports" | "improvements" | "support";

interface ModeratorNavItem {
  key: ModeratorSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ModeratorDashboard = () => {
  const { language, t } = useLanguage();
  const tr = useCallback((ru: string, en: string, kk: string) =>
    language === "ru" ? ru : language === "kk" ? kk : en, [language]);
  const sellerTitle = tr("Продавцы", "Sellers", "Сатушылар");
  const coursesTitle = tr("Курсы и коучинг", "Courses and coaching", "Курстар мен коучинг");
  const buyerTitle = tr("Покупатели", "Buyers", "Сатып алушылар");
  const productTitle = tr("Продукты", "Products", "Өнімдер");
  const incomeTitle = tr("Доход", "Revenue", "Табыс");
  const commissionTitle = tr("Комиссия 3 %", "3% commission", "3% комиссия");
  const money = (amount: number) => amount.toLocaleString(language, { maximumFractionDigits: 2 }) + " ₸";
  const navItems: ModeratorNavItem[] = [
    { key: "sellers", label: sellerTitle, icon: Users },
    { key: "topic_suggestions", label: tr("Новые темы", "New topics", "Жаңа тақырыптар"), icon: Lightbulb },
    { key: "reports", label: tr("Жалобы", "Reports", "Шағымдар"), icon: AlertTriangle },
    { key: "support", label: t("messages"), icon: MessageCircle },
  ];
  const navigate = useNavigate();
  const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
  const [token, setToken] = useState<string>(() =>
    typeof window !== "undefined" ? localStorage.getItem("moderator_token") || "" : ""
  );

  const [activeSection, setActiveSection] = useState<ModeratorSection>("sellers");
  const [sellerMode, setSellerMode] = useState<SellerMode>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [loading, setLoading] = useState(true);
  const [creators, setCreators] = useState<CreatorRow[]>([]);
  const [totals, setTotals] = useState<Totals>({ students: 0 });
  const [loadedThreads, setThreads] = useState<Thread[]>([]);
  const [selectedThread, setSelectedThread] = useState<Thread | null>(null);
  // The chat on the screen is being read, whatever the last loaded list says.
  const readingId = activeSection === "support" ? selectedThread?.id : undefined;
  const threads = useMemo(
    () => loadedThreads.map((thread) => (thread.id === readingId ? { ...thread, unread_for_moderator: 0 } : thread)),
    [loadedThreads, readingId],
  );

  const [topicSuggestions, setTopicSuggestions] = useState<TopicSuggestion[]>([]);
  const [loadingTopics, setLoadingTopics] = useState(false);
  const [actionBusyTopicId, setActionBusyTopicId] = useState<string | null>(null);
  const [editingTopicId, setEditingTopicId] = useState<string | null>(null);
  const [editingTopicName, setEditingTopicName] = useState("");

  const [reports, setReports] = useState<ProductReport[]>([]);
  const [loadingReports, setLoadingReports] = useState(false);
  const [reportsFailed, setReportsFailed] = useState(false);

  useEffect(() => {
    if (token && "Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission().catch(console.error);
    }
  }, [token]);

  useFCMRegistration({
    userId: token,
    userRole: "moderator",
    enabled: !!token,
  });

  const pendingTopicsCount = useMemo(() => {
    return topicSuggestions.filter((t) => t.status === "pending").length || totals.pending_topics || 0;
  }, [topicSuggestions, totals.pending_topics]);

  // Число чатов, в которых есть непрочитанные сообщения (если несколько сообщений в 1 чате, счетчик равен 1)
  const unreadChatsCount = useMemo(() => {
    return threads.filter((t) => (t.unread_for_moderator || 0) > 0).length;
  }, [threads]);

  const [selectedCreator, setSelectedCreator] = useState<CreatorRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CreatorRow | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const call = useCallback(
    async (body: Record<string, unknown>, overrideToken?: string) => {
      const activeToken =
        overrideToken ??
        token ??
        (typeof window !== "undefined" ? localStorage.getItem("moderator_token") || "" : "");
      const resp = await fetch(`${FUNCTIONS_URL}/moderator-api`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
        },
        body: JSON.stringify({ ...body, token: activeToken }),
      });
      return resp.json();
    },
    [anonKey, token]
  );

  const loadStats = useCallback(
    async (overrideToken?: string) => {
      const data = await call({ action: "stats" }, overrideToken);
      if (data?.success) {
        setCreators(data.creators);
        setTotals(data.totals);
      }
    },
    [call]
  );

  // Opening a chat reads it: its counter goes away at once and does not come back on leaving.
  const openThread = useCallback((thread: Thread | null) => {
    setSelectedThread(thread);
    setThreads((prev) => prev.map((item) =>
      item.id === thread?.id || item.id === readingId ? { ...item, unread_for_moderator: 0 } : item));
  }, [readingId]);

  const linkedThreadId = useRef(new URLSearchParams(window.location.search).get("thread"));
  const loadThreads = useCallback(
    async (overrideToken?: string) => {
      const data = await call({ action: "support_list_threads" }, overrideToken);
      if (data?.success) {
        setThreads(data.threads);
        // A notification link opens its chat once; the list reloads every few seconds.
        const linked = data.threads.find((t: Thread) => t.id === linkedThreadId.current);
        if (linked) {
          linkedThreadId.current = null;
          setSelectedThread(linked);
          setActiveSection("support");
        }
      }
    },
    [call]
  );

  const loadTopicSuggestions = useCallback(
    async (overrideToken?: string) => {
      try {
        setLoadingTopics(true);
        const data = await call({ action: "list_topic_suggestions", status: "pending" }, overrideToken);
        if (data?.success) {
          setTopicSuggestions(data.topics || []);
        }
      } catch (err) {
        console.error("Failed to load topic suggestions:", err);
      } finally {
        setLoadingTopics(false);
      }
    },
    [call]
  );

  const loadReports = useCallback(
    async (overrideToken?: string) => {
      try {
        setLoadingReports(true);
        const data = await call({ action: "list_reports" }, overrideToken);
        if (!data?.success) throw new Error(data?.error);
        setReports(data.reports || []);
        // Просроченные запросы остаются доступными после удаления колокольчика.
        for (const report of (data.reports || []) as ProductReport[]) {
          if (report.status !== "correction_requested" || !report.correction_deadline ||
              Date.parse(report.correction_deadline) > Date.now()) continue;
          const key = `moderator-overdue:${report.id}:${report.correction_deadline}`;
          if (sessionStorage.getItem(key)) continue;
          sessionStorage.setItem(key, "1");
          toast.info(`${report.seller_name} · ${tr("Истекли 72 часа на исправление", "The 72-hour correction period has ended", "Түзетуге берілген 72 сағат аяқталды")}`, {
            action: { label: tr("Жалобы", "Reports", "Шағымдар"), onClick: () => setActiveSection("reports") },
          });
        }
        setReportsFailed(false);
      } catch (err) {
        setReportsFailed(true);
        console.error("Failed to load reports:", err);
      } finally {
        setLoadingReports(false);
      }
    },
    [call, tr]
  );

  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadReports();
    }, 15000);
    return () => window.clearInterval(timer);
  }, [token, loadReports]);

  const handleSaveEditedTopic = async (topicId: string) => {
    if (!editingTopicName.trim()) {
      toast.error("Название темы не может быть пустым");
      return;
    }
    setActionBusyTopicId(topicId);
    try {
      const res = await call({
        action: "update_topic_suggestion",
        topic_id: topicId,
        name: editingTopicName.trim(),
      });
      if (res?.success) {
        toast.success("Тема успешно изменена");
        setTopicSuggestions((prev) =>
          prev.map((t) =>
            t.id === topicId ? { ...t, name: editingTopicName.trim() } : t
          )
        );
        setEditingTopicId(null);
      } else {
        toast.error(res?.error || "Не удалось изменить тему");
      }
    } catch (e) {
      console.error(e);
      toast.error("Ошибка при изменении темы");
    } finally {
      setActionBusyTopicId(null);
    }
  };

  const handleApproveTopic = async (topicId: string, customName?: string) => {
    setActionBusyTopicId(topicId);
    try {
      const nameToSend = customName || (editingTopicId === topicId ? editingTopicName.trim() : undefined);
      const res = await call({
        action: "approve_topic_suggestion",
        topic_id: topicId,
        name: nameToSend,
      });
      if (res?.success) {
        toast.success("Тема одобрена и доступна всем пользователям");
        setTopicSuggestions((prev) => prev.filter((t) => t.id !== topicId));
        setEditingTopicId(null);
        void loadStats();
      } else {
        toast.error(res?.error || "Не удалось одобрить тему");
      }
    } catch (e) {
      console.error(e);
      toast.error("Ошибка при одобрении темы");
    } finally {
      setActionBusyTopicId(null);
    }
  };

  const handleRejectTopic = async (topicId: string) => {
    setActionBusyTopicId(topicId);
    try {
      const res = await call({ action: "reject_topic_suggestion", topic_id: topicId });
      if (res?.success) {
        toast.info("Тема отклонена");
        setTopicSuggestions((prev) => prev.filter((t) => t.id !== topicId));
        void loadStats();
      } else {
        toast.error(res?.error || "Не удалось отклонить тему");
      }
    } catch (e) {
      console.error(e);
      toast.error("Ошибка при отклонении темы");
    } finally {
      setActionBusyTopicId(null);
    }
  };

  useEffect(() => {
    let active = true;

    const init = async () => {
      const currentToken =
        typeof window !== "undefined" ? localStorage.getItem("moderator_token") || "" : "";

      if (currentToken) {
        const v = await call({ action: "validate" }, currentToken);
        if (v?.success) {
          if (!active) return;
          setToken(currentToken);
          await Promise.all([
            loadStats(currentToken),
            loadThreads(currentToken),
            loadTopicSuggestions(currentToken),
            loadReports(currentToken),
          ]);
          setLoading(false);
          return;
        }
        localStorage.removeItem("moderator_token");
      }

      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (session?.user.email?.trim().toLowerCase() === "dostup.support@gmail.com") {
          await exchangeCreatorSession(session);
          const claimedToken = localStorage.getItem("moderator_token");
          if (claimedToken) {
            if (!active) return;
            setToken(claimedToken);
            await Promise.all([
              loadStats(claimedToken),
              loadThreads(claimedToken),
              loadTopicSuggestions(claimedToken),
              loadReports(claimedToken),
            ]);
            setLoading(false);
            return;
          }
        }
      } catch (err) {
        console.error("Moderator auth check failed:", err);
      }

      if (active) {
        navigate("/");
      }
    };

    init();

    return () => {
      active = false;
    };
  }, [navigate, call, loadStats, loadThreads, loadTopicSuggestions, loadReports]);

  // Таблицы поддержки закрыты для браузера. Обновляем список через API.
  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadThreads().catch(console.error);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [loadThreads, token]);

  // Realtime topics
  useEffect(() => {
    if (!token) return;
    const ch = supabase
      .channel("mod-topics")
      .on("postgres_changes", { event: "*", schema: "public", table: "topics" }, () => {
        void loadTopicSuggestions(token);
        void loadStats(token);
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [loadTopicSuggestions, loadStats, token]);

  const logout = async () => {
    await endModeratorSession();
    localStorage.removeItem("moderator_token");
    setToken("");
    clearAppSession();
    try {
      await supabase.auth.signOut();
    } catch {
      // ignore
    }
    window.location.href = "/";
  };

  const toggleBlock = async (c: CreatorRow) => {
    setBusyId(c.id);
    const data = await call({ action: "block_creator", creator_id: c.id, blocked: !c.is_blocked });
    setBusyId(null);
    if (data?.success) {
      toast.success(c.is_blocked ? "Разблокирован" : "Заблокирован");
      loadStats();
    } else {
      toast.error(data?.error || "Ошибка");
    }
  };

  const doDelete = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    const data = await call({ action: "delete_creator", creator_id: deleteTarget.id });
    setBusyId(null);
    if (data?.success) {
      toast.success("Аккаунт удалён");
      setDeleteTarget(null);
      loadStats();
    } else {
      toast.error(data?.error || "Ошибка");
    }
  };

  // Категоризация продавцов по режимам
  const courseCreators = useMemo(
    () =>
      creators.filter(
        (c) => c.account_type === "course_creator" || c.account_type === "creator"
      ),
    [creators]
  );

  const sellers = sellerMode === "course_creator" ? courseCreators : creators;
  const revenue = sellers.reduce((sum, c) => sum + c.revenue, 0);
  const products = sellers.reduce((sum, c) => sum + c.products_count, 0);
  const buyers = sellerMode === "all" ? totals.students : totals.course_creators?.students;
  const query = searchQuery.toLowerCase().trim();
  const filteredCreators = sellers.filter((c) =>
    !query || c.display_name.toLowerCase().includes(query) || c.login.toLowerCase().includes(query)
  );

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Левая панель на десктопе */}
      <aside className="hidden md:flex fixed inset-y-0 left-0 z-40 w-64 flex-col border-r border-border bg-card/60 backdrop-blur-sm">
        <div className="flex h-16 items-center px-5 border-b border-border/70">
          <AppLogoLink markClassName="h-auto w-24" />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveSection(item.key)}
                className={cn(
                  "w-full relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors text-left",
                  active
                    ? "bg-[#FF6B00]/10 text-[#FF6B00] font-semibold"
                    : "text-muted-foreground hover:bg-muted/60 hover:text-foreground"
                )}
              >
                {active && (
                  <span
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-[#FF6B00]"
                    aria-hidden
                  />
                )}
                <Icon className="h-5 w-5 shrink-0" />
                <span className="truncate">{item.label}</span>
                {item.key === "topic_suggestions" && pendingTopicsCount > 0 && (
                  <span className="ml-auto flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF6B00] text-white text-[11px] font-bold shadow-xs">
                    {pendingTopicsCount}
                  </span>
                )}
                {item.key === "support" && unreadChatsCount > 0 && (
                  <span className="ml-auto flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#FF6B00] text-white text-[11px] font-bold shadow-xs">
                    {unreadChatsCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Нижняя панель на телефоне */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-background/90 backdrop-blur-lg safe-area-inset md:hidden">
        <div className="grid h-16 grid-cols-4">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveSection(item.key)}
                className={cn(
                  "flex flex-col items-center justify-center gap-1 transition-colors",
                  active ? "text-[#FF6B00]" : "text-muted-foreground hover:text-foreground"
                )}
              >
                <div className="relative">
                  <Icon className="h-5 w-5" />
                  {item.key === "topic_suggestions" && pendingTopicsCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF6B00] px-1 text-[10px] font-bold text-white shadow-xs">
                      {pendingTopicsCount}
                    </span>
                  )}
                  {item.key === "support" && unreadChatsCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF6B00] px-1 text-[10px] font-bold text-white shadow-xs">
                      {unreadChatsCount}
                    </span>
                  )}
                </div>
                <span className="text-[10px] leading-tight font-medium truncate max-w-[72px]">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Основная часть контента */}
      <div className="md:pl-64 flex flex-col min-h-screen pb-20 md:pb-8">
        <header className="sticky top-0 z-30 border-b bg-background/80 backdrop-blur-md">
          <div className="px-4 sm:px-6 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="md:hidden">
                <AppLogoLink markClassName="h-auto w-20" />
              </div>
              <h1 className="hidden md:block text-lg font-semibold text-foreground">
                {navItems.find((item) => item.key === activeSection)?.label}
              </h1>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={logout}
                className="flex items-center gap-1.5 text-xs sm:text-sm font-medium text-muted-foreground hover:text-destructive hover:bg-destructive/10 h-9 px-2.5 sm:px-3 rounded-xl transition-colors"
                title="Выйти"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Выйти</span>
              </Button>
            </div>
          </div>
        </header>

        <main className={activeSection === "support" ? "h-[calc(100dvh-9rem)] md:h-[calc(100dvh-6rem)]" : "min-w-0 px-3 py-5 sm:px-6"}>
          {activeSection === "sellers" && (
          <div className="space-y-6">
            {/* Переключатель режимов и поиск */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                {(["all", "course_creator"] as const).map((mode) => (
                  <Button key={mode} variant="toggle" size="sm" aria-pressed={sellerMode === mode}
                    className={sellerMode === mode ? "border-orange-200 bg-orange-50 text-orange-700 hover:bg-orange-100 hover:text-orange-800" : "text-muted-foreground"}
                    onClick={() => setSellerMode(mode)}>
                    {mode === "all" ? tr("Все", "All", "Барлығы") : coursesTitle}
                  </Button>
                ))}
              </div>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Поиск продавца..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 max-lg:[&>*:last-child]:col-span-2 lg:grid-cols-3 xl:grid-cols-5">
              <StatCard label={sellerTitle} value={sellers.length} />
              <StatCard label={buyerTitle} value={buyers ?? 0} />
              <StatCard label={productTitle} value={products} />
              <StatCard label={tr("Общий доход", "Total revenue", "Жалпы табыс")} value={money(revenue)} />
              <StatCard label={commissionTitle} value={money(revenue * 0.03)} />
            </div>

            {/* Таблица продавцов */}
            <Card>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-center text-sm max-lg:block">
                    <thead className="bg-muted/50 max-lg:sr-only">
                      <tr>
                        {[tr("Продавец", "Seller", "Сатушы"), tr("Режим", "Mode", "Режим"), buyerTitle,
                          productTitle, incomeTitle, tr("Статус", "Status", "Мәртебе"),
                          tr("Действия", "Actions", "Әрекеттер")].map((label) => (
                          <th key={label} className="p-3 text-center">{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="max-lg:block">
                      {filteredCreators.map((c) => {
                        const isSchool =
                          c.account_type === "online_school" || c.account_type === "school";
                        return (
                          <tr key={c.id} className="border-t first:border-0 hover:bg-muted/30 max-lg:grid max-lg:grid-cols-6 max-lg:items-center max-lg:py-2 max-lg:[&>td]:px-1 max-lg:[&>td]:py-2 max-lg:[&>td]:[overflow-wrap:anywhere]">
                            <td className="col-span-3 p-3">
                              <button
                                type="button"
                                className="text-center hover:underline focus-ring rounded"
                                onClick={() => setSelectedCreator(c)}
                              >
                                <div className="font-medium">{c.display_name}</div>
                                <div className="text-xs text-muted-foreground">{new Date(c.created_at).toLocaleDateString(language)}</div>
                              </button>
                            </td>
                            <td className="col-span-3 p-3">
                              {isSchool ? (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-blue-200 text-blue-700 bg-blue-50/50 text-xs"
                                >
                                  <School className="w-3 h-3" /> Онлайн-школа
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="gap-1 border-amber-200 text-amber-700 bg-amber-50/50 text-xs"
                                >
                                  <GraduationCap className="w-3 h-3" /> {coursesTitle}
                                </Badge>
                              )}
                            </td>
                            {[[buyerTitle, c.students_count], [productTitle, c.products_count], [incomeTitle, money(c.revenue)]].map(([label, value]) => (
                              <td key={label} className="col-span-2 p-3 font-medium">
                                <span className="block text-xs font-normal text-muted-foreground lg:hidden">{label}</span>
                                {value}
                              </td>
                            ))}
                            <td className="col-span-3 p-3">
                              {c.is_blocked ? (
                                <Badge variant="destructive">Заблокирован</Badge>
                              ) : (
                                <Badge variant="secondary">Активен</Badge>
                              )}
                            </td>
                            <td className="col-span-3 p-3">
                              <div className="flex justify-center gap-1 max-sm:[&>button]:px-2">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => setSelectedCreator(c)}
                                  title="Подробнее"
                                >
                                  <BookOpen className="w-4 h-4" />
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => toggleBlock(c)}
                                  disabled={busyId === c.id}
                                  title={c.is_blocked ? "Разблокировать" : "Заблокировать"}
                                >
                                  {c.is_blocked ? (
                                    <Unlock className="w-4 h-4" />
                                  ) : (
                                    <Lock className="w-4 h-4" />
                                  )}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="text-destructive"
                                  onClick={() => setDeleteTarget(c)}
                                  title="Удалить"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                      {filteredCreators.length === 0 && (
                        <tr>
                          <td colSpan={7} className="p-6 text-center text-muted-foreground">
                            {searchQuery ? "Ничего не найдено по вашему запросу" : "Продавцов пока нет"}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

          {activeSection === "topic_suggestions" && (
            <div className="space-y-6">
              {loadingTopics ? (
                <div className="flex items-center justify-center py-16">
                  <Loader2 className="w-8 h-8 animate-spin text-primary" />
                </div>
              ) : topicSuggestions.length === 0 ? (
                <Card className="border-dashed">
                  <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                    <div className="w-12 h-12 rounded-full bg-primary/10 flex items-center justify-center text-primary mb-4">
                      <Lightbulb className="w-6 h-6" />
                    </div>
                    <h3 className="font-semibold text-lg">Пока нет предложений</h3>
                    <p className="text-sm text-muted-foreground max-w-md mt-1.5">
                      Когда пользователи предложат темы, которых не хватает в каталоге, они появятся здесь на модерацию.
                    </p>
                  </CardContent>
                </Card>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 2xl:grid-cols-3 gap-4">
                  {topicSuggestions.map((item) => (
                    <Card key={item.id} className="overflow-hidden border border-border/80 shadow-xs hover:border-primary/30 transition-all">
                      <CardContent className="p-5 space-y-4">
                        <div className="space-y-2.5 text-sm">
                          <div className="pt-1">
                            <div className="flex items-center justify-between text-xs text-muted-foreground mb-1">
                              <span>Тема:</span>
                              {editingTopicId !== item.id && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingTopicId(item.id);
                                    setEditingTopicName(item.name);
                                  }}
                                  className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors cursor-pointer"
                                  title="Редактировать тему"
                                >
                                  <Edit className="w-3.5 h-3.5" />
                                  <span>Изменить</span>
                                </button>
                              )}
                            </div>

                            {editingTopicId === item.id ? (
                              <div className="space-y-2 pt-0.5">
                                <Input
                                  value={editingTopicName}
                                  onChange={(e) => setEditingTopicName(e.target.value)}
                                  placeholder="Название темы"
                                  className="h-9 text-base bg-background font-medium"
                                  autoFocus
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      void handleSaveEditedTopic(item.id);
                                    } else if (e.key === "Escape") {
                                      setEditingTopicId(null);
                                    }
                                  }}
                                />
                                <div className="flex items-center gap-2">
                                  <Button
                                    type="button"
                                    size="sm"
                                    disabled={actionBusyTopicId === item.id}
                                    onClick={() => handleSaveEditedTopic(item.id)}
                                    className="h-7 px-2.5 text-xs bg-primary text-primary-foreground hover:bg-primary/90 rounded-lg flex items-center gap-1"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Сохранить</span>
                                  </Button>
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => setEditingTopicId(null)}
                                    className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground rounded-lg"
                                  >
                                    Отмена
                                  </Button>
                                </div>
                              </div>
                            ) : (
                              <div className="text-lg font-bold text-foreground">
                                {item.name}
                              </div>
                            )}
                          </div>
                          
                          <div className="pt-2 border-t border-border/60 space-y-1.5 text-xs text-muted-foreground">
                            <div>
                              <span className="font-medium text-foreground/80">Категория: </span>
                              <span className="text-foreground font-medium">{item.category_name || "—"}</span>
                            </div>
                            {item.subcategory_name && (
                              <div>
                                <span className="font-medium text-foreground/80">Подкатегория: </span>
                                <span className="text-foreground">{item.subcategory_name}</span>
                              </div>
                            )}
                            {item.created_by && (
                              <div>
                                <span className="font-medium text-foreground/80">Автор: </span>
                                <span className="text-foreground font-medium">{item.created_by.replace(/^@+/, '')}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-border/60">
                          <Button
                            type="button"
                            size="sm"
                            disabled={actionBusyTopicId === item.id}
                            onClick={() => handleApproveTopic(item.id)}
                            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-medium rounded-xl h-9 text-xs gap-1"
                          >
                            <Check className="w-3.5 h-3.5" />
                            Одобрить
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={actionBusyTopicId === item.id}
                            onClick={() => handleRejectTopic(item.id)}
                            className="flex-1 border-destructive/30 text-destructive hover:bg-red-50 hover:text-red-700 hover:border-destructive/50 font-medium rounded-xl h-9 text-xs gap-1"
                          >
                            <X className="w-3.5 h-3.5" />
                            Отклонить
                          </Button>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeSection === "reports" && <ModeratorReportsPanel reports={reports} loading={loadingReports} failed={reportsFailed} call={call} onChange={async () => { await Promise.all([loadReports(),loadStats(),loadThreads()]); }} onThread={thread => { openThread(thread); setActiveSection('support'); void loadThreads(); }} />}

          {activeSection === "improvements" && (
            <div className="space-y-6">
              <div className="flex flex-col gap-1">
                <h2 className="text-xl font-bold">Предложения по улучшению</h2>
                <p className="text-sm text-muted-foreground">
                  Отзывы, пожелания и предложения пользователей по развитию платформы Dostup
                </p>
              </div>
              <Card className="border-dashed">
                <CardContent className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-12 h-12 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-500 mb-4">
                    <MessageSquarePlus className="w-6 h-6" />
                  </div>
                  <h3 className="font-semibold text-lg">Пока предложений нет</h3>
                  <p className="text-sm text-muted-foreground max-w-md mt-1.5">
                    Здесь будут собираться отзывы и идеи пользователей по улучшению интерфейса и возможностей платформы.
                  </p>
                </CardContent>
              </Card>
            </div>
          )}

          {activeSection === "support" && (
            <MessengerLayout
              chatsOnly
              categories={[{
                key: "support",
                label: t("messages"),
                icon: MessageCircle,
                emptyText: tr("Чатов пока нет", "No chats yet", "Әзірге чаттар жоқ"),
                items: threads.map((thread) => ({
                  id: thread.id,
                  title: thread.display_name || thread.user_ref,
                  subtitle: thread.last_message_preview || "",
                  timestamp: Date.parse(thread.last_message_at),
                  unread: thread.unread_for_moderator,
                })),
              }]}
              selectedId={selectedThread?.id ?? null}
              onSelect={(id) => openThread(threads.find((thread) => thread.id === id) ?? null)}
              onBack={() => openThread(null)}
              header={<div className="truncate font-semibold">{selectedThread?.display_name}</div>}
            >
              {selectedThread && (
                <SupportChat key={selectedThread.id} variant="embedded" asModerator
                  moderatorToken={token} threadId={selectedThread.id}
                  userType={selectedThread.user_type as "creator" | "teacher" | "student"}
                  userRef={selectedThread.user_ref} displayName={selectedThread.display_name}
                />
              )}
            </MessengerLayout>
          )}
        </main>
      </div>

      {/* Модальное окно с детальной статистикой продавца */}
      <Dialog open={!!selectedCreator} onOpenChange={(o) => !o && setSelectedCreator(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <span>{selectedCreator?.display_name}</span>
              {selectedCreator?.account_type === "online_school" ||
              selectedCreator?.account_type === "school" ? (
                <Badge
                  variant="outline"
                  className="gap-1 border-blue-200 text-blue-700 bg-blue-50/50 text-xs"
                >
                  <School className="w-3 h-3" /> Онлайн-школа
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="gap-1 border-amber-200 text-amber-700 bg-amber-50/50 text-xs"
                >
                  <GraduationCap className="w-3 h-3" /> {coursesTitle}
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              {tr("Регистрация", "Registered", "Тіркелген күні")}: {selectedCreator && new Date(selectedCreator.created_at).toLocaleDateString(language)}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-2 gap-3 py-2">
            <StatCard label={buyerTitle} value={selectedCreator?.students_count || 0} />
            <StatCard label={productTitle} value={selectedCreator?.products_count || 0} />
            <StatCard label={incomeTitle} value={money(selectedCreator?.revenue || 0)} />
            <StatCard label={commissionTitle} value={money((selectedCreator?.revenue || 0) * 0.03)} />
          </div>
        </DialogContent>
      </Dialog>

      {/* Диалог удаления */}
      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Удалить аккаунт навсегда?</AlertDialogTitle>
            <AlertDialogDescription>
              Будут удалены продукты, расписания, материалы, объявления и покупки{" "}
              {deleteTarget?.display_name}. Действие необратимо.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Отмена</AlertDialogCancel>
            <AlertDialogAction
              onClick={doDelete}
              className="bg-destructive text-destructive-foreground"
            >
              Удалить
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

const StatCard = ({ label, value }: { label: string; value: string | number }) => (
  <Card>
    <CardContent className="p-4">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="text-lg font-bold mt-1 [overflow-wrap:anywhere] sm:text-xl">{value}</div>
    </CardContent>
  </Card>
);

export default ModeratorDashboard;