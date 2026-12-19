import { useEffect, useRef, useState } from "react";
import AppShell from "../components/AppShell";
import { apiFetch } from "../utils/api";
import { getUserProfile } from "../supabaseClient";
import { StatusBadge } from "../components/StatusBadge";
import PassCardModal from "../components/PassCardModal";
import { QrCodeIcon, SendIcon, SparklesIcon } from "../components/Icons";

export default function Chat() {
  const [profile, setProfile] = useState(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState([]);
  const [visitors, setVisitors] = useState([]);
  const [loading, setLoading] = useState(false);
  const [passVisitor, setPassVisitor] = useState(null);
  const bottomRef = useRef(null);

  const fetchContext = async () => {
    try {
      const [p, vRes] = await Promise.all([
        getUserProfile(),
        apiFetch("/api/visitors?limit=25").catch(() => ({ visitors: [] })),
      ]);
      setProfile(p);
      setVisitors(vRes.visitors || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    fetchContext();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const role = profile?.role || "resident";

  const quickPrompts =
    role === "guard"
      ? [
          "Show pending visitors",
          "Who is inside right now?",
          "Check in Ramesh",
          "Check out Ramesh",
        ]
      : role === "admin"
      ? [
          "Who is inside right now?",
          "Show pending visitors",
          "Create guest pass for Priya tomorrow 5pm",
          "Broadcast: Water maintenance tomorrow at 9am",
        ]
      : [
          "Create guest pass for Sarah tomorrow 6pm",
          "Show pending visitors",
          "Approve Ramesh",
          "Who is inside right now?",
        ];

  const handleSend = async (overrideText) => {
    const raw = (overrideText ?? input).trim();
    if (!raw || loading) return;
    setLoading(true);
    setMessages((m) => [...m, { from: "user", text: raw }]);
    if (!overrideText) setInput("");

    try {
      const visitorContext =
        visitors.length > 0
          ? `\n\nCurrent visitors:\n${visitors
              .slice(0, 20)
              .map((v) => `- ${v.name} (${v.status}, code ${v.pass_code || "N/A"}) - ID: ${v.id}`)
              .join("\n")}`
          : "\n\nNo visitors found.";

      const data = await apiFetch("/api/chat", {
        method: "POST",
        body: JSON.stringify({ message: raw + visitorContext }),
      });

      const botText = data.reply || data.message || data.result || "Done.";
      setMessages((m) => [
        ...m,
        {
          from: "bot",
          text: botText,
          visitor: data.visitor || null,
          visitorsList: data.visitors || null,
        },
      ]);

      if (data.result) {
        fetchContext();
      }
    } catch (err) {
      setMessages((m) => [
        ...m,
        { from: "bot", text: `Error: ${err.message || "Could not reach AI Copilot"}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AppShell
      title="AI Security Copilot"
      subtitle="Manage visitors, issue pre-approved passes, and inspect gate status in plain language."
    >
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 h-[calc(100vh-13rem)] min-h-[520px]">
        {/* Chat Thread */}
        <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white shadow-xs flex flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50">
            {messages.length === 0 ? (
              <div className="py-10 text-center max-w-md mx-auto">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <SparklesIcon className="w-6 h-6" />
                </div>
                <h3 className="text-base font-bold text-slate-900">How can I assist at the gate?</h3>
                <p className="text-sm text-slate-500 mt-1">
                  Try one of the commands below or type any visitor management instruction.
                </p>
                <div className="mt-5 flex flex-wrap justify-center gap-2">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => handleSend(p)}
                      className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/50 transition"
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m, i) => (
                <div key={i} className={`flex ${m.from === "user" ? "justify-end" : "justify-start"}`}>
                  <div
                    className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm shadow-xs ${
                      m.from === "user"
                        ? "bg-slate-900 text-white rounded-br-sm"
                        : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                    }`}
                  >
                    <p className="whitespace-pre-line leading-relaxed">{m.text}</p>

                    {m.visitor && (
                      <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3 flex items-center justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-slate-900 text-xs">
                              {m.visitor.name}
                            </span>
                            <StatusBadge status={m.visitor.status} />
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {m.visitor.purpose || "Pass"}
                          </p>
                        </div>
                        {m.visitor.pass_code && (
                          <button
                            type="button"
                            onClick={() => setPassVisitor(m.visitor)}
                            className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 font-mono text-xs font-bold text-white hover:bg-indigo-700"
                          >
                            <QrCodeIcon className="w-3.5 h-3.5" />
                            {m.visitor.pass_code}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}

            {loading && (
              <div className="flex justify-start">
                <div className="rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs font-medium text-slate-500">
                  Processing security command…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="border-t border-slate-200 bg-white p-3.5">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSend();
              }}
              className="flex items-center gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask AI Copilot (e.g., Approve Ramesh or Who is inside?)"
                className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm outline-none focus:bg-white focus:border-indigo-400"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-slate-200 disabled:text-slate-400 transition"
                aria-label="Send message"
              >
                <SendIcon className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>

        {/* Live Context Sidebar */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs flex flex-col overflow-hidden">
          <h3 className="text-sm font-bold text-slate-900">Active Visitor Context</h3>
          <p className="text-xs text-slate-500 mt-0.5 mb-4">
            Click a visitor to prefill a quick action.
          </p>
          <div className="flex-1 overflow-y-auto space-y-2 pr-1">
            {visitors.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No visitors available.</p>
            ) : (
              visitors.slice(0, 12).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() =>
                    setInput(
                      v.status === "pending"
                        ? `Approve ${v.name}`
                        : v.status === "approved" && role !== "resident"
                        ? `Check in ${v.name}`
                        : `Check out ${v.name}`
                    )
                  }
                  className="w-full text-left rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:border-indigo-200 hover:bg-indigo-50/40 transition"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">{v.name}</span>
                    <StatusBadge status={v.status} />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="truncate">{v.purpose || "Visit"}</span>
                    {v.pass_code && <span className="font-mono font-semibold">{v.pass_code}</span>}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      <PassCardModal visitor={passVisitor} onClose={() => setPassVisitor(null)} />
    </AppShell>
  );
}
