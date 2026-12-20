import { useAppSettings } from "@/lib/appSettings";
import { listenWidgetLaunch, syncWidgetWeek } from "@/lib/nutritionWidget";
import AppBanner from "@/components/admin/AppBanner";
import { lazyRetry } from "@/lib/lazyRetry";
import { handleBackPop, useBackLayer } from "@/lib/backStack";
import { useState, useEffect, useCallback, useRef, lazy, Suspense } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Users, LogOut, Bell, BarChart3, MessageCircle, Dumbbell, Calculator, HelpCircle, Apple, Home } from "lucide-react";
import { APP_VERSION } from "@/lib/version";
import { applyTheme, getStoredThemeId, storeThemeId, isThemeLocked } from "@/lib/themes";
import grimIcon from "@/assets/grim-icon.webp";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Sparkles, Download } from "lucide-react";
import { useNavigate } from "react-router-dom";
import type { User } from "@supabase/supabase-js";
import TabSkeleton from "@/components/TabSkeleton";
import AuthScreen from "@/components/AuthScreen";
import NotificationsBell from "@/components/NotificationsBell";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { useNativePush } from "@/hooks/useNativePush";
import { requestInitialPermissions } from "@/lib/requestInitialPermissions";
import { autoConnectHeartRate } from "@/lib/heartRate";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { useRecoveryEmailGate } from "@/hooks/useRecoveryEmailGate";
import RequiredEmailPrompt from "@/components/RequiredEmailPrompt";
import { useDataSnapshots } from "@/hooks/useDataSnapshots";
import HonoraryBadge from "@/components/HonoraryBadge";
import MiniTimer from "@/components/MiniTimer";
import WorkoutCheerListener from "@/components/WorkoutCheerListener";
import WhatsNewDialog from "@/components/WhatsNewDialog";
import { getLastReadOrCreatedAt, isAccountYoungerThan24h, setIntroReady, useDialogTurn } from "@/lib/dialogQueue";
import NewsPopup from "@/components/admin/NewsPopup";
import OnboardingTutorial from "@/components/OnboardingTutorial";
import TourPrompt from "@/components/TourPrompt";
import AiCoachWeeklyNotice from "@/components/aiCoach/AiCoachWeeklyNotice";
import { getModules, MODULES_EVENT } from "@/lib/modules";
import PullToRefresh from "@/components/PullToRefresh";
import { hapticLight } from "@/lib/haptics";
import { listenForNotificationTaps } from "@/lib/workoutOngoing";
import { ensureUnlocked, isBiometricEnabled, parkBiometricSession } from "@/lib/biometric";
import { Capacitor } from "@capacitor/core";
import { logCrashlyticsMessage, recordError, setCrashlyticsUserId } from "@/lib/crashlytics";
import { refreshAccessLevel } from "@/hooks/useAccessLevel";
import { NAV_BOTTOM } from "@/lib/navViewportAnchor";
import { canOfferPurchases } from "@/lib/purchases";
import { readSeenFriendActivities, writeSeenFriendActivities } from "@/lib/friendActivities";



// Lazy-loaded tab components for code splitting
const WorkoutView = lazyRetry(() => import("@/components/WorkoutView"));
const SocialView = lazyRetry(() => import("@/components/SocialView"));
const ChangePassword = lazyRetry(() => import("@/components/ChangePassword"));
const WorkoutStats = lazyRetry(() => import("@/components/WorkoutStats"));
const ToolsTab = lazyRetry(() => import("@/components/ToolsTab"));
const HelpSection = lazyRetry(() => import("@/components/HelpSection"));
const ChatView = lazyRetry(() => import("@/components/ChatView"));
const NutritionView = lazyRetry(() => import("@/components/NutritionView"));
const HomeView = lazyRetry(() => import("@/components/HomeView"));
const WeeklyReportView = lazyRetry(() => import("@/components/WeeklyReportView"));
const HealthWorkoutPrompt = lazyRetry(() => import("@/components/HealthWorkoutPrompt"));
const HealthWorkoutSharing = lazyRetry(() => import("@/components/HealthWorkoutSharing"));


type Tab = "home" | "workout" | "nutrition" | "social" | "friends" | "calc" | "stats" | "profile" | "settings";

interface FriendActivity {
  nickname: string;
  day: string;
  week: number;
  timestamp: string;
}

interface AccessStatus {
  nickname: string | null;
  must_change_password: boolean | null;
  is_honorary: boolean | null;
  theme: string | null;
  role: "admin" | "member" | string | null;
}

const GRIM_INFO_KEY = "gymberget_grim_info_seen";
const isPreviewEnvironment = () =>
  window.location.hostname.includes("preview") || window.location.hostname.includes("lovableproject.com");

const fallbackNicknameFromUser = (currentUser: User | null | undefined) => {
  const rawNickname = currentUser?.user_metadata?.nickname;
  if (typeof rawNickname === "string" && rawNickname.trim()) {
    return rawNickname.trim();
  }
  const emailName = currentUser?.email?.split("@")[0]?.trim();
  if (!emailName) return "";
  return emailName;
};

const GrimInfoDialog = () => {
  const [unseen, setUnseen] = useState(() => !localStorage.getItem(GRIM_INFO_KEY));
  const handleClose = () => { localStorage.setItem(GRIM_INFO_KEY, "1"); setUnseen(false); };
  const appSettings = useAppSettings();
  const open = useDialogTurn("grim-info", unseen && !isPreviewEnvironment() && !!appSettings.supporter_promo && canOfferPurchases());
  if (!open) return null;
  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) handleClose(); }}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-primary" />
            Nytt: Grim Supporter Support
          </DialogTitle>
          <DialogDescription>En ny funktion för Supporters</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <img src={grimIcon} alt="Grim" className="w-12 h-12 rounded-full" />
            <p className="text-sm text-foreground">
              Supporters har nu tillgång till <strong>direktsupport via Grim</strong> i chatten!
            </p>
          </div>
          <ul className="space-y-1.5 text-sm text-muted-foreground">
            <li>💬 Skriv direkt till Grim för hjälp och frågor</li>
            <li>📸 Skicka bilder i supportchatten</li>
            <li>⚡ Snabbsvar på vanliga frågor</li>
          </ul>
          {canOfferPurchases() && (
            <p className="text-xs text-muted-foreground italic">
              Bli Supporter för att få tillgång – hitta Grim i chatten!
            </p>
          )}
        </div>
        <button onClick={handleClose} className="w-full py-2.5 bg-primary text-primary-foreground font-semibold rounded-md text-sm mt-2">
          Förstått!
        </button>
      </DialogContent>
    </Dialog>
  );
};

