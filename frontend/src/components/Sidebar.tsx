import { useEffect, useState } from "react";
import type { Conversation } from "../lib/types";
import { NewChatIcon, SettingsIcon } from "./icons";

const CATEGORY_ORDER = ["Today", "Yesterday", "Previous 7 Days", "Older"];

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function categoryOf(createdAt: string): string {
  const now = new Date();
  const today = startOfDay(now);
  const yesterday = startOfDay(now);
  yesterday.setDate(today.getDate() - 1);
  const sevenDaysAgo = startOfDay(now);
  sevenDaysAgo.setDate(today.getDate() - 7);
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return "Older";
  if (d >= today) return "Today";
  if (d >= yesterday) return "Yesterday";
  if (d >= sevenDaysAgo) return "Previous 7 Days";
  return "Older";
}

interface Props {
  conversations: Conversation[];
  activeId: string | null;
  pins: string[];
  expanded?: boolean;
  onSelect: (id: string) => void;
  onNewConversation: () => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSettings: () => void;
  onClose?: () => void;
}

export default function Sidebar({
  conversations,
  activeId,
  pins,
  expanded,
  onSelect,
  onNewConversation,
  onRename,
  onTogglePin,
  onDelete,
  onOpenSettings,
  onClose
}: Props) {
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);

  // Close the 3-dots menu on any outside click.
  useEffect(() => {
    if (!openMenuId) return;
    const onDown = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-menu]")) {
        setOpenMenuId(null);
      }
    };
    window.addEventListener("mousedown", onDown);
    return () => window.removeEventListener("mousedown", onDown);
  }, [openMenuId]);

  const byDateDesc = [...conversations].sort((a, b) =>
    b.created_at.localeCompare(a.created_at)
  );
  const pinnedItems = byDateDesc.filter((c) => pins.includes(c.id));
  const restItems = byDateDesc.filter((c) => !pins.includes(c.id));

  const groups: { label: string; items: Conversation[] }[] = [];
  if (pinnedItems.length) {
    groups.push({ label: "Pinned", items: pinnedItems });
  }
  for (const label of CATEGORY_ORDER) {
    const items = restItems.filter((c) => categoryOf(c.created_at) === label);
    if (items.length) groups.push({ label, items });
  }

  const renderItem = (c: Conversation) => {
    const pinned = pins.includes(c.id);
    const isActive = c.id === activeId;
    const menuOpen = openMenuId === c.id;
    return (
      <div
        key={c.id}
        className={
          "group/item relative mb-3 flex items-center gap-1 rounded-input px-2 py-2 " +
          (isActive
            ? "bg-primary/10 dark:bg-primary/20"
            : "hover:bg-slate-100 dark:hover:bg-slate-800")
        }
      >
        <button
          onClick={() => {
            onSelect(c.id);
            onClose?.();
          }}
          className="min-w-0 flex-1 truncate text-left text-sm text-ink dark:text-slate-100"
          title={c.title}
        >
          {c.title}
        </button>
        <button
          data-menu
          onClick={() =>
            setOpenMenuId((prev) => (prev === c.id ? null : c.id))
          }
          title="More"
          className="px-1 text-lg leading-none opacity-0 group-hover/item:opacity-60 hover:opacity-100"
        >
          ⋮
        </button>

        {menuOpen && (
          <div
            data-menu
            className="absolute right-2 top-full z-20 mt-1 w-36 rounded-input border border-slate-200 bg-white py-1 text-sm shadow-float dark:border-slate-700 dark:bg-slate-800"
          >
            <button
              onClick={() => {
                onTogglePin(c.id);
                setOpenMenuId(null);
              }}
              className="block w-full px-3 py-1.5 text-left text-ink hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              {pinned ? "📌 Unpin" : "📌 Pin"}
            </button>
            <button
              onClick={() => {
                const t = prompt("Rename conversation", c.title);
                if (t && t.trim()) onRename(c.id, t.trim());
                setOpenMenuId(null);
              }}
              className="block w-full px-3 py-1.5 text-left text-ink hover:bg-slate-100 dark:text-slate-100 dark:hover:bg-slate-700"
            >
              ✏️ Rename
            </button>
            <button
              onClick={() => {
                if (confirm(`Delete "${c.title}"? This cannot be undone.`))
                  onDelete(c.id);
                setOpenMenuId(null);
              }}
              className="block w-full px-3 py-1.5 text-left text-danger hover:bg-slate-100 dark:hover:bg-slate-700"
            >
              🗑️ Delete
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <aside
      className={
        "group flex h-full flex-col overflow-hidden border-r border-slate-200 bg-surface transition-all duration-200 dark:border-slate-800 dark:bg-slate-900 " +
        (expanded ? "w-72" : "w-16 hover:w-72")
      }
    >
      <div className="p-3">
        <button
          onClick={() => {
            onNewConversation();
            onClose?.();
          }}
          title="New Conversation"
          className="flex w-full items-center gap-2 rounded-input bg-primary px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          <NewChatIcon className="flex-none" />
          <span className="hidden whitespace-nowrap group-hover:inline">
            New Conversation
          </span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-2">
        <div className="hidden group-hover:block">
          {groups.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-muted dark:text-slate-500">
              No conversations yet.
            </p>
          )}
          {groups.map((group) => (
            <div key={group.label}>
              <h4 className="px-2 py-2 text-xs font-semibold uppercase tracking-wide text-muted dark:text-slate-500">
                {group.label}
              </h4>
              {group.items.map((c) => renderItem(c))}
            </div>
          ))}
        </div>
      </div>

      <div className="flex items-center border-t border-slate-200 p-3 dark:border-slate-800">
        <button
          onClick={() => {
            onOpenSettings();
            onClose?.();
          }}
          title="Settings"
          className="flex w-full items-center gap-2 rounded-input px-2 py-1 text-sm text-muted hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <SettingsIcon className="flex-none" />
          <span className="hidden group-hover:inline">Settings</span>
        </button>
      </div>
    </aside>
  );
}
