"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Search, Sun, Moon, Zap } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "@/components/dashboard/app-sidebar";
import { CommandMenu } from "@/components/dashboard/command-menu";
import { ALL_NAV_ITEMS } from "@/components/dashboard/navigation";

function DashboardShell({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const [commandOpen, setCommandOpen] = useState(false);

  useEffect(() => {
    if (!loading && !user) router.push("/login");
  }, [user, loading, router]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div
            className="size-11 rounded-2xl flex items-center justify-center animate-pulse shadow-lg shadow-purple-500/25"
            style={{ background: "var(--gradient-primary)" }}
          >
            <Zap className="size-5 text-white" />
          </div>
          <p className="text-sm font-medium text-muted-foreground">Loading Nexora...</p>
        </div>
      </div>
    );
  }

  if (!user) return null;

  const currentNav = ALL_NAV_ITEMS.find((item) =>
    item.href === "/dashboard"
      ? pathname === "/dashboard"
      : pathname === item.href || pathname.startsWith(`${item.href}/`)
  );

  return (
    <SidebarProvider>
      <AppSidebar onOpenCommand={() => setCommandOpen(true)} />
      <CommandMenu open={commandOpen} onOpenChange={setCommandOpen} />

      <SidebarInset>
        {/* Top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-card/75 px-4 md:px-6 backdrop-blur-xl">
          <SidebarTrigger />
          <div className="h-4 w-px bg-border" />
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-semibold truncate text-foreground">
              {currentNav?.label || "Nexora"}
            </span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setCommandOpen(true)}
              className="hidden sm:inline-flex gap-2 rounded-xl text-muted-foreground bg-[var(--bg-input)] border-border h-8"
            >
              <Search className="size-3.5" />
              <span className="text-xs">Search...</span>
              <kbd className="ml-1 rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px]">
                Ctrl K
              </kbd>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setCommandOpen(true)}
              className="sm:hidden size-8 rounded-lg text-muted-foreground"
              aria-label="Open search"
            >
              <Search className="size-4" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={toggleTheme}
              className="size-8 rounded-lg text-muted-foreground"
              aria-label="Toggle theme"
            >
              {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
            </Button>
          </div>
        </header>

        <div className="flex-1 w-full p-5 md:p-7">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
