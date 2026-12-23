"use client";

import * as React from "react";
import { Award, Crown, Flame, Medal, Trophy } from "lucide-react";
import api from "@/lib/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState, ErrorState, LoadingState } from "@/components/shared/page-states";
import { cn } from "@/lib/utils";

interface LeaderboardEntry {
  rank: number;
  _id: string;
  name: string;
  avatar: string;
  points: number;
  allTimePoints: number;
  streak: number;
  targetRole: string;
  college: string;
  placementStatus: string;
  badges: string[];
  isCurrentUser: boolean;
}

export default function LeaderboardPage() {
  const [period, setPeriod] = React.useState<"weekly" | "monthly" | "all">("weekly");
  const [college, setCollege] = React.useState("All");
  const [colleges, setColleges] = React.useState<string[]>([]);
  const [entries, setEntries] = React.useState<LeaderboardEntry[]>([]);
  const [currentUser, setCurrentUser] = React.useState<LeaderboardEntry | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState("");

  const fetchBoard = React.useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await api.get("/leaderboard", {
        params: { period, college: college !== "All" ? college : undefined },
      });
      setEntries(data.leaderboard || []);
      setCurrentUser(data.currentUserRank || null);
      setColleges(data.colleges || []);
    } catch {
      setError("Could not load leaderboard rankings.");
    } finally {
      setLoading(false);
    }
  }, [period, college]);

  React.useEffect(() => {
    fetchBoard();
  }, [fetchBoard]);

  const rankIcon = (rank: number) => {
    if (rank === 1) return <Crown className="size-4 text-yellow-500" />;
    if (rank === 2) return <Medal className="size-4 text-slate-400" />;
    if (rank === 3) return <Medal className="size-4 text-amber-600" />;
    return <span className="text-xs font-bold text-muted-foreground">#{rank}</span>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Leaderboard</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Server-computed points, badges, and peer rankings by period and college
          </p>
        </div>

        <Select value={college} onValueChange={setCollege}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="Filter by college" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="All">All Colleges</SelectItem>
            {colleges.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Period Tabs */}
      <Tabs value={period} onValueChange={(v) => setPeriod(v as "weekly" | "monthly" | "all")}>
        <TabsList>
          <TabsTrigger value="weekly">Weekly</TabsTrigger>
          <TabsTrigger value="monthly">Monthly</TabsTrigger>
          <TabsTrigger value="all">All-Time</TabsTrigger>
        </TabsList>
      </Tabs>

      {/* Current User Highlight */}
      {currentUser && (
        <Card className="border-primary/35 bg-primary/5 py-5">
          <CardContent className="flex flex-wrap items-center gap-4">
            <Avatar className="size-12">
              <AvatarFallback className="text-base">
                {currentUser.name?.[0]?.toUpperCase() || "U"}
              </AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-[180px]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                Your Rank ({period === "all" ? "All-Time" : period})
              </p>
              <p className="text-base font-bold">{currentUser.name}</p>
              <p className="text-xs text-muted-foreground">
                {currentUser.targetRole || "Placement candidate"}
                {currentUser.college ? ` • ${currentUser.college}` : ""}
              </p>
              {currentUser.badges?.length > 0 && (
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {currentUser.badges.map((b) => (
                    <Badge key={b} variant="secondary" className="text-[10px]">
                      <Award className="size-3" /> {b}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
            <div className="text-right">
              <p className="text-3xl font-black gradient-text">#{currentUser.rank}</p>
              <p className="text-xs font-medium text-muted-foreground">
                {currentUser.points} pts • {currentUser.streak}d streak
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Table */}
      <Card className="p-0 overflow-hidden">
        <CardHeader className="border-b border-border py-4 px-5">
          <CardTitle className="text-sm flex items-center gap-2">
            <Trophy className="size-4 text-primary" />
            Rankings ({entries.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {loading ? (
            <div className="p-5">
              <LoadingState rows={5} className="border-0 bg-transparent p-0" />
            </div>
          ) : error ? (
            <div className="p-5">
              <ErrorState title="Leaderboard error" message={error} onRetry={fetchBoard} />
            </div>
          ) : entries.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={Trophy}
                title="No rankings yet"
                description="Complete tasks, study chats, mock interviews, or coding problems to appear on the leaderboard."
              />
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-16">Rank</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead className="hidden md:table-cell">College</TableHead>
                  <TableHead className="hidden lg:table-cell">Badges</TableHead>
                  <TableHead className="text-right">Streak</TableHead>
                  <TableHead className="text-right">Points</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow
                    key={entry._id}
                    className={cn(entry.isCurrentUser && "bg-primary/10 hover:bg-primary/15")}
                  >
                    <TableCell>
                      <div className="flex items-center justify-center w-8">
                        {rankIcon(entry.rank)}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2.5">
                        <Avatar className="size-8">
                          <AvatarFallback>{entry.name?.[0]?.toUpperCase() || "U"}</AvatarFallback>
                        </Avatar>
                        <div>
                          <p className="text-sm font-semibold">
                            {entry.name}{" "}
                            {entry.isCurrentUser && (
                              <span className="text-xs font-medium text-primary">(you)</span>
                            )}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {entry.targetRole || "Student"}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="hidden md:table-cell text-xs text-muted-foreground">
                      {entry.college || "—"}
                    </TableCell>
                    <TableCell className="hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {entry.badges?.slice(0, 3).map((b) => (
                          <Badge key={b} variant="outline" className="text-[10px]">
                            {b}
                          </Badge>
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-600 dark:text-amber-400">
                        <Flame className="size-3.5" /> {entry.streak}d
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-bold text-sm">
                      {entry.points}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
