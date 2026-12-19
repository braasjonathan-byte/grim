import { useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { fetchOwnCompletions } from "@/lib/workoutCompletionsCache";

const SNAPSHOT_KEY = "grim_data_snapshots";
const MAX_SNAPSHOTS = 7;

export interface DataSnapshot {
  id: string;
  userId?: string;
  timestamp: string;
  label: string;
  data: {
    workout_plans: any[];
    workout_completions: any[];
    profile: any;
    pr_stars: any[];
    pr_goals: any[];
    custom_exercises: any[];
  };
}

function getSnapshots(): DataSnapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSnapshots(snapshots: DataSnapshot[]) {
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(snapshots));
  } catch {
    // localStorage full – remove oldest and retry
    const trimmed = snapshots.slice(-MAX_SNAPSHOTS + 1);
    try { localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(trimmed)); } catch { /* give up */ }
  }
}

function todayKey() {
  return new Date().toISOString().split("T")[0];
}

function snapshotId(userId: string, day = todayKey()) {
  return `${userId}:${day}`;
}

function belongsToUser(snapshot: DataSnapshot, userId: string) {
  if (snapshot.userId) return snapshot.userId === userId;
  // Äldre ögonblicksbilder saknade användar-id. Visa dem bara om id:t är dagens
  // datum (samma enhet, samma inloggade användare som tog dem).
  return snapshot.id === todayKey() || snapshot.id.startsWith(`${userId}:`);
}

async function fetchSnapshotData(userId: string) {
  // Only fetch the two most critical tables for backup purposes
  // Profile, plans, and completions are the core data worth snapshotting
  const [plans, completions, profile] = await Promise.all([
    supabase.from("workout_plans").select("*").eq("user_id", userId),
    fetchOwnCompletions(userId),
    supabase.from("profiles").select("*").eq("user_id", userId).single(),
  ]);

  return {
    workout_plans: plans.data || [],
    workout_completions: completions.data || [],
    profile: profile.data || null,
    pr_stars: [],
    pr_goals: [],
    custom_exercises: [],
  };
}

export function getSnapshotSummaries(userId?: string | null): { id: string; timestamp: string; label: string }[] {
  const all = getSnapshots();
  const scoped = userId ? all.filter((s) => belongsToUser(s, userId)) : all;
  return scoped.map(s => ({ id: s.id, timestamp: s.timestamp, label: s.label }));
}

export function getSnapshotById(id: string, userId?: string | null): DataSnapshot | undefined {
  const found = getSnapshots().find(s => s.id === id);
  if (!found) return undefined;
  if (userId && !belongsToUser(found, userId)) return undefined;
  return found;
}

export function useDataSnapshots(userId: string | null) {
  const takeSnapshot = useCallback(async () => {
    if (!userId) return;

    const existing = getSnapshots();
    const today = todayKey();
    const id = snapshotId(userId, today);

    // Bara en ögonblicksbild per användare och dag
    if (existing.some(s => s.id === id || (s.userId === userId && s.id === today))) return;

    const data = await fetchSnapshotData(userId);
    const now = new Date();
    const snapshot: DataSnapshot = {
      id,
      userId,
      timestamp: now.toISOString(),
      label: now.toLocaleDateString("sv-SE", { weekday: "long", day: "numeric", month: "long" }),
      data,
    };

    const others = existing.filter((s) => s.userId && s.userId !== userId);
    const mine = [...existing.filter((s) => belongsToUser(s, userId) && s.id !== id), snapshot].slice(-MAX_SNAPSHOTS);
    saveSnapshots([...others, ...mine]);
    console.log("[Grim] Daily snapshot saved:", id);
  }, [userId]);

  // Take snapshot on mount (once per day)
  useEffect(() => {
    if (!userId) return;
    takeSnapshot();
  }, [userId, takeSnapshot]);

  return { takeSnapshot, getSnapshots, getSnapshotById };
}
