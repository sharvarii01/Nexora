"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, LogOut, Moon, Search, Sun, Zap } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/contexts/ThemeContext";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { NAV_GROUPS } from "./navigation";
import { cn } from "@/lib/utils";

export function AppSidebar({ onOpenCommand }: { onOpenCommand: () => void }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const pathname = usePathname();
  const { state, isMobile, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className={cn("pt-4 pb-2", collapsed ? "items-center px-2" : "px-4")}>
        <Link
          href="/dashboard"
          onClick={() => isMobile && setOpenMobile(false)}
          className={cn("flex items-center gap-2.5 min-w-0", collapsed && "justify-center")}
        >
          <div
            className="size-8 shrink-0 rounded-xl flex items-center justify-center shadow-lg shadow-purple-500/25"
            style={{ background: "var(--gradient-primary)" }}
          >
            <Zap className="size-4 text-white" />
          </div>
          {!collapsed && (
            <div className="flex flex-col min-w-0">
              <span className="font-bold text-lg gradient-text leading-none">Nexora</span>
              <span className="text-[9px] font-medium truncate mt-0.5 text-muted-foreground">
                AI Placement Platform
              </span>
            </div>
          )}
        </Link>

        {/* Command menu quick button */}
        {collapsed ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={onOpenCommand}
                className="mt-2 size-10 rounded-xl border border-border bg-[var(--bg-input)] flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors cursor-pointer"
                aria-label="Open command menu"
              >
                <Search className="size-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">Search (Ctrl+K)</TooltipContent>
          </Tooltip>
        ) : (
          <button
            type="button"
            onClick={onOpenCommand}
            className="mt-3 flex h-9 w-full items-center gap-2 rounded-xl border border-border bg-[var(--bg-input)] px-3 text-xs text-muted-foreground transition-colors hover:border-primary/35 hover:text-foreground cursor-pointer"
          >
            <Search className="size-3.5 shrink-0" />
            <span className="flex-1 text-left truncate">Quick search...</span>
            <kbd className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground">
              ⌘K
            </kbd>
          </button>
        )}
      </SidebarHeader>

      <SidebarContent>
        {NAV_GROUPS.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => {
                  const active =
                    item.href === "/dashboard"
                      ? pathname === "/dashboard"
                      : pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <SidebarMenuItem key={item.href}>
                      <SidebarMenuButton asChild isActive={active} tooltip={item.label}>
                        <Link
                          href={item.href}
                          onClick={() => isMobile && setOpenMobile(false)}
                        >
                          <item.icon className="size-4 shrink-0" />
                          {!collapsed && (
                            <>
                              <span className="truncate flex-1">{item.label}</span>
                              {item.badge && !active && (
                                <Badge
                                  variant="secondary"
                                  className="px-1.5 py-0 text-[10px] font-semibold"
                                >
                                  {item.badge}
                                </Badge>
                              )}
                              {active && <ChevronRight className="size-3.5 ml-auto shrink-0" />}
                            </>
                          )}
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className={cn(collapsed ? "items-center px-2" : "px-3")}>
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-xl bg-muted/60 p-2",
            collapsed && "justify-center p-1.5"
          )}
        >
          <Avatar className="size-8">
            <AvatarFallback>{user?.name?.[0]?.toUpperCase() || "U"}</AvatarFallback>
          </Avatar>
          {!collapsed && (
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold truncate text-foreground">
                {user?.name || "Student"}
              </p>
              <p className="text-[11px] truncate text-muted-foreground">
                {user?.points || 0} pts • {user?.streak || 0}d streak
              </p>
            </div>
          )}
        </div>

        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={toggleTheme}
                className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer"
                aria-label="Toggle theme"
              >
                {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </button>
            </TooltipTrigger>
            <TooltipContent side={collapsed ? "right" : "top"}>
              {theme === "dark" ? "Light mode" : "Dark mode"}
            </TooltipContent>
          </Tooltip>

          {collapsed ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={logout}
                  className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                  aria-label="Logout"
                >
                  <LogOut className="size-4" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="right">Logout</TooltipContent>
            </Tooltip>
          ) : (
            <button
              type="button"
              onClick={logout}
              className="flex flex-1 h-9 items-center gap-2 rounded-xl px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer"
            >
              <LogOut className="size-3.5" />
              <span>Logout</span>
            </button>
          )}
        </div>
      </SidebarFooter>
    </Sidebar>
  );
}
