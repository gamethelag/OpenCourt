import { useEffect } from 'react';
import { create } from 'zustand';
import { useStore } from '../store/store';

interface ToastAction {
  label: string;
  run: () => void;
}

const useToast = create<{ message?: string; action?: ToastAction; at: number }>(() => ({ at: 0 }));

/** Shows a short message near the top of the screen, optionally with one button (e.g. Undo). */
export function toast(message: string, action?: ToastAction) {
  useToast.setState({ message, action, at: Date.now() });
}

export function Toasts() {
  const info = useToast();
  const error = useStore((s) => s.error);
  const clearError = useStore((s) => s.clearError);

  useEffect(() => {
    if (!info.message) return;
    // Messages with a button stay a little longer, so there's time to tap it.
    const t = setTimeout(() => useToast.setState({ message: undefined, action: undefined }), info.action ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [info.at, info.message, info.action]);

  useEffect(() => {
    if (!error) return;
    const t = setTimeout(clearError, 6000);
    return () => clearTimeout(t);
  }, [error, clearError]);

  return (
    <div className="toasts" aria-live="polite">
      {error && (
        <button className="toast toast-error" onClick={clearError}>
          {error.message}
        </button>
      )}
      {info.message && (
        <div className="toast">
          {info.message}
          {info.action && (
            <button
              className="btn toast-action"
              onClick={() => {
                info.action!.run();
                useToast.setState({ message: undefined, action: undefined });
              }}
            >
              {info.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
