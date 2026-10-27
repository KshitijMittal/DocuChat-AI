import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./context/AuthContext";
import {
  createConversation,
  deleteConversation,
  getConversationMessages,
  getConversations,
  getProfile,
  getUsage,
  putProfile,
  renameConversation,
  setUnauthorizedHandler,
  verifyGeminiKey
} from "./lib/api";
import { streamChat, streamUpload } from "./lib/sse";
import type {
  ChatMessage,
  Conversation,
  IngestionState,
  Persona,
  Profile,
  Reasoning,
  Source,
  Usage
} from "./lib/types";
import Sidebar from "./components/Sidebar";
import ChatView from "./components/ChatView";
import Home from "./components/Home";
import ModelSelector from "./components/ModelSelector";
import PreferencesModal from "./components/PreferencesModal";
import Composer from "./components/Composer";
import SourcePanel from "./components/SourcePanel";
import SettingsPanel from "./components/SettingsPanel";
import LoginModal from "./components/LoginModal";

const INGESTION_STEPS = [
  "Extracting text",
  "Chunking",
  "Generating embeddings",
  "Storing in database",
  "Initialising RAG",
  "Ready"
];

const DEFAULT_USAGE: Usage = {
  tpm: 0,
  rpm: 0,
  rpd: 0,
  tpm_limit: 100000,
  rpm_limit: 60,
  rpd_limit: 1500
};

