import { createContext, useCallback, useContext, useState } from "react";
import { AlertTriangleIcon, CheckIcon, XIcon } from "./Icons";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [confirmState, setConfirmState] = useState(null);

  const removeToast = useCallback((id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const push = useCallback(
    (type, message, title) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message, title }]);
      setTimeout(() => removeToast(id), 4000);
    },
    [removeToast]
  );

  const toast = {
    success: (message, title) => push("success", message, title),
    error: (message, title) => push("error", message, title),
    info: (message, title) => push("info", message, title),
  };

  const confirm = useCallback((options) => {
    return new Promise((resolve) => {
      setConfirmState({
        title: options?.title || "Confirm Action",
        message: options?.message || "Are you sure you want to continue?",
        confirmText: options?.confirmText || "Confirm",
        cancelText: options?.cancelText || "Cancel",
        danger: Boolean(options?.danger),
        resolve,
      });
    });
  }, []);

  const handleConfirmClose = (result) => {
    if (confirmState?.resolve) {
      confirmState.resolve(result);
    }
    setConfirmState(null);
  };

  return (
    <ToastContext.Provider value={{ toast, confirm }}>
      {children}

      {/* Toast Stack */}
      <div className="fixed top-4 right-4 z-[100] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0 no-print">
        {toasts.map((t) => {
          const styles =
            t.type === "success"
              ? "border-emerald-200 bg-white text-slate-900"
              : t.type === "error"
              ? "border-rose-200 bg-white text-slate-900"
              : "border-indigo-200 bg-white text-slate-900";
          const iconBg =
            t.type === "success"
              ? "bg-emerald-100 text-emerald-700"
              : t.type === "error"
              ? "bg-rose-100 text-rose-700"
              : "bg-indigo-100 text-indigo-700";

          return (
            <div
              key={t.id}
              className={`animate-toast pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-lg shadow-slate-900/5 ${styles}`}
              role="status"
            >
              <div className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${iconBg}`}>
                {t.type === "success" ? (
                  <CheckIcon className="w-3.5 h-3.5" />
                ) : t.type === "error" ? (
                  <AlertTriangleIcon className="w-3.5 h-3.5" />
                ) : (
                  <CheckIcon className="w-3.5 h-3.5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                {t.title && <p className="text-xs font-semibold text-slate-900">{t.title}</p>}
                <p className="text-sm text-slate-700 leading-snug">{t.message}</p>
              </div>
              <button
                type="button"
                onClick={() => removeToast(t.id)}
                className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
                aria-label="Dismiss notification"
              >
                <XIcon className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>

      {/* Confirmation Dialog */}
      {confirmState && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 no-print">
          <div
            className="absolute inset-0 bg-slate-950/40 backdrop-blur-xs"
            onClick={() => handleConfirmClose(false)}
          />
          <div className="relative z-10 w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl">
            <div className="flex items-start gap-3.5">
              <div
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                  confirmState.danger ? "bg-rose-50 text-rose-600" : "bg-indigo-50 text-indigo-600"
                }`}
              >
                <AlertTriangleIcon className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-semibold text-slate-900">{confirmState.title}</h3>
                <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{confirmState.message}</p>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => handleConfirmClose(false)}
                className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
              >
                {confirmState.cancelText}
              </button>
              <button
                type="button"
                onClick={() => handleConfirmClose(true)}
                className={`rounded-xl px-4 py-2 text-sm font-semibold text-white transition shadow-sm ${
                  confirmState.danger
                    ? "bg-rose-600 hover:bg-rose-700"
                    : "bg-indigo-600 hover:bg-indigo-700"
                }`}
              >
                {confirmState.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ToastContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used within a ToastProvider");
  }
  return ctx;
}
