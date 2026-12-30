import {
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import {
  getHabits,
  getCompletions,
  saveHabit,
  saveCompletion,
  deleteCompletion,
  deleteHabit,
  claimGuestData,
} from "../db/database";
import { HabitsContext } from "./HabitsContext";
import { getTodayDate } from "../utils/dates";
import {
  processSyncQueue,
  isSyncActive,
  syncFromCloud,
  isCloudSyncActive,
} from "../services/syncEngine";
import { useAuth } from "../hooks/useAuth";

export function HabitsProvider({ children }) {
  const [habits, setHabits] = useState([]);
  const [completions, setCompletions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const inFlightKeys = useRef(new Set());
  const syncTriggeredRef = useRef(false);

  const { user, isLoading: isAuthLoading } = useAuth();

  const refreshData = useCallback(async (userId) => {
    try {
      const [storedHabits, storedCompletions] = await Promise.all([
        getHabits(userId),
        getCompletions(userId),
      ]);

      setHabits(storedHabits);
      setCompletions(storedCompletions);
    } catch (error) {
      console.error("Failed to load habit data:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthLoading) return;

    // Guest data is stored locally with a null userId. Always load that
    // local data when no account is signed in instead of clearing the UI.
    // getHabits/getCompletions filter for anonymous records when userId is null.
    let cancelled = false;
    setIsLoading(true);

    const loadUserData = async () => {
      try {
        if (user) {
          await claimGuestData(user.id);
        }
        if (!cancelled) {
          await refreshData(user?.id || null);
        }
      } catch (error) {
        console.error("Failed to prepare habit data:", error);
        if (!cancelled) {
          await refreshData(user?.id || null);
        }
      }
    };

    if (!user) syncTriggeredRef.current = false;
    loadUserData();

    return () => {
      cancelled = true;
    };
  }, [user, isAuthLoading, refreshData]);

  useEffect(() => {
    if (isAuthLoading) return;
    if (!user) {
      syncTriggeredRef.current = false;
      return;
    }

    if (syncTriggeredRef.current) return;
    syncTriggeredRef.current = true;

    const timer = setTimeout(async () => {
      try {
        if (!isCloudSyncActive()) {
          await syncFromCloud();
          await refreshData(user.id);
        }

        if (!isSyncActive()) {
          await processSyncQueue();
        }
      } catch (error) {
        console.error("Initial sync failed:", error);
      }
    }, 1000);

    return () => clearTimeout(timer);
  }, [user, isAuthLoading, refreshData]);

  useEffect(() => {
    if (!user || isAuthLoading) return;

    const interval = setInterval(async () => {
      try {
        if (!isCloudSyncActive()) {
          await syncFromCloud();
          await refreshData(user.id);
        }

        if (!isSyncActive()) {
          await processSyncQueue();
        }
      } catch (error) {
        console.error("Periodic sync failed:", error);
      }
    }, 30000);

    return () => clearInterval(interval);
  }, [user, isAuthLoading, refreshData]);

  const addHabit = useCallback(async (habitData) => {
    const now = new Date().toISOString();
    const habit = {
      id: Date.now() * 1000 + Math.floor(Math.random() * 1000),
      cloudId: null,
      userId: user?.id || null,
      ...habitData,
      active: true,
      createdAt: habitData.createdAt || getTodayDate(),
      updatedAt: now,
      deletedAt: null,
    };

    const syncOperation = user ? {
      id: crypto.randomUUID(),
      type: "create_habit",
      entityType: "habit",
      entityId: String(habit.id),
      userId: user.id,
      payload: habit,
      createdAt: now,
      attempts: 0,
    } : null;

    try {
      await saveHabit(habit, syncOperation);
      setHabits((items) => [...items, habit]);
    } catch (error) {
      console.error("Failed to save new habit:", error);
      throw error;
    }
  }, [user]);

  const updateHabit = useCallback(async (habitData) => {
    const now = new Date().toISOString();
    const localHabits = await getHabits(user?.id);
    const existingHabit = localHabits.find((h) => String(h.id) === String(habitData.id));
    if (!existingHabit) return;

    const updated = {
      ...existingHabit,
      ...habitData,
      cloudId: existingHabit.cloudId,
      updatedAt: now,
    };

    const syncOperation = user ? {
      id: crypto.randomUUID(),
      type: "update_habit",
      entityType: "habit",
      entityId: String(updated.id),
      userId: user.id,
      payload: updated,
      createdAt: now,
      attempts: 0,
    } : null;

    try {
      await saveHabit(updated, syncOperation);
      setHabits((items) => items.map((habit) =>
        String(habit.id) === String(updated.id) ? updated : habit
      ));
    } catch (error) {
      console.error("Failed to save edited habit:", error);
      throw error;
    }
  }, [user]);

  const toggleCompletion = useCallback(async (habitId, date) => {
    const completionId = `${habitId}-${date}`;
    if (inFlightKeys.current.has(completionId)) return;
    inFlightKeys.current.add(completionId);

    const now = new Date().toISOString();
    const completion = {
      id: completionId,
      habitId,
      date,
      completed: true,
      updatedAt: now,
      userId: user?.id || null,
    };
    const wasCompleted = completions.some((item) => item.id === completionId);
    const syncOperation = user ? {
      id: crypto.randomUUID(),
      type: wasCompleted ? "delete_completion" : "create_completion",
      entityType: "completion",
      entityId: completionId,
      userId: user.id,
      payload: wasCompleted ? { habitId, date } : completion,
      createdAt: now,
      attempts: 0,
    } : null;

    try {
      if (wasCompleted) {
        await deleteCompletion(habitId, date, syncOperation);
        setCompletions((items) => items.filter((item) => item.id !== completionId));
      } else {
        await saveCompletion(completion, syncOperation);
        setCompletions((items) => [...items.filter((item) => item.id !== completionId), completion]);
      }
    } catch (error) {
      console.error("Failed to save completion:", error);
    } finally {
      inFlightKeys.current.delete(completionId);
    }
  }, [completions, user]);

  const deleteHabitPermanent = useCallback(async (habitId) => {
    const previousHabits = habits;
    const previousCompletions = completions;
    const now = new Date().toISOString();

    const habitToDelete = habits.find((habit) => habit.id === habitId);
    const completionsToDelete = completions.filter(
      (completion) => completion.habitId === habitId,
    );

    setHabits((items) => items.filter((item) => item.id !== habitId));
    setCompletions((items) =>
      items.filter((item) => String(item.habitId) !== String(habitId)),
    );

    try {
      const syncOperation = user
        ? {
            id: crypto.randomUUID(),
            type: "delete_habit",
            entityType: "habit",
            entityId: String(habitId),
            userId: user.id,
            payload: {
              habit: habitToDelete,
              completions: completionsToDelete,
              deletedAt: now,
            },
            createdAt: now,
            attempts: 0,
          }
        : null;

      // Keep the local deletion and its pending cloud operation in one
      // IndexedDB transaction so a reload cannot lose the delete intent.
      await deleteHabit(habitId, syncOperation);
    } catch (error) {
      setHabits(previousHabits);
      setCompletions(previousCompletions);
      console.error("Failed to delete habit:", error);
    }
  }, [habits, completions, user]);

  const triggerSync = useCallback(async () => {
    if (!user || isSyncActive()) return;

    try {
      await processSyncQueue();
    } catch (error) {
      console.error("Manual sync failed:", error);
    }
  }, [user]);

  const value = {
    habits,
    completions,
    isLoading,
    addHabit,
    updateHabit,
    toggleCompletion,
    deleteHabit: deleteHabitPermanent,
    refreshData,
    triggerSync,
  };

  return (
    <HabitsContext.Provider value={value}>
      {children}
    </HabitsContext.Provider>
  );
}