function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export default function App() {
  const auth = useAuth();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<
    Record<string, ChatMessage[]>
  >({});

  const [streaming, setStreaming] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [ingesting, setIngesting] = useState(false);

  const [theme, setTheme] = useState<"dark" | "light">(
    () => (localStorage.getItem("dc_theme") as "dark" | "light") ?? "dark"
  );
  const [pins, setPins] = useState<string[]>(() =>
    loadJSON<string[]>("dc_pinned", [])
  );

  const [model] = useState<string>(
    () => localStorage.getItem("dc_model") ?? "gemini-3.6-flash"
  );
  const [reasoning, setReasoning] = useState<Reasoning>(
    () => (localStorage.getItem("dc_reasoning") as Reasoning) ?? "Balanced"
  );
  const [persona, setPersona] = useState<Persona>(
    () => (localStorage.getItem("dc_persona") as Persona) ?? "Friendly"
  );
  const [byok, setByok] = useState<string>(
    () => localStorage.getItem("dc_byok") ?? ""
  );
  const [byokVerified, setByokVerified] = useState<boolean>(() => !!localStorage.getItem("dc_byok"));

  const [usage, setUsage] = useState<Usage | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [prefsOpen, setPrefsOpen] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);

  const abortRef = useRef<AbortController | null>(null);

  /* ----- theme ----- */
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") root.classList.add("dark");
    else root.classList.remove("dark");
    localStorage.setItem("dc_theme", theme);
  }, [theme]);

  /* ----- auth gating: prompt login instead of blocking the UI ----- */
  const ensureAuth = useCallback((): boolean => {
    if (auth.isAuthenticated) return true;
    setLoginOpen(true);
    return false;
  }, [auth.isAuthenticated]);

  /* ----- global 401 handler: drop stale token, ask to re-authenticate ----- */
  useEffect(() => {
    setUnauthorizedHandler(() => {
      auth.logout();
      setLoginOpen(true);
    });
    return () => setUnauthorizedHandler(null);
  }, [auth.logout]);

  /* ----- show the preferences popup on (first) login ----- */
  const prevAuth = useRef(auth.isAuthenticated);
  useEffect(() => {
    if (auth.isAuthenticated && !prevAuth.current) {
      setPrefsOpen(true);
    }
    prevAuth.current = auth.isAuthenticated;
  }, [auth.isAuthenticated]);

  /* ----- profile (display name) load ----- */
  useEffect(() => {
    if (!auth.isAuthenticated) return;
    let cancelled = false;
    getProfile()
      .then((p) => {
        if (!cancelled) setProfile(p);
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [auth.isAuthenticated]);

  /* ----- initial data load ----- */
  const refreshConversations = useCallback(async () => {
    try {
      const list = await getConversations();
      setConversations(list);
      // Intentionally do NOT auto-open the most recent chat — the UI starts on
      // the Home page. The user picks a conversation (or starts a new one).
    } catch {
      /* ignored */
    }
  }, []);

  useEffect(() => {
    if (auth.isAuthenticated) void refreshConversations();
  }, [auth.isAuthenticated, refreshConversations]);

  /* ----- usage polling while authenticated ----- */
  useEffect(() => {
    if (!auth.isAuthenticated) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const u = await getUsage();
        if (!cancelled) setUsage(u);
      } catch {
        /* ignored */
      }
    };
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [auth.isAuthenticated]);

  /* ----- global Esc ----- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSettingsOpen(false);
        setSource(null);
        setSidebarOpen(false);
        setLoginOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ----- restore persisted messages when opening a conversation ----- */
  const loadedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!activeId || ingesting) return;
    if (loadedRef.current.has(activeId)) return;
    if ((messagesByConv[activeId]?.length ?? 0) > 0) {
      loadedRef.current.add(activeId);
      return;
    }
    let cancelled = false;
    loadedRef.current.add(activeId);
    getConversationMessages(activeId)
      .then((msgs) => {
        if (cancelled) return;
        const mapped: ChatMessage[] = msgs.map((m) => ({
          id: crypto.randomUUID(),
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
          // Older rows stored sources as a JSON string — only accept arrays.
          sources: Array.isArray(m.sources) ? m.sources : undefined
        }));
        setMessagesByConv((prev) => ({ ...prev, [activeId]: mapped }));
      })
      .catch(() => {
        /* ignore — conversation simply has no history yet */
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, ingesting, messagesByConv]);

  /* ----- message helpers ----- */
  const appendMessage = useCallback((convId: string, msg: ChatMessage) => {
    setMessagesByConv((prev) => ({
      ...prev,
      [convId]: [...(prev[convId] ?? []), msg]
    }));
  }, []);

  const updateMessage = useCallback(
    (convId: string, msgId: string, updater: (m: ChatMessage) => ChatMessage) => {
      setMessagesByConv((prev) => ({
        ...prev,
        [convId]: (prev[convId] ?? []).map((m) =>
          m.id === msgId ? updater(m) : m
        )
      }));
    },
    []
  );

  /* ----- new conversation (empty chat, no upload required) ----- */
  const handleNewConversation = useCallback(async (): Promise<string | null> => {
    if (!ensureAuth()) return null;
    try {
      const conv = await createConversation("New Conversation", []);
      setConversations((prev) => [conv, ...prev]);
      setActiveId(conv.id);
      setMessagesByConv((prev) => ({ ...prev, [conv.id]: [] }));
      return conv.id;
    } catch {
      return null;
    }
  }, [ensureAuth]);

  /* ----- chat send ----- */
  const handleSend = useCallback(
    async (text: string) => {
      if (streaming || ingesting) return;
      if (!ensureAuth()) return;
      let convId = activeId;
      if (!convId) {
        convId = await handleNewConversation();
        if (!convId) return;
      }
      const userMsg: ChatMessage = {
        id: crypto.randomUUID(),
        role: "user",
        content: text
      };
      const asstId = crypto.randomUUID();
      const asstMsg: ChatMessage = {
        id: asstId,
        role: "assistant",
        content: "",
        streaming: true
      };
      appendMessage(convId, userMsg);
      appendMessage(convId, asstMsg);
      setStreaming(true);
      setThinking(true);

      const controller = new AbortController();
      abortRef.current = controller;

      streamChat(
        {
          conversation_id: convId,
          message: text,
          persona,
          reasoning
        },
        (event) => {
          if (event.type === "token") {
            setThinking(false);
            updateMessage(convId, asstId, (m) => ({
              ...m,
              content: m.content + event.value
            }));
          } else if (event.type === "sources") {
            updateMessage(convId, asstId, (m) => ({ ...m, sources: event.value }));
          } else if (event.type === "done") {
            updateMessage(convId, asstId, (m) => ({ ...m, streaming: false }));
            setStreaming(false);
            setThinking(false);
          } else if (event.type === "error") {
            updateMessage(convId, asstId, (m) => ({
              ...m,
              streaming: false,
              error: event.message
            }));
            setStreaming(false);
            setThinking(false);
          }
        },
        controller.signal
      ).catch((err) => {
        if (controller.signal.aborted) return;
        updateMessage(convId, asstId, (m) => ({
          ...m,
          streaming: false,
          error: err instanceof Error ? err.message : "Stream failed"
        }));
        setStreaming(false);
        setThinking(false);
      });
    },
    [
      streaming,
      ingesting,
      activeId,
      ensureAuth,
      handleNewConversation,
      persona,
      reasoning,
      appendMessage,
      updateMessage
    ]
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setThinking(false);
  }, []);

  /* ----- upload / ingestion ----- */
  const handleUpload = useCallback(
    async (file: File) => {
      if (!ensureAuth()) return;
      if (ingesting) return;
      setIngesting(true);
      const tempId = crypto.randomUUID();
      const title = file.name.replace(/\.pdf$/i, "");
      const tempConv: Conversation = {
        id: tempId,
        title,
        document_ids: [],
        created_at: new Date().toISOString()
      };
      setConversations((prev) => [tempConv, ...prev]);
      setActiveId(tempId);

      const ingestMsgId = crypto.randomUUID();
      const ingestState: IngestionState = {
        steps: INGESTION_STEPS,
        current: 0,
        status: "active"
      };
      appendMessage(tempId, {
        id: ingestMsgId,
        role: "assistant",
        content: "",
        ingestion: ingestState
      });

      try {
        await streamUpload(file, (event) => {
          if (event.type === "progress") {
            updateMessage(tempId, ingestMsgId, (m) =>
              m.ingestion
                ? { ...m, ingestion: { ...m.ingestion, current: event.step } }
                : m
            );
          } else if (event.type === "done") {
            const realId = event.conversation_id;
            setConversations((prev) => {
              const exists = prev.some((c) => c.id === realId);
              const filtered = prev.filter((c) => c.id !== tempId);
              const real = exists
                ? filtered
                : [
                    {
                      id: realId,
                      title,
                      document_ids: [event.document_id],
                      created_at: new Date().toISOString()
                    },
                    ...filtered
                  ];
              return real;
            });
            setMessagesByConv((prev) => {
              const msgs = prev[tempId] ?? [];
              const moved = msgs.map((m) =>
                m.id === ingestMsgId
                  ? {
                      ...m,
                      ingestion: {
                        ...(m.ingestion as IngestionState),
                        status: "done" as const,
                        documentId: event.document_id,
                        conversationId: realId,
                        pageCount: event.page_count,
                        chunkCount: event.chunk_count
                      }
                    }
                  : m
              );
              const next = { ...prev };
              delete next[tempId];
              next[realId] = moved;
              return next;
            });
            setActiveId(realId);
            setIngesting(false);
          } else if (event.type === "error") {
            updateMessage(tempId, ingestMsgId, (m) =>
              m.ingestion
                ? {
                    ...m,
                    ingestion: {
                      ...m.ingestion,
                      status: "error",
                      error: event.message
                    }
                  }
                : m
            );
            setIngesting(false);
          }
        });
      } catch (err) {
        updateMessage(tempId, ingestMsgId, (m) =>
          m.ingestion
            ? {
                ...m,
                ingestion: {
                  ...m.ingestion,
                  status: "error",
                  error: err instanceof Error ? err.message : "Upload failed"
                }
              }
            : m
        );
        setIngesting(false);
      }
    },
    [ingesting, ensureAuth, appendMessage, updateMessage]
  );

  /* ----- conversation actions ----- */
  const handleRename = useCallback(
    async (id: string, title: string) => {
      try {
        await renameConversation(id, title);
        setConversations((prev) =>
          prev.map((c) => (c.id === id ? { ...c, title } : c))
        );
      } catch {
        /* ignored */
      }
    },
    []
  );

  const handleDelete = useCallback(
    async (id: string) => {
      try {
        await deleteConversation(id);
      } catch {
        /* ignored */
      }
      setConversations((prev) => prev.filter((c) => c.id !== id));
      setMessagesByConv((prev) => {
        const next = { ...prev };
        delete next[id];
        return next;
      });
      setActiveId((prev) => (prev === id ? null : prev));
    },
    []
  );

  const handleTogglePin = useCallback((id: string) => {
    setPins((prev) => {
      const next = prev.includes(id)
        ? prev.filter((p) => p !== id)
        : [...prev, id];
      localStorage.setItem("dc_pinned", JSON.stringify(next));
      return next;
    });
  }, []);

  /* ----- settings ----- */
  const handleByokSave = useCallback(
    (value: string) => {
      setByok(value);
      localStorage.setItem("dc_byok", value);
      void putProfile(
        value.trim() ? value.trim() : null,
        profile?.name ?? null
      ).catch(() => {
        /* ignored */
      });
    },
    [profile?.name]
  );

  const handleNameSave = useCallback(
    (value: string) => {
      setProfile((prev) =>
        prev
          ? { ...prev, name: value }
          : { email: auth.email ?? "", has_byok: false, name: value }
      );
      void putProfile(byok, value).catch(() => {
        /* ignored */
      });
    },
    [auth.email, byok]
  );

  const handleReasoningChange = useCallback((value: Reasoning) => {
    setReasoning(value);
    localStorage.setItem("dc_reasoning", value);
  }, []);

  const handlePersonaChange = useCallback((value: Persona) => {
    setPersona(value);
    localStorage.setItem("dc_persona", value);
  }, []);

  const handleVerify = useCallback(
    async (key: string): Promise<boolean> => {
      try {
        await verifyGeminiKey(key);
        handleByokSave(key);
        setByokVerified(true);
        return true;
      } catch {
        setByokVerified(false);
        return false;
      }
    },
    [handleByokSave]
  );

  const handleByokClear = useCallback(() => {
    handleByokSave("");
    setByokVerified(false);
  }, [handleByokSave]);

  const handleLogout = useCallback(() => {
    auth.logout();
    setSettingsOpen(false);
    setActiveId(null);
    setConversations([]);
    setMessagesByConv({});
    setUsage(null);
  }, [auth]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );
  const activeMessages = activeId ? messagesByConv[activeId] ?? [] : [];
  const displayUsage = usage ?? DEFAULT_USAGE;

  return (
    <div className="flex h-full w-full overflow-hidden">
      {/* Desktop sidebar — collapsed by default, expands on hover */}
      <div className="hidden md:flex">
        <Sidebar
          conversations={conversations}
          activeId={activeId}
          pins={pins}
          onSelect={setActiveId}
          onNewConversation={handleNewConversation}
          onRename={handleRename}
          onTogglePin={handleTogglePin}
          onDelete={handleDelete}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 flex bg-black/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        >
          <div onClick={(e) => e.stopPropagation()} className="h-full">
            <Sidebar
              expanded
              conversations={conversations}
              activeId={activeId}
              pins={pins}
              onSelect={setActiveId}
              onNewConversation={handleNewConversation}
              onRename={handleRename}
              onTogglePin={handleTogglePin}
              onDelete={handleDelete}
              onOpenSettings={() => setSettingsOpen(true)}
              onClose={() => setSidebarOpen(false)}
            />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <button
          onClick={() => setSidebarOpen(true)}
          className="border-b border-slate-200 px-3 py-2 text-left text-sm text-muted md:hidden dark:border-slate-800"
        >
          ☰ Conversations
        </button>

        <header className="flex items-center gap-2 border-b border-slate-200 bg-surface px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <button
            onClick={() => setActiveId(null)}
            className="text-sm font-semibold text-ink hover:opacity-80 dark:text-white"
            title="Home"
          >
            DocuChat AI
          </button>
          {activeConversation && (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-muted dark:bg-slate-800 dark:text-slate-300">
              {activeConversation.title}
            </span>
          )}
          <button
            onClick={() => setTheme((t) => (t === "dark" ? "light" : "dark"))}
            title="Toggle theme"
            className="ml-auto rounded-input px-2 py-1 text-sm text-muted hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {theme === "dark" ? "🌙" : "☀️"}
          </button>
        </header>

        <div className="px-6 pt-6">
          <ModelSelector
            model={model}
            byok={byok}
            byokVerified={byokVerified}
            onOpenPreferences={() => setPrefsOpen(true)}
            onVerify={handleVerify}
            onClear={handleByokClear}
          />
        </div>

        {activeId ? (
          <ChatView
            messages={activeMessages}
            thinking={thinking}
            onSourceClick={setSource}
          />
        ) : (
          <Home
            name={profile?.name ?? null}
            email={auth.email}
            onNewConversation={handleNewConversation}
          />
        )}

        <Composer
          streaming={streaming}
          usage={displayUsage}
          canSend={!streaming && !ingesting}
          onSend={handleSend}
          onStop={handleStop}
          onUpload={handleUpload}
        />
      </div>

      {/* Right source panel — auto-expands when a source is selected (desktop) */}
      {source && (
        <div className="hidden w-80 flex-col border-l border-slate-200 bg-surface dark:border-slate-800 dark:bg-slate-900 xl:flex">
          <SourcePanel source={source} onClose={() => setSource(null)} />
        </div>
      )}
      {source && (
        <div className="fixed inset-x-0 bottom-0 z-30 xl:hidden">
          <SourcePanel source={source} onClose={() => setSource(null)} />
        </div>
      )}

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        email={auth.email}
        name={profile?.name ?? null}
        onNameSave={handleNameSave}
        onLogout={handleLogout}
      />

      <PreferencesModal
        open={prefsOpen}
        onClose={() => setPrefsOpen(false)}
        reasoning={reasoning}
        persona={persona}
        onReasoningChange={handleReasoningChange}
        onPersonaChange={handlePersonaChange}
      />

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />

      <button
        onClick={() => setSidebarOpen(true)}
        className="fixed bottom-4 left-4 z-20 rounded-full bg-primary px-4 py-3 text-white shadow-float md:hidden"
        title="Open conversations"
      >
        ☰
      </button>
    </div>
  );
}
