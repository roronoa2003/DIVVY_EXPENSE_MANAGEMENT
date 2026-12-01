'use client';

import { useRef, useState, useEffect, useCallback } from 'react';

import { api, post } from 'src/divvy/api';
import { useDivvy } from 'src/divvy/store';

import type { DigestSettings, ReminderNote, RemindersOverview } from 'src/divvy/types';

// ----------------------------------------------------------------------

const SAVE_DELAY = 700; // ms of quiet before a typed note is saved

/** Loads the pinboard data and saves edits (optimistic UI, debounced autosave per note). */
export function useReminders() {
  const { notify } = useDivvy();
  const [data, setData] = useState<RemindersOverview | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState<Record<number, number>>({}); // group id -> time of last successful save
  const pending = useRef<Record<number, { patch: Partial<ReminderNote>; timer: ReturnType<typeof setTimeout> }>>({});

  const load = useCallback(async () => {
    try {
      setData(await api<RemindersOverview>('/reminders'));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const flush = useCallback(
    async (groupId: number) => {
      const entry = pending.current[groupId];
      if (!entry) return;
      delete pending.current[groupId];
      try {
        await post(`/reminders/groups/${groupId}`, entry.patch);
        setSaved((s) => ({ ...s, [groupId]: Date.now() }));
      } catch (e) {
        notify((e as Error).message, 'error');
        load(); // fall back to the server's truth
      }
    },
    [notify, load]
  );

  /** Update a note. `immediate` saves right away (pickers, switches); typing waits for a pause. */
  const patchNote = useCallback(
    (groupId: number, patch: Partial<ReminderNote>, immediate = false) => {
      setData((d) =>
        d && {
          ...d,
          groups: d.groups.map((g) => (g.group_id === groupId ? { ...g, note: { ...g.note, ...patch } } : g)),
        }
      );
      const entry = pending.current[groupId];
      if (entry) clearTimeout(entry.timer);
      const merged = { ...(entry?.patch ?? {}), ...patch };
      pending.current[groupId] = { patch: merged, timer: setTimeout(() => flush(groupId), immediate ? 0 : SAVE_DELAY) };
    },
    [flush]
  );

  const saveDigest = useCallback(
    async (patch: Partial<Pick<DigestSettings, 'enabled' | 'weekday' | 'time' | 'budget_alerts'>>) => {
      setData((d) => d && { ...d, digest: { ...d.digest, ...patch } });
      try {
        await post('/reminders/digest', patch);
        setSaved((s) => ({ ...s, [-1]: Date.now() }));
      } catch (e) {
        notify((e as Error).message, 'error');
        load();
      }
    },
    [notify, load]
  );

  // don't lose a half-typed note when leaving the page
  useEffect(
    () => () => {
      Object.keys(pending.current).forEach((id) => {
        const entry = pending.current[Number(id)];
        clearTimeout(entry.timer);
        post(`/reminders/groups/${id}`, entry.patch).catch(() => {});
      });
    },
    []
  );

  return { data, error, saved, patchNote, saveDigest, reload: load };
}
