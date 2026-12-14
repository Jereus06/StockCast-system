import { Link, useRouterState } from "@tanstack/react-router";
import {
  BookOpen,
  CircleHelp,
  ClipboardCheck,
  FileText,
  LayoutDashboard,
  LineChart,
  LogOut,
  PackagePlus,
  Plus,
  Store,
  Warehouse,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { AmbientBackground } from "@/components/ambient-background";
import { BrandLogo } from "@/components/brand-logo";
import { ApiForecastProvider, ForecastProvider } from "@/components/forecast-context";
import { RecordSaleDialog } from "@/components/record-sale-dialog";
import { NotificationBell } from "@/components/notification-bell";
import { Button } from "@/components/ui/button";
import {
  attachCachePersist,
  peekPipeline,
  peekStalePipeline,
  runServeCached,
} from "@/lib/forecast/cache";
import { requestBackgroundTrain } from "@/lib/forecast/job";
import { localForecastCache } from "@/lib/forecast/persist";
import { AS_OF } from "@/lib/data/seed";
import { formatLong, todayISO } from "@/lib/dates";
import { useAppStore } from "@/lib/store";
import type { PipelineResult } from "@/lib/types";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/restock", label: "Restock", icon: PackagePlus },
  { to: "/forecasts", label: "Forecasts", icon: LineChart },
  { to: "/sales-report", label: "Sales report", icon: FileText },
  { to: "/inventory", label: "Inventory", icon: Warehouse },
  { to: "/data-quality", label: "Check sales records", icon: ClipboardCheck },
  { to: "/methodology", label: "Help & feedback", icon: BookOpen },
] as const;

export function AppShell({ children }: { children: ReactNode }) {
  const mode = useAppStore((s) => s.dataMode);
  if (mode === "api")
    return (
      <ApiForecastProvider>
        <ShellLayout>{children}</ShellLayout>
      </ApiForecastProvider>
    );
  return <BrowserForecastShell>{children}</BrowserForecastShell>;
}

function BrowserForecastShell({ children }: { children: ReactNode }) {
  const [initial, setInitial] = useState<PipelineResult | null>(null);

  useEffect(() => {
    attachCachePersist(localForecastCache);
    let cancelled = false;
    let fitted = false;
    const timers: number[] = [];

    const fit = () => {
      if (cancelled || fitted) return;
      fitted = true;
      const state = useAppStore.getState();
      const cached =
        peekPipeline(state.products, state.sales, state.settings) ?? peekStalePipeline();
      if (cached) {
        setInitial(cached);
        requestBackgroundTrain();
        return;
      }
      void runServeCached(state.products, state.sales, state.settings).then((result) => {
        if (!cancelled) setInitial(result);
        requestBackgroundTrain();
      });
    };

    const persistApi = useAppStore.persist;
    if (persistApi.hasHydrated()) {
      timers.push(window.setTimeout(fit, 0));
    } else {
      const unsub = persistApi.onFinishHydration(() => {
        timers.push(window.setTimeout(fit, 0));
      });
      timers.push(window.setTimeout(fit, 350));
      return () => {
        cancelled = true;
        unsub();
        timers.forEach((id) => window.clearTimeout(id));
      };
    }

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  if (!initial) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6 text-fg">
        <BrandLogo />
        <p className="mt-2 max-w-sm text-center text-sm text-muted">
          Loading demonstration forecasts
        </p>
        <div className="splash-bar mt-6" />
      </div>
    );
  }

  return (
    <ForecastProvider initialResult={initial}>
      <ShellLayout>{children}</ShellLayout>
    </ForecastProvider>
  );
}

