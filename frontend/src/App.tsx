import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useAuth } from "./context/AuthContext";
import {
  createConversation,
  deleteConversation,
  getConversationMessages,
  getConversations,
  getDocuments,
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
  DocumentItem,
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
import Composer from "./components/Composer";
import SourcePanel from "./components/SourcePanel";
import SettingsPanel from "./components/SettingsPanel";
import Landing from "./components/Landing";
import { MenuIcon, MoonIcon, SunIcon } from "./components/icons";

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

function initialTheme(): "dark" | "light" {
  const stored = localStorage.getItem("dc_theme");
  if (stored === "light" || stored === "dark") return stored;
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}

export default function App() {
  const auth = useAuth();
  const reduce = useReducedMotion();

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messagesByConv, setMessagesByConv] = useState<
    Record<string, ChatMessage[]>
  >({});

  const [streaming, setStreaming] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [ingesting, setIngesting] = useState(false);

  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);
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
  const [byokVerified, setByokVerified] = useState<boolean>(
    () => !!localStorage.getItem("dc_byok")
  );

  const [usage, setUsage] = useState<Usage | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const activeReplyRef = useRef<{ convId: string; msgId: string } | null>(null);
  // Ids appended during this session, so restored history never re-animates.
  const freshIds = useRef<Set<string>>(new Set());

  /* ----- theme ----- */
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
    localStorage.setItem("dc_theme", theme);
  }, [theme]);

  /* ----- global 401 handler ----- */
  useEffect(() => {
    setUnauthorizedHandler(() => {
      auth.logout();
      setSource(null);
      setSidebarOpen(false);
      setSettingsOpen(false);
    });
    return () => setUnauthorizedHandler(null);
  }, [auth.logout]);

  /* ----- profile ----- */
  useEffect(() => {
    if (!auth.isAuthenticated) return;
    let cancelled = false;
    getProfile()
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        // The key may live only on the server (new browser); the backend will
        // still use it, so reflect that in the UI.
        if (p.has_byok) setByokVerified(true);
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [auth.isAuthenticated]);

  /* ----- conversation + document lists ----- */
  const refreshConversations = useCallback(async () => {
    try {
      setConversations(await getConversations());
    } catch {
      /* ignored */
    }
  }, []);

  const refreshDocuments = useCallback(async () => {
    try {
      setDocuments(await getDocuments());
    } catch {
      /* ignored */
    }
  }, []);

  useEffect(() => {
    if (!auth.isAuthenticated) return;
    void refreshConversations();
    void refreshDocuments();
  }, [auth.isAuthenticated, refreshConversations, refreshDocuments]);

  /* ----- usage polling ----- */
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

  /* ----- Esc closes the top layer ----- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setSource(null);
      setSidebarOpen(false);
      setSettingsOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ----- restore persisted messages ----- */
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
          sources: Array.isArray(m.sources) ? m.sources : undefined
        }));
        setMessagesByConv((prev) => ({ ...prev, [activeId]: mapped }));
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      cancelled = true;
    };
  }, [activeId, ingesting, messagesByConv]);

  /* ----- message helpers ----- */
  const appendMessage = useCallback((convId: string, msg: ChatMessage) => {
    freshIds.current.add(msg.id);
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

  /* ----- new conversation ----- */
  const handleNewConversation = useCallback(async (): Promise<string | null> => {
    try {
      const conv = await createConversation("New conversation", []);
      setConversations((prev) => [conv, ...prev]);
      setActiveId(conv.id);
      setMessagesByConv((prev) => ({ ...prev, [conv.id]: [] }));
      return conv.id;
    } catch {
      return null;
    }
  }, []);

  /* ----- chat send ----- */
  const handleSend = useCallback(
    async (text: string) => {
      if (streaming || ingesting) return;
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
      appendMessage(convId, userMsg);
      appendMessage(convId, {
        id: asstId,
        role: "assistant",
        content: "",
        streaming: true
      });
      setStreaming(true);
      setThinking(true);

      const controller = new AbortController();
      abortRef.current = controller;
      activeReplyRef.current = { convId, msgId: asstId };

      streamChat(
        { conversation_id: convId, message: text, persona, reasoning },
        (event) => {
          if (event.type === "token") {
            setThinking(false);
            updateMessage(convId!, asstId, (m) => ({
              ...m,
              content: m.content + event.value
            }));
          } else if (event.type === "sources") {
            updateMessage(convId!, asstId, (m) => ({
              ...m,
              sources: event.value
            }));
          } else if (event.type === "done") {
            activeReplyRef.current = null;
            updateMessage(convId!, asstId, (m) => ({
              ...m,
              streaming: false
            }));
            setStreaming(false);
            setThinking(false);
          } else if (event.type === "error") {
            activeReplyRef.current = null;
            updateMessage(convId!, asstId, (m) => ({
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
        activeReplyRef.current = null;
        updateMessage(convId!, asstId, (m) => ({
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
      handleNewConversation,
      persona,
      reasoning,
      appendMessage,
      updateMessage
    ]
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    const active = activeReplyRef.current;
    activeReplyRef.current = null;
    if (active) {
      updateMessage(active.convId, active.msgId, (m) => ({
        ...m,
        streaming: false,
        error: m.content ? m.error : "Stopped."
      }));
    }
    setStreaming(false);
    setThinking(false);
  }, [updateMessage]);

  /* ----- upload ----- */
  const handleUpload = useCallback(
    async (file: File) => {
      if (ingesting) return;
      setIngesting(true);
      const tempId = crypto.randomUUID();
      const title = file.name.replace(/\.pdf$/i, "");
      setConversations((prev) => [
        {
          id: tempId,
          title,
          document_ids: [],
          created_at: new Date().toISOString()
        },
        ...prev
      ]);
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
              return exists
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
            });
            setMessagesByConv((prev) => {
              const moved = (prev[tempId] ?? []).map((m) =>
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
            void refreshDocuments();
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
    [ingesting, appendMessage, updateMessage, refreshDocuments]
  );

  /* ----- conversation actions ----- */
  const handleRename = useCallback(async (id: string, title: string) => {
    try {
      await renameConversation(id, title);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title } : c))
      );
    } catch {
      /* ignored */
    }
  }, []);

  const handleDelete = useCallback(async (id: string) => {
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
  }, []);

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

  const handleKeySave = useCallback(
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

  const handleKeyClear = useCallback(() => {
    handleByokSave("");
    setByokVerified(false);
  }, [handleByokSave]);

  const handleLogout = useCallback(() => {
    auth.logout();
    setSettingsOpen(false);
    setSidebarOpen(false);
    setSource(null);
    setActiveId(null);
    setConversations([]);
    setMessagesByConv({});
    setUsage(null);
    setDocuments([]);
  }, [auth]);

  // Cross-fade the whole document on theme change where the browser supports it.
  const toggleTheme = useCallback(() => {
    const next = theme === "dark" ? "light" : "dark";
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => unknown;
    };
    if (!doc.startViewTransition || reduce) {
      setTheme(next);
      return;
    }
    doc.startViewTransition(() => {
      flushSync(() => setTheme(next));
    });
  }, [theme, reduce]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );  const activeMessages = activeId ? messagesByConv[activeId] ?? [] : [];
  const displayUsage = usage ?? DEFAULT_USAGE;

  /* ----- signed-out: landing owns the screen ----- */
  if (!auth.isAuthenticated) {
    return <Landing />;
  }

  const sidebarProps = {
    conversations,
    activeId,
    pins,
    email: auth.email,
    onSelect: setActiveId,
    onNewConversation: handleNewConversation,
    onRename: handleRename,
    onTogglePin: handleTogglePin,
    onDelete: handleDelete,
    onOpenSettings: () => setSettingsOpen(true),
    onLogout: handleLogout
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-canvas">
      <div className="hidden flex-none lg:flex">
        <Sidebar {...sidebarProps} />
      </div>

      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={() => setSidebarOpen(false)}
              className="absolute inset-0 bg-black/60"
            />
            <motion.div
              initial={reduce ? false : { x: "-100%" }}
              animate={{ x: 0 }}
              exit={reduce ? { opacity: 0 } : { x: "-100%" }}
              transition={
                reduce
                  ? { duration: 0 }
                  : { type: "spring", stiffness: 400, damping: 40 }
              }
              className="relative h-full w-[264px] bg-surface"
            >
              <Sidebar
                {...sidebarProps}
                onClose={() => setSidebarOpen(false)}
              />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <div className="flex min-w-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 flex-none items-center gap-2 border-b border-line bg-surface px-3 sm:px-4">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="icon-btn lg:hidden"
              aria-label="Open conversations"
            >
              <MenuIcon className="h-4 w-4" />
            </button>

            {activeConversation ? (
              <h1 className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
                {activeConversation.title}
              </h1>
            ) : (
              // The rail already carries the wordmark on desktop; only mobile
              // needs it back in the header.
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink lg:hidden">
                DocuChat AI
              </span>
            )}
            <span className="hidden flex-1 lg:block" />

            {activeConversation &&
              activeConversation.document_ids.length > 0 && (
                <span className="label hidden flex-none sm:block">
                  {activeConversation.document_ids.length}{" "}
                  {activeConversation.document_ids.length === 1
                    ? "document"
                    : "documents"}
                </span>
              )}

            <button
              type="button"
              onClick={toggleTheme}
              className="icon-btn flex-none"
              aria-label={
                theme === "dark" ? "Switch to light theme" : "Switch to dark theme"
              }
            >
              {theme === "dark" ? (
                <SunIcon className="h-4 w-4" />
              ) : (
                <MoonIcon className="h-4 w-4" />
              )}
            </button>
          </header>

          {activeId ? (
            <ChatView
              key={activeId}
              messages={activeMessages}
              thinking={thinking}
              freshIds={freshIds.current}
              onSourceClick={setSource}
            />
          ) : (
            <Home
              documents={documents}
              onUpload={handleUpload}
              onSuggestion={(text) => void handleSend(text)}
            />
          )}

          <Composer
            streaming={streaming}
            usage={displayUsage}
            canSend={!streaming && !ingesting}
            model={model}
            reasoning={reasoning}
            persona={persona}
            hasKey={byokVerified || !!byok}
            onSend={(text) => void handleSend(text)}
            onStop={handleStop}
            onUpload={handleUpload}
            onReasoningChange={handleReasoningChange}
            onPersonaChange={handlePersonaChange}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        </main>

        <SourcePanel source={source} onClose={() => setSource(null)} />
      </div>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        email={auth.email}
        name={profile?.name ?? null}
        hasKey={byokVerified || !!byok}
        onNameSave={handleNameSave}
        onKeySave={handleKeySave}
        onKeyClear={handleKeyClear}
        onDocumentsChanged={refreshDocuments}
        onLogout={handleLogout}
      />
    </div>
  );
}