const Index = () => {
  const [modules, setModulesState] = useState(getModules);
  useEffect(() => {
    const on = () => setModulesState(getModules());
    window.addEventListener(MODULES_EVENT, on);
    return () => window.removeEventListener(MODULES_EVENT, on);
  }, []);
  // Samma värde som navigeringsfältets egen utfyllnad, så innehållet aldrig hamnar bakom knapparna.
  const bottomSafeInset = "var(--grim-bottom-safe, max(env(safe-area-inset-bottom), 16px))";
  // --grim-timer-clearance sätts av MiniTimer när en timer syns, så att den aldrig täcker innehåll.
  const bottomNavOffset = `calc(5.5rem + ${bottomSafeInset} + var(--grim-timer-clearance, 0px))`;
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [notificationFriendId, setNotificationFriendId] = useState<string | null>(null);
  const [adminViewUserId, setAdminViewUserId] = useState<string | null>(null);
  const [refreshKeys, setRefreshKeys] = useState({ home: 0, stats: 0, social: 0 });
  const [tab, setTabState] = useState<Tab>(() => {
    // Check URL params first (from push notification deep links)
    const params = new URLSearchParams(window.location.search);
    const urlTab = params.get("tab");
    if (urlTab === "home" || urlTab === "workout" || urlTab === "nutrition" || urlTab === "social" || urlTab === "friends" || urlTab === "chat" || urlTab === "calc" || urlTab === "stats") {
      const resolvedTab = (urlTab === "friends" || urlTab === "chat") ? "social" : urlTab;
      localStorage.setItem("grim_active_tab", resolvedTab);
      return resolvedTab as Tab;
    }
    if (urlTab === "settings" || params.get("tools") === "settings") {
      // Deep link (t.ex. retur från Stripe-portalen) → Verktyg › Inställningar › Medlemskap
      sessionStorage.setItem("grim_tools_open", "settings:supporter");
      localStorage.setItem("grim_active_tab", "calc");
      return "calc";
    }
    if (urlTab === "profile") {
      localStorage.setItem("grim_active_tab", "calc");
      return "calc";
    }
    const saved = localStorage.getItem("grim_active_tab");
    if (saved === "profile" || saved === "settings") return "calc";
    if (saved === "friends" || saved === "chat") return "social";
    return saved === "home" || saved === "workout" || saved === "social" || saved === "calc" || saved === "stats" || saved === "nutrition" ? saved as Tab : "home";
  });
  // Keep visited tabs mounted (hidden) so switching back is instant.
  // Social remounts on purpose so it always opens on Flöde.
  const [visitedTabs, setVisitedTabs] = useState<Set<Tab>>(() => new Set([tab]));
  useEffect(() => {
    setVisitedTabs((prev) => (prev.has(tab) ? prev : new Set(prev).add(tab)));
  }, [tab]);
  // Preload every tab's code once the app is idle so the first visit doesn't wait.
  useEffect(() => {
    const preload = () => {
      import("@/components/HomeView"); import("@/components/WorkoutView");
      import("@/components/NutritionView"); import("@/components/SocialView");
      import("@/components/WorkoutStats"); import("@/components/ToolsTab");
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(preload); else setTimeout(preload, 1500);
  }, []);
  const keep = (t: Tab) => tab === t || visitedTabs.has(t);

  // Bottom nav press animation
  const [bouncingTab, setBouncingTab] = useState<string | null>(null);

  // Listen for timer running state to show pulse on bottom nav
  const [timerRunning, setTimerRunning] = useState(false);
  useEffect(() => {
    const onState = (e: Event) => setTimerRunning(!!(e as CustomEvent).detail?.running);
    window.addEventListener("grim:timer-state", onState);
    return () => window.removeEventListener("grim:timer-state", onState);
  }, []);

  // Weekly report detail view (opened from push/in-app notification or Statistik-fliken)
  const [weeklyReport, setWeeklyReport] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get("weeklyReport");
  });
  useEffect(() => {
    const handler = (e: Event) => {
      const id = (e as CustomEvent).detail?.id as string | undefined;
      setWeeklyReport(id || "latest");
      setTabState("stats");
      localStorage.setItem("grim_active_tab", "stats");
    };
    window.addEventListener("grim:open-weekly-report", handler);
    return () => window.removeEventListener("grim:open-weekly-report", handler);
  }, []);

  // Handle deep link params from push notifications
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const friendId = params.get("friendId");
    if (friendId) setNotificationFriendId(friendId);
    // Clean URL params after reading
    if (params.toString()) {
      window.history.replaceState({}, "", "/");
    }
  }, []);


  const tabRef = useRef<Tab>(tab);
  tabRef.current = tab;
  // Wrap setTab to push browser history for Android back button support
  const setTab = useCallback((newTab: Tab) => {
    hapticLight();
    setTabState(newTab);
    localStorage.setItem("grim_active_tab", newTab);
    // En ny historikpost bara när fliken faktiskt byts, annars växer bakåt-stacken för varje tryck.
    if (newTab !== tabRef.current) window.history.pushState({ tab: newTab }, "", "");
    tabRef.current = newTab;
    if (newTab === "social") {
      localStorage.setItem("grim_last_read_posts", new Date().toISOString());
      setUnreadPosts(0);
    }
  }, []);

  // Bakåt ur administratörens vy av en annan användare tar tillbaka till Admin-fliken.
  useBackLayer(!!adminViewUserId, () => {
    setAdminViewUserId(null);
    setTabState("calc");
    localStorage.setItem("grim_active_tab", "calc");
  });

  // Hemskärmswidget → öppna Kost direkt
  useEffect(() => listenWidgetLaunch((t) => { if (t === "nutrition") setTab("nutrition"); }), [setTab]);
  // Widgetens veckovy: synka vid inloggning och när appen kommer tillbaka i förgrunden.
  useEffect(() => {
    const uid = user?.id;
    if (!uid) return;
    void syncWidgetWeek(uid);
    // Synka även när appen lämnas (widgeten syns direkt efteråt) och när ett pass ändras.
    const onVis = () => void syncWidgetWeek(uid);
    const onWorkouts = () => void syncWidgetWeek(uid);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("grim:workouts-changed", onWorkouts);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("grim:workouts-changed", onWorkouts);
    };
  }, [user?.id]);

  // Listen for tour navigation events
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as Tab;
      if (detail === "home" || detail === "workout" || detail === "nutrition" || detail === "stats" || detail === "social" || detail === "calc") {
        setTab(detail);
      }
    };

    window.addEventListener("grim:set-tab", handler);
    return () => window.removeEventListener("grim:set-tab", handler);
  }, [setTab]);

  // Auto-resume an interrupted tour after a page reload
  useEffect(() => {
    import("@/lib/tour").then(({ resumeTourIfNeeded }) => resumeTourIfNeeded());
  }, []);

  // Listen for popstate (Android back button / browser back)
  useEffect(() => {
    // Replace current state with initial tab
    window.history.replaceState({ tab }, "", "");

    const handlePopState = (e: PopStateEvent) => {
      // Bakåt stänger först öppna dialoger/paneler; byter inte flik.
      if (handleBackPop()) return;
      if (e.state?.tab) {
        setTabState(e.state.tab);
        localStorage.setItem("grim_active_tab", e.state.tab);
      } else {
        // Push state back to prevent closing the app
        window.history.pushState({ tab: "workout" }, "", "");
        setTabState("workout");
        localStorage.setItem("grim_active_tab", "workout");
      }
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const navigate = useNavigate();
  const [nickname, setNickname] = useState("");
  const userRef = useRef<User | null>(null);
  const loadUserDataSeqRef = useRef(0);
  const [friendActivities, setFriendActivities] = useState<FriendActivity[]>([]);
  const [notification, setNotification] = useState<FriendActivity | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [forceChangePassword, setForceChangePassword] = useState(false);
  // user id whose access status (incl. must_change_password) has been loaded;
  // the required-email gate waits for it so the password change always comes first.
  const [accessLoadedFor, setAccessLoadedFor] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string>("member");
  const [isHonorary, setIsHonorary] = useState(false);
  const [unreadAnnouncements, setUnreadAnnouncements] = useState(0);
  
  const [unreadChats, setUnreadChats] = useState(0);
  const [unreadPosts, setUnreadPosts] = useState(0);
  const [isAppInstalled, setIsAppInstalled] = useState(() => {
    const isPreview = isPreviewEnvironment();
    if (isPreview) return false;
    if (Capacitor.isNativePlatform()) return true;
    return window.matchMedia("(display-mode: standalone)").matches || (navigator as any).standalone === true;
  });
  const [showInstallDialog, setShowInstallDialog] = useState(false);
  const installDialogTurn = useDialogTurn("install", showInstallDialog && !isPreviewEnvironment());
  const [showHelpDialog, setShowHelpDialog] = useState(false);

  // Detect if app is installed (standalone mode or native Capacitor app)
  useEffect(() => {
    const isPreview = isPreviewEnvironment();
    const isNative = Capacitor.isNativePlatform();
    const isStandalone =
      isNative ||
      window.matchMedia("(display-mode: standalone)").matches ||
      (navigator as any).standalone === true;
    setIsAppInstalled(isStandalone && !isPreview);

    if (isPreview || isNative) {
      setShowInstallDialog(false);
      return;
    }

    if (!isStandalone && user) {
      const dismissed = sessionStorage.getItem("grim_install_prompt_dismissed");
      if (!dismissed) {
        setShowInstallDialog(true);
      }
    }
  }, [user]);


  // Dialogkö: övriga automatiska dialoger (nyheter, supporterinfo, installationstips)
  // väntar tills välkomstflödet är klart OCH kontot är minst 24 h gammalt.
  useEffect(() => {
    if (!user) { setIntroReady(false); return; }
    let cancelled = false;
    const check = async () => {
      const { data } = await supabase.from("profiles").select("tour_prompted").eq("user_id", user.id).maybeSingle();
      if (cancelled) return;
      setIntroReady(!!data?.tour_prompted && !isAccountYoungerThan24h(user.created_at));
    };
    void check();
    const onPrompted = () => { void check(); };
    window.addEventListener("grim:tour-prompted", onPrompted);
    return () => { cancelled = true; window.removeEventListener("grim:tour-prompted", onPrompted); };
  }, [user]);

  const recoveryEmailGate = useRecoveryEmailGate(user?.id ?? null);
  const showRequiredEmail =
    Boolean(user?.id) && accessLoadedFor === user?.id && recoveryEmailGate.open && !forceChangePassword;
  // Obligatoriska steg står först i dialogkön; välkomstflödet m.fl. väntar.
  useDialogTurn("required", showRequiredEmail || forceChangePassword || showChangePassword);

  usePushNotifications(user?.id ?? null);
  useNativePush(user?.id ?? null);
  useOfflineSync();
  // Tryck på pass-/vilonotisen öppnar fliken i notisens extra.url (t.ex. Träning).
  useEffect(() => listenForNotificationTaps((t) => {
    const resolved = t === "friends" || t === "chat" ? "social" : t === "profile" || t === "settings" ? "calc" : t;
    if (["home", "workout", "nutrition", "social", "calc", "stats"].includes(resolved)) setTab(resolved as Tab);
  }), [setTab]);
  useDataSnapshots(user?.id ?? null);

  useEffect(() => {
    if (!user || Capacitor.isNativePlatform()) return;
    void requestInitialPermissions();
    void autoConnectHeartRate();
  }, [user]);


  // Shared helper to load profile + role. Profile and role are loaded
  // INDEPENDENTLY — a failure in one must not silently wipe the other,
  // which previously caused admins/hedersmedlemmar to render as "Medlem".
  const loadUserData = useCallback(async (uid: string) => {
    const requestId = ++loadUserDataSeqRef.current;
    await logCrashlyticsMessage("loadUserData:start");

    try {
      const { data: statusData, error: statusError } = await (supabase as any)
        .rpc("get_my_access_status");
      if (statusError) throw statusError;

      const status = (Array.isArray(statusData) ? statusData[0] : statusData) as AccessStatus | undefined;
      if (requestId !== loadUserDataSeqRef.current) return;
      if (status) {
        setNickname(status.nickname || fallbackNicknameFromUser(userRef.current));
        setIsHonorary(Boolean(status.is_honorary) || status.role === "admin");
        setUserRole(status.role || "member");
        if (status.must_change_password) {
          setForceChangePassword(true);
          setShowChangePassword(true);
        }
        const savedTheme = status.theme || "default";
        storeThemeId(savedTheme);
        if (!isThemeLocked()) {
          applyTheme(savedTheme);
        }
        await logCrashlyticsMessage(`loadUserData:access-status:${status.role || "member"}`);
        return;
      }
    } catch (error) {
      console.warn("[loadUserData] access status failed", error);
      await recordError(error instanceof Error ? error : new Error(String(error)), { step: "loadUserData:accessStatus" });
    }

    try {
      const { data, error: profileError } = await supabase
        .from("profiles")
        .select("nickname, must_change_password, is_honorary, theme")
        .eq("user_id", uid)
        .maybeSingle();
      if (profileError) throw profileError;
      if (requestId !== loadUserDataSeqRef.current) return;
      if (data) {
        setNickname(data.nickname);
        setIsHonorary((data as any).is_honorary || false);
        if (data.must_change_password) {
          setForceChangePassword(true);
          setShowChangePassword(true);
        }
        const savedTheme = (data as any).theme || "default";
        storeThemeId(savedTheme);
        if (!isThemeLocked()) {
          applyTheme(savedTheme);
        }
      }
    } catch (error) {
      console.warn("[loadUserData] profile failed", error);
      await recordError(error instanceof Error ? error : new Error(String(error)), { step: "loadUserData:profile" });
    }

    try {
      const { data: roleData, error: roleError } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", uid)
        .maybeSingle();
      if (roleError) throw roleError;
      if (requestId !== loadUserDataSeqRef.current) return;
      const role = roleData ? (roleData as any).role : "member";
      setUserRole(role);
      if (role === "admin") setIsHonorary(true);
    } catch (error) {
      console.warn("[loadUserData] role failed", error);
      await recordError(error instanceof Error ? error : new Error(String(error)), { step: "loadUserData:role" });
    }

    await logCrashlyticsMessage("loadUserData:done");
  }, []);

  // Auto-sync Stripe subscription -> Hedersmedlem on every session start.
  // Previously this only ran when the user opened the supporter section in
  // settings, so a paying user could stay a plain "Medlem" indefinitely.
  // The shared access-level cache (useAccessLevel) must be refreshed too,
  // otherwise components reading it keep the stale value from first load.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let lastRun = 0;
    const syncSubscription = async () => {
      if (Date.now() - lastRun < 30_000) return;
      lastRun = Date.now();
      try {
        const { data, error } = await supabase.functions.invoke("check-subscription");
        if (error || cancelled) return;
        if (data?.is_honorary || data?.subscribed) {
          setIsHonorary(true);
          void loadUserData(user.id);
        }
        void refreshAccessLevel();
      } catch {
        // offline / transient — access level stays as loaded from the DB
      }
    };
    void syncSubscription();
    const interval = setInterval(syncSubscription, 10 * 60_000);
    // Returning from Stripe Checkout in a new tab should grant access at once.
    const onFocus = () => { if (document.visibilityState === "visible") void syncSubscription(); };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [user, loadUserData]);



  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (_event, session) => {
        void logCrashlyticsMessage(`auth:${_event}`);
        void setCrashlyticsUserId(session?.user?.id ?? null);
        userRef.current = session?.user ?? null;
        setUser(session?.user ?? null);
        if (session?.user) {
          setNickname(fallbackNicknameFromUser(session.user));
        }
        setLoading(false);
      }
    );

    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error || !session) {
        supabase.auth.signOut().catch(() => {});
      }
      userRef.current = session?.user ?? null;
      setUser(session?.user ?? null);
      if (session?.user) {
        setNickname(fallbackNicknameFromUser(session.user));
      }
      setLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Single source of truth: (re)load profile + role whenever the auth user changes.
  useEffect(() => {
    if (!user?.id) {
      setUserRole("member");
      setIsHonorary(false);
      setNickname("");
      return;
    }
    userRef.current = user;
    const uid = user.id;
    void loadUserData(uid).finally(() => setAccessLoadedFor(uid));
  }, [user?.id, loadUserData]);

  // Force-refresh profile/role data when the app resumes (native APK) or tab
  // becomes visible (PWA). Ensures admin/honorary status appears without
  // requiring a logout/login cycle after server-side grant changes.
  useEffect(() => {
    if (!user?.id) return;
    const uid = user.id;
    const refresh = () => {
      void (async () => {
        const { data: { session } } = await supabase.auth.getSession();
        const activeUser = session?.user ?? userRef.current;
        if (activeUser) {
          userRef.current = activeUser;
          setUser(activeUser);
          setNickname((current) => current || fallbackNicknameFromUser(activeUser));
          await loadUserData(activeUser.id);
        } else {
          await loadUserData(uid);
        }
      })();
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", refresh);

    let disposed = false;
    let removeNative: (() => void) | undefined;
    if (Capacitor.isNativePlatform()) {
      void (async () => {
        try {
          const { App } = await import("@capacitor/app");
          const handle = await App.addListener("appStateChange", ({ isActive }) => {
            if (isActive) refresh();
          });
          const handle2 = await App.addListener("resume", refresh);
          removeNative = () => {
            handle.remove().catch(() => {});
            handle2.remove().catch(() => {});
          };
          if (disposed) removeNative();
        } catch {
          /* @capacitor/app unavailable */
        }
      })();
    }

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", refresh);
      removeNative?.();
    };
  }, [user?.id, loadUserData]);
  // App icon badge — show unread count when away, clear when visible
  const totalUnread = unreadAnnouncements + unreadChats + unreadPosts + friendActivities.length;
  useEffect(() => {
    const nav: any = navigator;
    const setBadge = () => {
      if (document.visibilityState === "visible" || totalUnread === 0) {
        nav.clearAppBadge?.().catch?.(() => {});
      } else {
        nav.setAppBadge?.(totalUnread).catch?.(() => {});
      }
    };
    setBadge();
    document.addEventListener("visibilitychange", setBadge);
    window.addEventListener("focus", setBadge);
    return () => {
      document.removeEventListener("visibilitychange", setBadge);
      window.removeEventListener("focus", setBadge);
    };
  }, [totalUnread]);

  // Idle preload — warm up the most likely next tab while user is idle.
  useEffect(() => {
    if (!user) return;
    const ric: any = (window as any).requestIdleCallback || ((cb: () => void) => setTimeout(cb, 1500));
    const handle = ric(() => {
      // Preload tabs the user hasn't visited yet
      if (tab !== "social") import("@/components/SocialView").catch(() => {});
      if (tab !== "stats") import("@/components/WorkoutStats").catch(() => {});
      if (tab !== "calc") import("@/components/ToolsTab").catch(() => {});
      if (tab !== "workout") import("@/components/WorkoutView").catch(() => {});
    });
    return () => {
      const cic: any = (window as any).cancelIdleCallback;
      if (cic && typeof handle === "number") cic(handle);
    };
  }, [user, tab]);

  // Biometric app-lock gate (opt-in). Re-prompt when app returns to foreground.
  const [biometricLocked, setBiometricLocked] = useState(false);
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    const gate = async () => {
      const ok = await ensureUnlocked();
      if (!cancelled) setBiometricLocked(!ok);
    };
    gate();
    const onVis = () => {
      if (document.visibilityState === "visible") {
        sessionStorage.removeItem("grim_biometric_unlocked");
        gate();
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [user]);

  // Check for unread announcements + suggestions (for admins) — single combined query
  useEffect(() => {
    if (!user) return;
    const checkUnread = async () => {
      const lastRead = getLastReadOrCreatedAt("gymberget_last_read_announcements", user.created_at);

      // Fetch announcements (serves both count and display — avoids separate head query)
      const { data } = await supabase.
      from("announcements").
      select("id, title, message, created_at").
      order("created_at", { ascending: false }).
      limit(20);
      if (data) {
        const unreadCount = data.filter(a => a.created_at > lastRead).length;

        let suggestionCount = 0;
        if (userRole === "admin") {
          const lastReadSuggestions = getLastReadOrCreatedAt("grim_last_read_suggestions", user.created_at);
          const { count } = await supabase.
          from("suggestions").
          select("*", { count: "exact", head: true }).
          gt("created_at", lastReadSuggestions);
          suggestionCount = count || 0;
        }

        setUnreadAnnouncements(unreadCount + suggestionCount);
      }
    };
    checkUnread();
  }, [user, userRole]);

  // Fetch unread chat count — always re-sync from DB to avoid drift
  useEffect(() => {
    if (!user) return;
    const fetchUnreadChats = async () => {
      const { count } = await supabase.
      from("chat_messages").
      select("*", { count: "exact", head: true }).
      eq("receiver_id", user.id).
      eq("read", false);
      setUnreadChats(count || 0);
    };
    fetchUnreadChats();

    const onFocus = () => fetchUnreadChats();
    const onVisibility = () => { if (document.visibilityState === "visible") fetchUnreadChats(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);

    const channel = supabase.
    channel("unread-chat-count").
    on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: `receiver_id=eq.${user.id}` }, () => {
      fetchUnreadChats();
    }).
    on("postgres_changes", { event: "UPDATE", schema: "public", table: "chat_messages", filter: `receiver_id=eq.${user.id}` }, () => {
      fetchUnreadChats();
    }).
    on("postgres_changes", { event: "DELETE", schema: "public", table: "chat_messages" }, () => {
      fetchUnreadChats();
    }).
    subscribe();
    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [user]);

  // Track unread social posts
  useEffect(() => {
    if (!user) return;
    const lastRead = getLastReadOrCreatedAt("grim_last_read_posts", user.created_at);

    const fetchUnread = async () => {
      const { count } = await supabase
        .from("social_posts")
        .select("*", { count: "exact", head: true })
        .gt("created_at", lastRead)
        .neq("user_id", user.id);
      setUnreadPosts(count || 0);
    };
    fetchUnread();

    const channel = supabase
      .channel("unread-social-posts")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "social_posts" }, (payload) => {
        const newPost = payload.new as any;
        if (newPost.user_id !== user.id) {
          setUnreadPosts(prev => prev + 1);
        }
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user]);

  // Subscribe to friend workout completions in real-time
  useEffect(() => {
    if (!user) return;

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let noticeTimer: ReturnType<typeof setTimeout> | undefined;

    const fetchFriendIds = async () => {
      const { data: friendships } = await supabase.
      from("friendships").
      select("user_id, friend_id").
      eq("status", "accepted").
      or(`user_id.eq.${user.id},friend_id.eq.${user.id}`);

      if (cancelled || !friendships || friendships.length === 0) return;

      const friendIds = friendships.map((f) =>
      f.user_id === user.id ? f.friend_id : f.user_id
      );

      // Fetch recent completions (last 24h)
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const { data: recentCompletions } = await supabase.
      from("workout_completions").
      select("user_id, week, day, done, updated_at").
      in("user_id", friendIds).
      eq("done", true).
      gte("updated_at", since).
      order("updated_at", { ascending: false }).
      limit(20);

      if (cancelled) return;

      if (recentCompletions && recentCompletions.length > 0) {
        const userIds = [...new Set(recentCompletions.map((c) => c.user_id))];
        const { data: profiles } = await supabase.
        from("profiles").
        select("user_id, nickname").
        in("user_id", userIds);

        if (cancelled) return;

        const nameMap = new Map((profiles || []).map((p) => [p.user_id, p.nickname]));

        const activities: FriendActivity[] = recentCompletions.map((c) => ({
          nickname: nameMap.get(c.user_id) || "Okänd",
          day: c.day,
          week: c.week,
          timestamp: c.updated_at
        }));

        // Filter out activities already seen (stored in localStorage)
        const seenMap = readSeenFriendActivities();
        const unseen = activities.filter((a) => {
          const lastSeen = seenMap[a.nickname];
          return !lastSeen || new Date(a.timestamp) > new Date(lastSeen);
        });
        setFriendActivities(unseen);

        // Immediately mark these activities as seen so they don't reappear on next login
        if (unseen.length > 0) {
          for (const a of unseen) {
            const prev = seenMap[a.nickname];
            if (!prev || new Date(a.timestamp) > new Date(prev)) {
              seenMap[a.nickname] = a.timestamp;
            }
          }
          writeSeenFriendActivities(seenMap);
        }
      }

      if (cancelled) return;

      // Real-time subscription for new completions
      channel = supabase.
      channel(`friend-completions-${user.id}`).
      on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "workout_completions"
        },
        async (payload) => {
          if (cancelled) return;
          const newComp = payload.new as any;
          if (!friendIds.includes(newComp.user_id) || !newComp.done) return;

          const { data: profile } = await supabase.
          from("profiles").
          select("nickname").
          eq("user_id", newComp.user_id).
          maybeSingle();

          if (cancelled) return;

          const activity: FriendActivity = {
            nickname: profile?.nickname || "Okänd",
            day: newComp.day,
            week: newComp.week,
            timestamp: newComp.updated_at || new Date().toISOString()
          };

          setFriendActivities((prev) => [activity, ...prev.slice(0, 19)]);
          setNotification(activity);
          noticeTimer = setTimeout(() => {
            if (!cancelled) setNotification(null);
          }, 4000);
        }
      ).
      subscribe();
    };

    void fetchFriendIds();
    return () => {
      cancelled = true;
      if (noticeTimer) clearTimeout(noticeTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [user]);

  const handleLogout = async () => {
    // With biometrics on, sign out locally and park the refresh token so a
    // fingerprint can resume the session later (the password is never stored).
    if (isBiometricEnabled()) {
      const { data } = await supabase.auth.getSession();
      const rt = data.session?.refresh_token;
      if (rt) parkBiometricSession(rt, nickname || undefined);
      await supabase.auth.signOut({ scope: "local" });
    } else {
      await supabase.auth.signOut();
    }
    setUser(null);
    setNickname("");
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background">
        <div className="max-w-lg mx-auto px-4 py-6 space-y-4">
          <div className="flex items-center gap-3">
            <img src={grimIcon} alt="Grim" className="w-8 h-8 animate-pulse" />
            <div className="h-4 w-32 rounded bg-muted animate-pulse" />
          </div>
          {[1, 2, 3].map((i) =>
          <div key={i} className="rounded-xl border border-border p-4 space-y-3">
              <div className="h-4 w-3/4 rounded bg-muted animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
              <div className="flex gap-2">
                <div className="h-8 w-20 rounded bg-muted animate-pulse" />
                <div className="h-8 w-20 rounded bg-muted animate-pulse" />
              </div>
            </div>
          )}
        </div>
      </div>);

  }

  if (!user) {
    return <AuthScreen onAuth={() => {
      void supabase.auth.getSession().then(({ data: { session } }) => {
        if (!session?.user) return;
        userRef.current = session.user;
        setUser(session.user);
        setNickname(fallbackNicknameFromUser(session.user));
        void loadUserData(session.user.id);
      });
    }} />;
  }

  const friendActivityCount = friendActivities.length;

  const socialBadge = friendActivityCount + unreadChats + unreadPosts + unreadAnnouncements;
  const tabs: {key: Tab;icon: typeof Dumbbell;label: string;badge?: number;}[] = ([
  { key: "home", icon: Home, label: "Hem" },
  { key: "workout", icon: Dumbbell, label: "Träning" },
  { key: "nutrition", icon: Apple, label: "Kost" },
  { key: "stats", icon: BarChart3, label: "Statistik" },
  { key: "social", icon: Users, label: "Social", badge: socialBadge > 0 ? socialBadge : undefined },
  { key: "calc", icon: Calculator, label: "Verktyg" }] as {key: Tab;icon: typeof Dumbbell;label: string;badge?: number;}[]).filter((t) => (t.key !== "nutrition" || modules.nutrition) && (t.key !== "social" || modules.social));


  return (
    <div className="min-h-screen bg-background pb-20" style={{ paddingTop: "calc(44px + var(--grim-header-safe-top, env(safe-area-inset-top, 0px)))" }}>
      <AppBanner />
      {biometricLocked && (
        <div className="fixed inset-0 z-[200] bg-background flex flex-col items-center justify-center gap-6 px-6">
          <img src={grimIcon} alt="Grim app icon" className="w-16 h-16" />
          <div className="text-center space-y-2">
            <p className="text-xl font-bold">Lås upp Grim</p>
            <p className="text-sm text-muted-foreground">Bekräfta din identitet för att fortsätta.</p>
          </div>
          <button
            onClick={async () => {
              const { verifyBiometric } = await import("@/lib/biometric");
              const ok = await verifyBiometric();
              if (ok) setBiometricLocked(false);
            }}
            className="px-6 py-3 bg-primary text-primary-foreground font-bold text-sm active:scale-95 transition-transform"
          >
            Lås upp
          </button>
        </div>
      )}
      <WhatsNewDialog accountCreatedAt={user?.created_at} />
      <NewsPopup accountCreatedAt={user?.created_at} />
      {/* Install prompt dialog */}
      <Dialog open={installDialogTurn} onOpenChange={(v) => {
        if (!v) {
          sessionStorage.setItem("grim_install_prompt_dismissed", "1");
          setShowInstallDialog(false);
        }
      }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5 text-primary" />
              Installera Grim
            </DialogTitle>
            <DialogDescription>
              Lägg till Grim på din hemskärm för en snabbare och bättre upplevelse – precis som en vanlig app!
            </DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 mt-2">
            <button
              onClick={() => {
                sessionStorage.setItem("grim_install_prompt_dismissed", "1");
                setShowInstallDialog(false);
                navigate("/install");
              }}
              className="flex-1 bg-primary text-primary-foreground font-bold py-2.5 rounded-xl text-sm hover:opacity-90 transition-opacity active:scale-95"
            >
              Visa guide
            </button>
            <button
              onClick={() => {
                sessionStorage.setItem("grim_install_prompt_dismissed", "1");
                setShowInstallDialog(false);
              }}
              className="flex-1 bg-secondary text-secondary-foreground font-medium py-2.5 rounded-xl text-sm hover:opacity-90 transition-opacity active:scale-95"
            >
              Inte nu
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Hjälp & tips-dialog, öppnas via "?"-knappen */}
      <Dialog open={showHelpDialog} onOpenChange={setShowHelpDialog}>
        <DialogContent className="max-w-sm max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <HelpCircle className="w-5 h-5 text-primary" />
              Hjälp & tips
            </DialogTitle>
            <DialogDescription>Kom igång snabbare – här är svar på vanliga frågor.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="rounded-2xl bg-secondary/40 border border-border/40 p-4 space-y-2">
              <h3 className="text-sm font-bold">Ordlista</h3>
              <ul className="space-y-1.5 text-xs text-muted-foreground">
                <li><span className="font-semibold text-foreground">1RM</span> – det tyngsta du kan lyfta en gång.</li>
                <li><span className="font-semibold text-foreground">Set</span> – en omgång repetitioner av en övning.</li>
                <li><span className="font-semibold text-foreground">Reps</span> – antal repetitioner i ett set.</li>
                <li><span className="font-semibold text-foreground">PR</span> – personligt rekord.</li>
                <li><span className="font-semibold text-foreground">Kcal</span> – kilokalorier, energin i maten du äter.</li>
                <li><span className="font-semibold text-foreground">Makros (P/F/K)</span> – protein, fett och kolhydrater, de tre energikällorna i mat.</li>
                <li><span className="font-semibold text-foreground">Protein (P)</span> – bygger och reparerar muskler, 4 kcal per gram.</li>
                <li><span className="font-semibold text-foreground">Fett (F)</span> – viktigt för hormoner och upptag av vitaminer, 9 kcal per gram.</li>
                <li><span className="font-semibold text-foreground">Kolhydrater (K)</span> – kroppens snabba bränsle, särskilt vid träning, 4 kcal per gram.</li>
                <li><span className="font-semibold text-foreground">TDEE</span> – ditt totala dagliga energibehov: vad kroppen förbränner en hel dag inklusive aktivitet. Knappen "Räkna ut" i Mål uppskattar ditt TDEE utifrån kön, ålder, längd, vikt och aktivitetsnivå.</li>
              </ul>
            </div>

            <Suspense fallback={<TabSkeleton />}>
              <HelpSection />
            </Suspense>
          </div>
        </DialogContent>
      </Dialog>

      {/* Header */}
      <header className="fixed top-0 left-0 right-0 z-50 border-b bg-background border-border/60" style={{ paddingTop: "var(--grim-header-safe-top, env(safe-area-inset-top, 0px))" }}>
        <div className="max-w-lg mx-auto px-4 py-1 flex items-center justify-between text-primary-foreground">
          <button onClick={() => setTab("workout")} className="flex items-center gap-2 cursor-pointer" aria-label="Grim – Din personliga träningspartner">
            <h1 className="text-2xl font-brand text-foreground">
              <span aria-hidden="true">Grim<span className="text-brand">.</span></span>
              <span className="sr-only">Grim – Din personliga träningspartner</span>
            </h1>
          </button>
          <div className="flex items-center gap-2 mx-[2px] px-[15px]">
            <button
              onClick={() => setShowHelpDialog(true)}
              className="flex items-center justify-center w-8 h-8 rounded-full bg-transparent hover:bg-primary/10 transition-colors"
              aria-label="Hjälp & tips"
              title="Hjälp & tips"
              data-tour="header-help"
            >
              <HelpCircle className="w-4 h-4 text-primary" />
            </button>
            <NotificationsBell userId={user.id} onViewAll={() => setTab("social")} onNavigate={(target) => setTab(target as Tab)} />
            {!isAppInstalled && (
              <button
                onClick={() => navigate("/install")}
                className="flex items-center justify-center w-8 h-8 rounded-full bg-transparent hover:bg-primary/10 transition-colors"
                aria-label="Installera appen"
                title="Installera appen"
              >
                <Download className="w-4 h-4 text-primary" />
              </button>
            )}
            <span className="text-sm font-semibold text-primary text-center font-sans">{nickname}</span>
          </div>
        </div>
      </header>

      {/* Content */}
      <Suspense fallback={<TabSkeleton />}>
      <main className={`max-w-lg mx-auto px-4 ${tab === "social" ? "pt-0" : "py-4"}`} style={{ paddingBottom: bottomNavOffset }}>
        <>
          {keep("home") && (<div hidden={tab !== "home"} className={tab === "home" ? "tab-transition-in" : undefined}>
            <PullToRefresh onRefresh={() => setRefreshKeys((k) => ({ ...k, home: k.home + 1 }))}>
              <HomeView key={`home-${refreshKeys.home}`} active={tab === "home"} userId={user.id} isHonorary={isHonorary} onNavigate={(t) => setTab(t as Tab)} />
            </PullToRefresh>
          </div>)}
          {keep("workout") && <div hidden={tab !== "workout"} className={tab === "workout" ? "tab-transition-in" : undefined}>
            <OnboardingTutorial />
            <WorkoutView key={adminViewUserId || user.id} active={tab === "workout"} userId={adminViewUserId || user.id} isAdmin={userRole === "admin"} isHonorary={isHonorary} onBack={adminViewUserId ? () => { setAdminViewUserId(null); setTab("calc"); } : undefined} />
          </div>}
          {tab === "social" &&
            <PullToRefresh onRefresh={() => setRefreshKeys((k) => ({ ...k, social: k.social + 1 }))}>
            <SocialView
              key={`social-${refreshKeys.social}`}
              userId={user.id}
              isAdmin={userRole === "admin"}
              isHonorary={isHonorary}
              friendActivities={friendActivities}
              unreadChats={unreadChats}
              onClearActivitiesForFriend={(nickname) => {
                setFriendActivities((prev) => {
                  const remaining = prev.filter((a) => a.nickname !== nickname);
                  const seenMap = readSeenFriendActivities();
                  seenMap[nickname] = new Date().toISOString();
                  writeSeenFriendActivities(seenMap);
                  return remaining;
                });
              }}
              initialFriendId={notificationFriendId} />
            </PullToRefresh>
            }
          
          {tab === "stats" && (
            weeklyReport ? (
              <WeeklyReportView
                userId={user.id}
                reportId={weeklyReport === "latest" ? null : weeklyReport}
                onClose={() => setWeeklyReport(null)}
              />
            ) : (
              <PullToRefresh onRefresh={() => setRefreshKeys((k) => ({ ...k, stats: k.stats + 1 }))}>
                {/* «Veckan i siffror» visas bara på Hem – här finns den djupare veckorapporten. */}
                <button
                  onClick={() => setWeeklyReport("latest")}
                  className="w-full mb-4 flex items-center justify-between gap-3 card-soft px-4 py-3 text-left active:scale-[0.99] transition-transform"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-lg">📊</span>
                    <span>
                      <span className="block text-sm font-bold text-foreground">Veckorapport</span>
                      <span className="block text-xs text-muted-foreground">Se veckans pass i detalj</span>
                    </span>
                  </span>
                  <span className="text-xs font-semibold text-primary">Öppna</span>
                </button>
                <WorkoutStats key={`stats-${refreshKeys.stats}`} userId={user.id} />
              </PullToRefresh>
            )
          )}

          {keep("nutrition") && <div hidden={tab !== "nutrition"} className={tab === "nutrition" ? "tab-transition-in" : undefined}><NutritionView active={tab === "nutrition"} userId={user.id} isHonorary={isHonorary} /></div>}
          {tab === "calc" &&
            <ToolsTab userId={user.id} isAdmin={userRole === "admin"} isHonorary={isHonorary} userRole={userRole} onLogout={handleLogout} onViewUserPlan={(targetUserId) => { setAdminViewUserId(targetUserId); setTab("workout"); }} onStartPlan={() => { localStorage.setItem("grim_start_plan_from_settings", "1"); setTab("workout"); }} />
          }
        </>
      </main>
      </Suspense>

      <TourPrompt userId={user.id} onNavigate={setTab} />
      <AiCoachWeeklyNotice userId={user.id} isHonorary={isHonorary} />

      {/* Notification toast at bottom */}
      {notification &&
      <div
        className="fixed left-1/2 -translate-x-1/2 z-[110] animate-fade-in"
        style={{ bottom: "var(--grim-bottom-nav-offset)" }}
      >
          <div className="bg-card border border-primary/40 rounded-lg px-4 py-3 flex items-center gap-3 max-w-sm">
            <div className="w-8 h-8 rounded-full bg-success/20 flex items-center justify-center flex-shrink-0">
              <Bell className="w-4 h-4 text-success" />
            </div>
            <div>
              <p className="text-sm font-semibold">{notification.nickname}</p>
              <p className="text-xs text-muted-foreground">
                Klarade {notification.day}, vecka {notification.week} 💪
              </p>
            </div>
          </div>
        </div>
      }

      {/* Grim support info – shown once for all users */}
      {!forceChangePassword && !recoveryEmailGate.open && <GrimInfoDialog />}



      {/* Change password modal */}
      {showChangePassword &&
      <ChangePassword
        forced={forceChangePassword}
        onClose={() => {
          if (!forceChangePassword) {
            setShowChangePassword(false);
          }
        }}
        onChanged={() => {
          setForceChangePassword(false);
          setShowChangePassword(false);
        }} />

      }

      {/* Required recovery e-mail (after any forced password change) */}
      {showRequiredEmail && user &&
      <RequiredEmailPrompt
        userId={user.id}
        onSaved={() => recoveryEmailGate.markSaved()}
        onLater={() => recoveryEmailGate.snooze()} />
      }

      {/* AI Chat Button - temporarily disabled */}
      {/* <AIChatButton
                  userId={user.id}
                  onActionsExecuted={() => undefined} /> */}


      {/* Mini Timer above footer */}
      <MiniTimer />
      {user?.id && <Suspense fallback={null}>
        <HealthWorkoutPrompt key={`health-${user.id}`} userId={user.id} />
        <HealthWorkoutSharing key={`health-share-${user.id}`} userId={user.id} nickname={nickname} />
      </Suspense>}
      {user?.id && <WorkoutCheerListener userId={user.id} />}

      {/* Bottom tab bar */}
      <nav
        className="fixed left-0 right-0 bottom-0 bg-card border-t border-border/60 z-50"
        style={{
          // Anchor to the visual viewport bottom so the bar never drifts up
          // while the mobile URL bar collapses/expands during scroll.
          bottom: NAV_BOTTOM,
          paddingBottom: "var(--grim-bottom-safe, env(safe-area-inset-bottom, 0px))",
          transform: "translate3d(0,0,0)",
          WebkitTransform: "translate3d(0,0,0)",
          willChange: "transform",
        }}
      >

        {timerRunning && (
          <div
            className="absolute -top-1 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 px-2 py-0.5 bg-primary text-primary-foreground text-[9px] font-bold uppercase tracking-wider"
            aria-label="Timer aktiv"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-primary-foreground animate-pulse" />
            Timer
          </div>
        )}
        <div className="max-w-lg mx-auto flex">
          {tabs.map(({ key, icon: Icon, label, badge }) =>
          <button
            key={key}
            data-tour={`tab-${key}`}
            onClick={async () => {
              setBouncingTab(key);
              window.setTimeout(() => setBouncingTab((c) => c === key ? null : c), 400);
              hapticLight();
              setTab(key);
              if (key === "social" && unreadAnnouncements > 0) {
                const { data: latestAnn } = await supabase.
                from("announcements").
                select("created_at").
                order("created_at", { ascending: false }).
                limit(1).
                maybeSingle();
                localStorage.setItem("gymberget_last_read_announcements", latestAnn?.created_at || new Date().toISOString());
                setUnreadAnnouncements(0);
              }
              if (key === "calc" && userRole === "admin") {
                const { data: latestSug } = await supabase.
                from("suggestions").
                select("created_at").
                order("created_at", { ascending: false }).
                limit(1).
                maybeSingle();
                localStorage.setItem("grim_last_read_suggestions", latestSug?.created_at || new Date().toISOString());
              }
            }}
            className={`flex-1 min-w-0 flex flex-col items-center gap-1 pt-2 pb-2 text-xs relative transition-colors duration-300 ease-out ${
            tab === key ?
            "text-foreground" :
            "text-muted-foreground hover:text-foreground"}`
            }>

              <div className={`relative flex items-center justify-center h-8 w-12 sm:w-14 rounded-full transition-all duration-300 ease-out ${
              tab === key ? "bg-brand/15 text-brand" : "bg-transparent"} ${
              bouncingTab === key ? "tab-bounce" : ""}`
              }>
                <Icon className="w-5 h-5" />
                {badge &&
              <span className="absolute top-0 right-2 w-4 h-4 bg-destructive text-destructive-foreground text-[10px] font-bold flex items-center justify-center [border-radius:9999px!important]">
                    {badge > 9 ? "9+" : badge}
                  </span>
              }
              </div>
              <span className="font-medium leading-none text-[11px] truncate max-w-full">{label}</span>
              {/* Distans som behåller flikradens höjd – aktiv flik markeras bara av guldpillen */}
              <span aria-hidden="true" className="h-1 w-1" />
            </button>
          )}
        </div>
      </nav>
    </div>);

};

export default Index;