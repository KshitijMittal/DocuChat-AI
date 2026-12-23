import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useReducedMotion } from "motion/react";
import { useAuth } from "./context/AuthContext";
import {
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
import ChatDocumentsMenu from "./components/ChatDocumentsMenu";
import Home from "./components/Home";
import Composer from "./components/Composer";
import SourcePanel from "./components/SourcePanel";
import SettingsPanel from "./components/SettingsPanel";
import ApiKeyDialog from "./components/ApiKeyDialog";
import Brand from "./components/Brand";
import Landing from "./components/Landing";
import { DrawerShell } from "./components/dialogs";
import { MenuIcon, SidebarExpandIcon } from "./components/icons";
import { cn } from "./lib/cn";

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
  tpm_limit: 1000000,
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
  const [ingesting, setIngesting] = useState(false);
  const [busyConvId, setBusyConvId] = useState<string | null>(null);

  const [theme, setTheme] = useState<"dark" | "light">(initialTheme);
  const [pins, setPins] = useState<string[]>(() =>
    loadJSON<string[]>("dc_pinned", [])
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
  const [apiKeyOpen, setApiKeyOpen] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => localStorage.getItem("dc_sidebar_collapsed") === "1"
  );
  const [profile, setProfile] = useState<Profile | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [homeError, setHomeError] = useState<string | null>(null);

  const menuButtonRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLDivElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const uploadTimerRef = useRef<number | null>(null);
  const activeReplyRef = useRef<{ convId: string; msgId: string } | null>(null);
  // Ids appended during this session, so restored history never re-animates.
  const freshIds = useRef<Set<string>>(new Set());
  const loadedRef = useRef<Set<string>>(new Set());

  /* ----- theme ----- */
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
    localStorage.setItem("dc_theme", theme);
  }, [theme]);

  /* ----- sidebar collapse persistence ----- */
  useEffect(() => {
    localStorage.setItem("dc_sidebar_collapsed", sidebarCollapsed ? "1" : "0");
    const el = sidebarRef.current;
    if (!el) return;
    if (sidebarCollapsed) el.setAttribute("inert", "");
    else el.removeAttribute("inert");
  }, [sidebarCollapsed]);

  const resetWorkspace = useCallback(() => {
    abortRef.current?.abort();
    if (uploadTimerRef.current !== null) {
      window.clearTimeout(uploadTimerRef.current);
      uploadTimerRef.current = null;
    }
    activeReplyRef.current = null;
    setActiveId(null);
    setConversations([]);
    setMessagesByConv({});
    setUsage(null);
    setDocuments([]);
    setProfile(null);
    setSource(null);
    setSidebarOpen(false);
    setSettingsOpen(false);
    setApiKeyOpen(false);
    setStreaming(false);
    setIngesting(false);
    setBusyConvId(null);
    setHomeError(null);
    freshIds.current.clear();
    loadedRef.current.clear();
  }, []);

  /* ----- global 401 handler (expireSession already cleared tokens) ----- */
  useEffect(() => {
    setUnauthorizedHandler(() => resetWorkspace());
    return () => setUnauthorizedHandler(null);
  }, [resetWorkspace]);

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
  const refreshUsage = useCallback(async () => {
    try {
      setUsage(await getUsage());
    } catch {
      /* ignored */
    }
  }, []);

  useEffect(() => {
    if (!auth.isAuthenticated) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await refreshUsage();
    };
    void tick();
    const id = setInterval(tick, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [auth.isAuthenticated, refreshUsage]);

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
          id: m.id,
          role: m.role === "assistant" ? "assistant" : "user",
          content: m.content,
          sources: Array.isArray(m.sources) ? m.sources : undefined,
          followups: Array.isArray(m.followups) ? m.followups : undefined,
          error: m.error ?? undefined,
          status: m.status ?? undefined
        }));
        setMessagesByConv((prev) => ({
          ...prev,
          // An in-session turn may have started while history was loading.
          [activeId]: prev[activeId]?.length ? prev[activeId] : mapped
        }));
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

  const goHome = useCallback(() => {
    setActiveId(null);
    setSource(null);
    setSidebarOpen(false);
    setSettingsOpen(false);
    setApiKeyOpen(false);
  }, []);

  /* ----- chat turn ----- */
  const runTurn = useCallback(
    (
      convId: string,
      text: string,
      opts: { editMessageId?: string; userId?: string } = {}
    ) => {
      const userId = opts.userId ?? crypto.randomUUID();
      const asstId = crypto.randomUUID();
      const userMsg: ChatMessage = {
        id: userId,
        role: "user",
        content: text
      };
      const asstMsg: ChatMessage = {
        id: asstId,
        role: "assistant",
        content: "",
        streaming: true,
        thinking: true
      };

      setMessagesByConv((prev) => {
        const current = prev[convId] ?? [];
        let base = current;
        if (opts.editMessageId) {
          const at = current.findIndex((m) => m.id === opts.editMessageId);
          if (at >= 0) base = current.slice(0, at);
        }
        return { ...prev, [convId]: [...base, userMsg, asstMsg] };
      });
      freshIds.current.add(userId);
      freshIds.current.add(asstId);
      const activityAt = new Date().toISOString();
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId ? { ...c, last_activity_at: activityAt } : c
        )
      );
      setStreaming(true);
      setBusyConvId(convId);

      const controller = new AbortController();
      abortRef.current = controller;
      activeReplyRef.current = { convId, msgId: asstId };

      streamChat(
        {
          conversation_id: convId,
          message: text,
          persona,
          reasoning,
          edit_message_id: opts.editMessageId,
          message_id: userId,
          assistant_message_id: asstId
        },
        (event) => {
          if (event.type === "token") {
            updateMessage(convId, asstId, (m) => ({
              ...m,
              thinking: false,
              content: m.content + event.value
            }));
          } else if (event.type === "sources") {
            updateMessage(convId, asstId, (m) => ({
              ...m,
              sources: event.value
            }));
          } else if (event.type === "followups") {
            updateMessage(convId, asstId, (m) => ({
              ...m,
              followups: event.value
            }));
          } else if (event.type === "done") {
            activeReplyRef.current = null;
            updateMessage(convId, asstId, (m) => ({
              ...m,
              streaming: false,
              thinking: false
            }));
            setStreaming(false);
            setBusyConvId(null);
            void refreshUsage();
          } else if (event.type === "error") {
            activeReplyRef.current = null;
            updateMessage(convId, asstId, (m) => ({
              ...m,
              streaming: false,
              thinking: false,
              status: "error",
              error: event.message
            }));
            setStreaming(false);
            setBusyConvId(null);
            void refreshUsage();
          }
        },
        controller.signal
      ).catch((err) => {
        if (controller.signal.aborted) return;
        activeReplyRef.current = null;
        updateMessage(convId, asstId, (m) => ({
          ...m,
          streaming: false,
          thinking: false,
          status: "error",
          error: err instanceof Error ? err.message : "Stream failed"
        }));
        setStreaming(false);
        setBusyConvId(null);
        void refreshUsage();
      });
    },
    [persona, reasoning, updateMessage, refreshUsage]
  );

  const handleSend = useCallback(
    (text: string) => {
      if (!activeId || streaming || ingesting) return;
      runTurn(activeId, text);
    },
    [activeId, streaming, ingesting, runTurn]
  );

  const handleEditMessage = useCallback(
    (messageId: string, nextText: string) => {
      if (!activeId || streaming || ingesting) return;
      runTurn(activeId, nextText, { editMessageId: messageId, userId: messageId });
    },
    [activeId, streaming, ingesting, runTurn]
  );

  const handleRetry = useCallback(
    (assistantMessageId: string) => {
      if (!activeId || streaming || ingesting) return;
      const msgs = messagesByConv[activeId] ?? [];
      const at = msgs.findIndex((m) => m.id === assistantMessageId);
      if (at <= 0) return;
      const userMsg = msgs[at - 1];
      if (userMsg.role !== "user") return;
      runTurn(activeId, userMsg.content, {
        editMessageId: userMsg.id,
        userId: userMsg.id
      });
    },
    [activeId, streaming, ingesting, messagesByConv, runTurn]
  );

  const handleStop = useCallback(() => {
    abortRef.current?.abort();
    const active = activeReplyRef.current;
    activeReplyRef.current = null;
    if (active) {
      updateMessage(active.convId, active.msgId, (m) => ({
        ...m,
        streaming: false,
        thinking: false,
        status: "stopped"
      }));
    }
    setStreaming(false);
    setBusyConvId(null);
  }, [updateMessage]);

  /* ----- upload ----- */
  const handleUpload = useCallback(
    async (file: File) => {
      if (ingesting) return;
      setHomeError(null);
      const existingId = activeId;
      const tempId = existingId ? null : crypto.randomUUID();
      const convId = existingId ?? tempId!;

      setIngesting(true);
      if (tempId) {
        setConversations((prev) => [
          {
            id: tempId,
            title: file.name,
            document_ids: [],
            created_at: new Date().toISOString(),
            last_activity_at: new Date().toISOString()
          },
          ...prev
        ]);
        setActiveId(tempId);
        setMessagesByConv((prev) => ({ ...prev, [tempId]: [] }));
      }

      const ingestMsgId = crypto.randomUUID();
      const ingestState: IngestionState = {
        steps: INGESTION_STEPS,
        current: 0,
        status: "active"
      };
      appendMessage(convId, {
        id: ingestMsgId,
        role: "assistant",
        content: "",
        ingestion: ingestState
      });

      const failUpload = (message: string) => {
        if (tempId) {
          // No server-side chat exists for a failed launch upload; return to
          // the launch state with the error instead of a dead conversation.
          setConversations((prev) => prev.filter((c) => c.id !== tempId));
          setMessagesByConv((prev) => {
            const next = { ...prev };
            delete next[tempId];
            return next;
          });
          setActiveId((prev) => (prev === tempId ? null : prev));
          loadedRef.current.delete(tempId);
          setHomeError(message);
        } else {
          updateMessage(convId, ingestMsgId, (m) =>
            m.ingestion
              ? {
                  ...m,
                  ingestion: { ...m.ingestion, status: "error", error: message }
                }
              : m
          );
        }
        setIngesting(false);
        void refreshUsage();
      };

      try {
        await streamUpload(
          file,
          (event) => {
            if (event.type === "progress") {
              updateMessage(convId, ingestMsgId, (m) =>
                m.ingestion
                  ? { ...m, ingestion: { ...m.ingestion, current: event.step } }
                  : m
              );
            } else if (event.type === "done") {
              const realId = event.conversation_id;
              const doneAt = new Date().toISOString();
              const intro = event.intro ?? "";
              const followups = event.followups?.length
                ? event.followups
                : undefined;
              // Let the full bar and tick finish before the intro replaces it.
              updateMessage(convId, ingestMsgId, (m) =>
                m.ingestion
                  ? {
                      ...m,
                      ingestion: {
                        ...m.ingestion,
                        current: INGESTION_STEPS.length - 1,
                        status: "done",
                        pageCount: event.page_count,
                        chunkCount: event.chunk_count
                      }
                    }
                  : m
              );
              uploadTimerRef.current = window.setTimeout(
                () => {
                  uploadTimerRef.current = null;
                  const finishIntro = (m: ChatMessage): ChatMessage =>
                    m.id === ingestMsgId
                      ? {
                          ...m,
                          ingestion: undefined,
                          content: intro,
                          followups
                        }
                      : m;
                  if (tempId) {
                    setConversations((prev) => {
                      const filtered = prev.filter(
                        (c) => c.id !== tempId && c.id !== realId
                      );
                      return [
                        {
                          id: realId,
                          title: file.name,
                          document_ids: [event.document_id],
                          created_at: doneAt,
                          last_activity_at: doneAt
                        },
                        ...filtered
                      ];
                    });
                    setMessagesByConv((prev) => {
                      const moved = (prev[tempId] ?? []).map(finishIntro);
                      const next = { ...prev };
                      delete next[tempId];
                      next[realId] = moved;
                      return next;
                    });
                    setActiveId((prev) => (prev === tempId ? realId : prev));
                  } else {
                    setMessagesByConv((prev) => ({
                      ...prev,
                      [convId]: (prev[convId] ?? []).map(finishIntro)
                    }));
                    setConversations((prev) =>
                      prev.map((c) =>
                        c.id === convId
                          ? {
                              ...c,
                              last_activity_at: doneAt,
                              document_ids: Array.from(
                                new Set([
                                  ...(c.document_ids ?? []),
                                  event.document_id
                                ])
                              )
                            }
                          : c
                      )
                    );
                  }
                  setIngesting(false);
                  void refreshUsage();
                  void refreshDocuments();
                },
                reduce ? 250 : 950
              );
            } else if (event.type === "error") {
              failUpload(event.message);
            }
          },
          undefined,
          existingId ?? undefined
        );
      } catch (err) {
        failUpload(err instanceof Error ? err.message : "Upload failed");
      }
    },
    [activeId, ingesting, appendMessage, updateMessage, refreshDocuments, refreshUsage, reduce]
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

  const handleDelete = useCallback(
    async (id: string) => {
      if (activeReplyRef.current?.convId === id) {
        abortRef.current?.abort();
        activeReplyRef.current = null;
        setStreaming(false);
        setBusyConvId(null);
      }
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
      loadedRef.current.delete(id);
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
    resetWorkspace();
  }, [auth, resetWorkspace]);

  // Cross-fade the whole document on theme change where the browser supports it.
  const applyTheme = useCallback(
    (next: "dark" | "light") => {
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
    },
    [reduce]
  );

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId]
  );
  const activeMessages = activeId ? messagesByConv[activeId] ?? [] : [];
  const displayUsage = usage ?? DEFAULT_USAGE;
  const hasKey = byokVerified || !!byok;
  const hasDocuments = (activeConversation?.document_ids.length ?? 0) > 0;

  /* ----- signed-out: landing owns the screen ----- */
  if (!auth.isAuthenticated) {
    return <Landing />;
  }

  const sidebarProps = {
    conversations,
    activeId,
    pins,
    busyId: busyConvId,
    email: auth.email,
    name: profile?.name ?? null,
    onHome: goHome,
    onSelect: setActiveId,
    onNewConversation: goHome,
    onRename: handleRename,
    onTogglePin: handleTogglePin,
    onDelete: handleDelete,
    onOpenSettings: () => setSettingsOpen(true),
    onLogout: handleLogout
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-canvas">
      <div
        ref={sidebarRef}
        className={cn(
          "hidden flex-none overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:block",
          sidebarCollapsed ? "w-0" : "w-[264px]"
        )}
        aria-hidden={sidebarCollapsed}
      >
        <Sidebar
          {...sidebarProps}
          onCollapse={() => setSidebarCollapsed(true)}
        />
      </div>

      <DrawerShell
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
        title="Conversations"
        returnFocusRef={menuButtonRef}
      >
        <Sidebar {...sidebarProps} onClose={() => setSidebarOpen(false)} />
      </DrawerShell>

      <div className="flex min-w-0 flex-1">
        <main className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 flex-none items-center gap-2 bg-canvas px-3 sm:px-5">
            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="icon-btn lg:hidden"
              aria-label="Open conversations"
            >
              <MenuIcon className="h-4 w-4" />
            </button>
            {sidebarCollapsed && (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                className="icon-btn hidden lg:inline-flex"
                aria-label="Expand sidebar"
                title="Expand sidebar"
              >
                <SidebarExpandIcon className="h-4 w-4" strokeWidth={1.75} />
              </button>
            )}

            {activeConversation ? (
              <h1
                className="min-w-0 flex-1 truncate text-[15px] font-semibold tracking-[-0.01em] text-ink sm:text-[16px]"
                title={activeConversation.title}
              >
                {activeConversation.title}
              </h1>
            ) : (
              // The rail already carries the wordmark on desktop; only mobile
              // needs it back in the header.
              <button
                type="button"
                onClick={goHome}
                aria-label="DocuChat AI home"
                className="-ml-1 flex min-h-10 min-w-0 flex-1 items-center rounded-xl px-1 transition-colors hover:bg-surface-2 lg:hidden"
              >
                <Brand />
              </button>
            )}
            <span className="hidden flex-1 lg:block" />

            {activeConversation &&
              activeConversation.document_ids.length > 0 && (
                <ChatDocumentsMenu
                  conversation={activeConversation}
                  documents={documents}
                />
              )}
          </header>

          {activeId ? (
            <ChatView
              key={activeId}
              conversationId={activeId}
              messages={activeMessages}
              freshIds={freshIds.current}
              hasDocuments={hasDocuments}
              busy={streaming || ingesting}
              onSourceClick={setSource}
              onEditMessage={handleEditMessage}
              onRetry={handleRetry}
              onFollowupSelect={handleSend}
            />
          ) : (
            <Home onUpload={handleUpload} error={homeError} />
          )}

          {activeId && (
            <Composer
              streaming={streaming}
              ingesting={ingesting}
              usage={displayUsage}
              canSend={!streaming && !ingesting}
              hasDocuments={hasDocuments}
              reasoning={reasoning}
              persona={persona}
              hasKey={hasKey}
              onSend={handleSend}
              onStop={handleStop}
              onUpload={handleUpload}
              onReasoningChange={handleReasoningChange}
              onPersonaChange={handlePersonaChange}
              onOpenApiKey={() => setApiKeyOpen(true)}
            />
          )}
        </main>

        <SourcePanel source={source} onClose={() => setSource(null)} />
      </div>

      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        email={auth.email}
        name={profile?.name ?? null}
        hasKey={hasKey}
        theme={theme}
        onThemeChange={applyTheme}
        onNameSave={handleNameSave}
        onKeySave={handleKeySave}
        onKeyClear={handleKeyClear}
        onLogout={handleLogout}
      />

      <ApiKeyDialog
        open={apiKeyOpen}
        onOpenChange={setApiKeyOpen}
        hasKey={hasKey}
        onKeySave={handleKeySave}
        onKeyClear={handleKeyClear}
      />
    </div>
  );
}
