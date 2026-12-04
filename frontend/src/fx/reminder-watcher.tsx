'use client';

import { useEffect } from 'react';

import { api } from 'src/divvy/api';
import { useDivvy } from 'src/divvy/store';

// ----------------------------------------------------------------------

type DueNote = { group_id: number; group_name: string; text: string; remind_at: string | null; done: boolean };

const localNow = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/**
 * Checks the person's pinboard once a minute (only while the tab is visible) and pops a toast
 * — plus a browser notification if they allowed it — when a reminder time arrives. Each reminder
 * fires once per scheduled time.
 */
export function ReminderWatcher() {
  const { userId, notify } = useDivvy();

  useEffect(() => {
    const key = `divvy.u${userId}.reminded`;
    let cancelled = false;

    const check = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const { notes } = await api<{ notes: DueNote[] }>('/reminders/notes');
        if (cancelled) return;
        const fired: string[] = JSON.parse(localStorage.getItem(key) ?? '[]');
        const now = localNow();
        const due = notes.filter((n) => n.remind_at && !n.done && n.remind_at <= now && !fired.includes(`${n.group_id}@${n.remind_at}`));
        if (!due.length) return;
        localStorage.setItem(key, JSON.stringify([...fired, ...due.map((n) => `${n.group_id}@${n.remind_at}`)].slice(-200)));
        const first = due[0];
        notify(
          due.length === 1
            ? `⏰ ${first.group_name}: ${first.text || 'time to settle up!'}`
            : `⏰ ${due.length} reminders are due: ${due.map((n) => n.group_name).join(', ')}`,
          'info'
        );
        if ('Notification' in window && Notification.permission === 'granted') {
          due.forEach((n) => new Notification(`Divvy · ${n.group_name}`, { body: n.text || 'Time to settle up!' }));
        }
      } catch {
        /* the pinboard page reports API problems; the watcher stays quiet */
      }
    };

    check();
    const id = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener('visibilitychange', check);
    };
  }, [userId, notify]);

  return null;
}