function ShellLayout({ children }: { children: ReactNode }) {
  const mode = useAppStore((s) => s.dataMode);
  return (
    <div className="app-shell relative isolate min-h-dvh text-fg">
      <AmbientBackground />
      <div className="app-shell-grid relative z-10 lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <aside className="app-sidebar hidden h-dvh min-w-0 flex-col lg:sticky lg:top-0 lg:flex lg:self-start lg:overflow-y-auto">
          <div className="px-5 pt-7 pb-6">
            <Link to="/" className="app-brand-link rounded-xl" aria-label="StockCast home">
              <BrandLogo />
            </Link>
          </div>
          <SidebarStore />
          <p className="px-6 pt-7 pb-3 text-[10px] font-semibold tracking-[0.16em] text-muted uppercase">
            Store tools
          </p>
          <nav aria-label="Main navigation" className="flex flex-1 flex-col gap-1.5 px-3 pb-6">
            {NAV.map((item) => (
              <NavLink key={item.to} {...item} />
            ))}
          </nav>
        </aside>

        <div className="app-shell-content flex min-h-dvh min-w-0 flex-col pb-20 lg:pb-0">
          <header className="app-header sticky top-0 z-30 flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:flex-nowrap lg:px-8">
            <div className="min-w-0 lg:hidden">
              <Link to="/" className="app-brand-link rounded-xl" aria-label="StockCast home">
                <BrandLogo compact tagline={false} />
              </Link>
            </div>
            <p className="hidden text-sm font-medium text-muted lg:block">
              {formatLong(mode === "api" ? todayISO() : AS_OF)}
            </p>
            <div className="app-header-actions flex max-w-full flex-wrap items-center justify-end gap-1.5 sm:gap-2">
              <NotificationBell />
              <Button size="sm" variant="outline" className="h-11" asChild>
                <Link
                  to="/methodology"
                  search={{ tab: "guide" }}
                  aria-label="Open user guide"
                  title="User guide"
                >
                  <CircleHelp className="size-4" aria-hidden="true" />
                  <span className="hidden sm:inline">User guide</span>
                </Link>
              </Button>
              {mode === "api" && <SignOutButton />}
              <RecordSaleDialog
                trigger={
                  <Button size="sm" className="h-11" aria-label="Record sale">
                    <Plus className="size-4" aria-hidden="true" />
                    <span className="sm:hidden">Sale</span>
                    <span className="hidden sm:inline">Record sale</span>
                  </Button>
                }
              />
            </div>
          </header>
          <main className="app-main relative z-0 mx-auto w-full min-w-0 flex-1 px-4 py-6 lg:px-8 lg:py-8">
            {children}
          </main>
        </div>
      </div>

      <nav
        aria-label="Mobile navigation"
        className="app-mobile-nav fixed inset-x-0 bottom-0 z-40 lg:hidden"
      >
        <ul className="grid grid-cols-7">
          {NAV.map((item) => (
            <li key={item.to}>
              <MobileNavLink {...item} />
            </li>
          ))}
        </ul>
      </nav>
      <Toaster className="app-toaster" position="top-center" richColors />
    </div>
  );
}

function SidebarStore() {
  const storeName = useAppStore((s) => s.settings.storeName);
  const mode = useAppStore((s) => s.dataMode);
  const origin = useAppStore((s) => s.dataOrigin);
  const location = useAppStore((s) => s.settings.storeLocation);
  return (
    <div className="app-store-card mx-4 flex items-start gap-3 rounded-xl px-3 py-3.5">
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-primary"
        aria-hidden="true"
      >
        <Store className="size-[18px]" strokeWidth={1.7} />
      </span>
      <div className="min-w-0">
        <p className="text-sm font-semibold break-words">{storeName}</p>
        {location && <p className="mt-0.5 text-xs text-muted break-words">{location}</p>}
        {(mode === "browser-demo" || origin === "demo") && (
          <p className="mt-2 text-xs text-muted">Demo store · Test records</p>
        )}
      </div>
    </div>
  );
}

function NavLink({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = pathname === to;
  return (
    <Link
      to={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "app-nav-link flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium transition-colors",
        active ? "text-primary" : "text-muted hover:text-fg",
      )}
    >
      <span
        className="app-nav-icon flex size-8 shrink-0 items-center justify-center rounded-lg"
        aria-hidden="true"
      >
        <Icon className="size-[18px]" strokeWidth={1.8} />
      </span>
      {label}
    </Link>
  );
}

function MobileNavLink({
  to,
  label,
  icon: Icon,
}: {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
}) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const active = pathname === to;
  return (
    <Link
      to={to}
      aria-label={label}
      aria-current={active ? "page" : undefined}
      className={cn(
        "app-mobile-nav-link flex h-16 min-w-0 flex-col items-center justify-center gap-1 text-[10px] font-medium sm:text-[11px]",
        active ? "text-primary" : "text-muted",
      )}
    >
      <span
        className="app-mobile-nav-icon flex h-7 w-10 items-center justify-center rounded-lg"
        aria-hidden="true"
      >
        <Icon className="size-[19px]" strokeWidth={1.8} />
      </span>
      <span>
        {to === "/sales-report"
          ? "Sales"
          : to === "/data-quality"
            ? "Check sales"
            : to === "/methodology"
              ? "Help"
              : label}
      </span>
    </Link>
  );
}

function SignOutButton() {
  const signOut = useAppStore((s) => s.signOut);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);

  async function submit() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    setError("");
    try {
      await signOut();
    } catch (failure) {
      setError(
        failure instanceof Error && failure.message
          ? `Could not sign out. ${failure.message} Try again.`
          : "Could not sign out. Check your connection and try again.",
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-11"
        disabled={busy}
        aria-busy={busy}
        aria-label={busy ? "Signing out" : "Sign out"}
        title={busy ? "Signing out" : "Sign out"}
        onClick={() => void submit()}
      >
        <LogOut aria-hidden="true" />
        <span className="hidden sm:inline">{busy ? "Signing out…" : "Sign out"}</span>
      </Button>
      {error && (
        <p role="alert" className="max-w-64 text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
