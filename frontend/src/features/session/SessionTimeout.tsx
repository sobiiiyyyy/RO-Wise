import { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, LogOut } from 'lucide-react';
import { IDLE_TIMEOUT_MINUTES, IDLE_WARNING_SECONDS } from '@ro-wise/shared';
import { useAppDispatch } from '@/app/hooks';
import { signedOut } from '@/features/auth/authSlice';
import { useLogoutMutation } from '@/features/auth/api';
import { Button } from '@/components/ui/Button';
import { palette } from '@/lib/palette';

const ACTIVITY_EVENTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'scroll'] as const;
const CHANNEL = 'ro-wise-session';

interface SessionTimeoutProps {
  /** Overridable for tests. */
  idleMs?: number;
  warningMs?: number;
}

type Message = { type: 'activity'; at: number } | { type: 'signout' };

/**
 * Inactivity timeout.
 *
 * After IDLE_TIMEOUT_MINUTES with no keyboard, pointer, touch or scroll input, a
 * dialog counts down IDLE_WARNING_SECONDS; when it reaches zero the session is ended
 * on the server and in the browser. Activity and sign-out are shared between tabs, so
 * working in one tab keeps the others alive and signing out in one signs out all.
 *
 * Timing uses wall-clock timestamps, not tick counts, so a tab the browser throttled
 * in the background still times out on schedule when it wakes.
 */
export function SessionTimeout({
  idleMs = IDLE_TIMEOUT_MINUTES * 60_000,
  warningMs = IDLE_WARNING_SECONDS * 1000,
}: SessionTimeoutProps) {
  const dispatch = useAppDispatch();
  const [logout] = useLogoutMutation();

  const lastActivity = useRef(Date.now());
  const lastBroadcast = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const endingRef = useRef(false);

  const endSession = useCallback(
    async (reason: 'timeout' | 'remote') => {
      if (endingRef.current) return;
      endingRef.current = true;
      if (reason === 'timeout') channel.current?.postMessage({ type: 'signout' } satisfies Message);
      try {
        await logout().unwrap();
      } catch {
        // The local session ends regardless; the server session also times out on its own.
      }
      // RequireAuth sees the anonymous state and redirects to sign-in with an explanation.
      dispatch(signedOut('idle'));
    },
    [dispatch, logout]
  );

  const stayActive = useCallback(() => {
    lastActivity.current = Date.now();
    setDeadline(null);
    channel.current?.postMessage({ type: 'activity', at: lastActivity.current } satisfies Message);
  }, []);

  // Cross-tab coordination.
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(CHANNEL);
    channel.current = bc;
    bc.onmessage = (event: MessageEvent<Message>) => {
      if (event.data?.type === 'activity') {
        lastActivity.current = Math.max(lastActivity.current, event.data.at);
        setDeadline(null);
      } else if (event.data?.type === 'signout') {
        void endSession('remote');
      }
    };
    return () => {
      bc.close();
      channel.current = null;
    };
  }, [endSession]);

  // Activity tracking (ignored while the warning is open: the user must choose).
  useEffect(() => {
    const onActivity = () => {
      if (deadline !== null) return;
      const at = Date.now();
      lastActivity.current = at;
      if (at - lastBroadcast.current > 15_000) {
        lastBroadcast.current = at;
        channel.current?.postMessage({ type: 'activity', at } satisfies Message);
      }
    };
    for (const name of ACTIVITY_EVENTS) window.addEventListener(name, onActivity, { passive: true });
    return () => {
      for (const name of ACTIVITY_EVENTS) window.removeEventListener(name, onActivity);
    };
  }, [deadline]);

  // The clock.
  useEffect(() => {
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (deadline === null) {
        if (current - lastActivity.current >= idleMs) setDeadline(current + warningMs);
      } else if (current >= deadline) {
        void endSession('timeout');
      }
    };
    const timer = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [deadline, idleMs, warningMs, endSession]);

  if (deadline === null) return null;

  const remainingMs = Math.max(0, deadline - now);
  const seconds = Math.ceil(remainingMs / 1000);
  const fraction = remainingMs / warningMs;
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const urgent = seconds <= 10;
  const ring = urgent ? palette.danger : palette.accent[600];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink-950/55 backdrop-blur-[3px]" aria-hidden />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="idle-title"
        aria-describedby="idle-desc"
        className="relative w-full max-w-sm animate-fade-up rounded-2xl border border-ink-200 bg-white p-7 text-center shadow-pop"
      >
        <div className="mx-auto mb-5 h-32 w-32">
          <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r={radius} fill="none" stroke={palette.ink[100]} strokeWidth="8" />
            <circle
              cx="60"
              cy="60"
              r={radius}
              fill="none"
              stroke={ring}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={circumference * (1 - fraction)}
              style={{ transition: 'stroke-dashoffset 250ms linear, stroke 300ms', filter: `drop-shadow(0 0 6px ${ring}66)` }}
            />
            {Array.from({ length: 30 }, (_, i) => {
              const angle = (i / 30) * Math.PI * 2;
              return (
                <line
                  key={i}
                  x1={60 + 40 * Math.cos(angle)}
                  y1={60 + 40 * Math.sin(angle)}
                  x2={60 + (i % 5 === 0 ? 34 : 37) * Math.cos(angle)}
                  y2={60 + (i % 5 === 0 ? 34 : 37) * Math.sin(angle)}
                  stroke={palette.ink[300]}
                  strokeWidth={i % 5 === 0 ? 2 : 1}
                />
              );
            })}
          </svg>
          <div className="-mt-32 flex h-32 flex-col items-center justify-center">
            <Clock className="mb-1 h-4 w-4 text-ink-500" aria-hidden />
            <span className={`num text-3xl font-semibold tracking-tight ${urgent ? 'text-danger' : 'text-ink-900'}`}>
              0:{String(seconds).padStart(2, '0')}
            </span>
          </div>
        </div>

        <h2 id="idle-title" className="text-lg font-semibold tracking-tight text-ink-900">
          You&apos;ve been inactive for too long
        </h2>
        <p id="idle-desc" className="mt-1.5 text-sm text-ink-500">
          For your security you will be signed out in{' '}
          <strong className="num text-ink-800" aria-live="polite">
            {seconds} second{seconds === 1 ? '' : 's'}
          </strong>
          .
        </p>

        <div className="mt-6 flex flex-col gap-2">
          <Button onClick={stayActive} autoFocus className="w-full">
            Stay signed in
          </Button>
          <Button variant="ghost" onClick={() => void endSession('timeout')} className="w-full">
            <LogOut className="h-4 w-4" aria-hidden />
            Sign out now
          </Button>
        </div>
      </div>
    </div>
  );
}
