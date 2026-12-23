import { useState } from "react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import type { Conversation } from "../lib/types";
import { cn } from "../lib/cn";
import Brand from "./Brand";
import { ConfirmDialog, RenameDialog } from "./dialogs";
import {
  ChevronDownIcon,
  CloseIcon,
  LogoutIcon,
  MoreIcon,
  NewChatIcon,
  PencilIcon,
  PinIcon,
  SettingsIcon,
  SidebarCollapseIcon,
  SpinnerIcon,
  TrashIcon,
  UnpinIcon
} from "./icons";

const CATEGORY_ORDER = ["Today", "Yesterday", "Previous 7 Days", "Older"];

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function categoryOf(activityAt: string): string {
  const now = new Date();
  const today = startOfDay(now);
  const yesterday = startOfDay(now);
  yesterday.setDate(today.getDate() - 1);
  const sevenDaysAgo = startOfDay(now);
  sevenDaysAgo.setDate(today.getDate() - 7);
  const d = new Date(activityAt);
  if (Number.isNaN(d.getTime())) return "Older";
  if (d >= today) return "Today";
  if (d >= yesterday) return "Yesterday";
  if (d >= sevenDaysAgo) return "Previous 7 Days";
  return "Older";
}

function activityOf(c: Conversation): string {
  return c.last_activity_at ?? c.created_at;
}

interface Props {
  conversations: Conversation[];
  activeId: string | null;
  pins: string[];
  email: string | null;
  name?: string | null;
  /** Conversation currently waiting on or receiving an assistant reply. */
  busyId?: string | null;
  onHome: () => void;
  onSelect: (id: string) => void;
  onNewConversation: () => void;
  onRename: (id: string, title: string) => void;
  onTogglePin: (id: string) => void;
  onDelete: (id: string) => void;
  onOpenSettings: () => void;
  onLogout: () => void;
  onClose?: () => void;
  onCollapse?: () => void;
}

export default function Sidebar({
  conversations,
  activeId,
  pins,
  email,
  name = null,
  busyId = null,
  onHome,
  onSelect,
  onNewConversation,
  onRename,
  onTogglePin,
  onDelete,
  onOpenSettings,
  onLogout,
  onClose,
  onCollapse
}: Props) {
  const [renameTarget, setRenameTarget] = useState<Conversation | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Conversation | null>(null);

  const byDateDesc = [...conversations].sort(
    (a, b) =>
      new Date(activityOf(b)).getTime() - new Date(activityOf(a)).getTime()
  );
  const pinnedItems = byDateDesc.filter((c) => pins.includes(c.id));
  const restItems = byDateDesc.filter((c) => !pins.includes(c.id));

  const groups: { label: string; items: Conversation[] }[] = [];
  if (pinnedItems.length) {
    groups.push({ label: "Pinned", items: pinnedItems });
  }
  for (const label of CATEGORY_ORDER) {
    const items = restItems.filter((c) => categoryOf(activityOf(c)) === label);
    if (items.length) groups.push({ label, items });
  }

  const displayName = name?.trim() || "Account";
  const initial =
    (name?.trim()?.[0] ?? email?.[0] ?? "?").toUpperCase();

  return (
    <aside className="flex h-full w-[264px] flex-none flex-col bg-surface">
      <div className="flex h-14 flex-none items-center justify-between px-3">
        <button
          type="button"
          onClick={() => {
            onHome();
            onClose?.();
          }}
          aria-label="DocuChat AI home"
          className="-ml-1 flex h-10 items-center rounded-lg px-1.5 transition-colors hover:bg-surface-2"
        >
          <Brand />
        </button>
        {onCollapse && (
          <button
            type="button"
            onClick={onCollapse}
            className="icon-btn -mr-1.5"
            aria-label="Collapse sidebar"
            title="Collapse sidebar"
          >
            <SidebarCollapseIcon className="h-4 w-4" strokeWidth={1.75} />
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="icon-btn -mr-2"
            aria-label="Close conversations"
          >
            <CloseIcon className="h-4 w-4" />
          </button>
        )}
      </div>

      <div className="flex-none px-2.5 pb-2 pt-3">
        <button
          type="button"
          onClick={onNewConversation}
          className="btn btn-primary w-full justify-start px-2.5"
        >
          <NewChatIcon className="h-4 w-4 flex-none" strokeWidth={2} />
          New conversation
        </button>
      </div>

      <nav className="min-h-0 flex-1 overflow-y-auto px-2 pb-2">
        {groups.length === 0 && (
          <p className="px-2 py-6 text-center text-xs leading-relaxed text-ink-3">
            No conversations yet.
            <br />
            Upload a document to start one.
          </p>
        )}

        {groups.map((group) => (
          <div key={group.label} className="mb-3">
            <h2 className="label px-2 pb-1 pt-2">{group.label}</h2>
            {group.items.map((c) => {
              const pinned = pins.includes(c.id);
              const isActive = c.id === activeId;
              return (
                <div
                  key={c.id}
                  className={cn(
                    "group flex h-10 items-center rounded-xl pr-1 transition-colors",
                    isActive ? "bg-surface-2" : "hover:bg-surface-2"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(c.id);
                      onClose?.();
                    }}
                    aria-current={isActive ? "page" : undefined}
                    className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-xl pl-2.5 text-left"
                    title={c.title}
                  >
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-[5px] w-[5px] flex-none rounded-full transition-colors",
                        isActive ? "bg-accent" : "bg-transparent"
                      )}
                    />
                    <span
                      className={cn(
                        "truncate text-[13.5px] leading-none",
                        isActive ? "text-ink" : "text-ink-2"
                      )}
                    >
                      {c.title}
                    </span>
                    {busyId === c.id && (
                      <span
                        role="status"
                        aria-label={`Generating response in ${c.title}`}
                        title="Generating response…"
                        className="ml-auto flex flex-none items-center pr-1"
                      >
                        <SpinnerIcon
                          className="h-3.5 w-3.5 animate-spin text-accent-text"
                          strokeWidth={2}
                          aria-hidden="true"
                        />
                      </span>
                    )}
                  </button>

                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger asChild>
                      <button
                        type="button"
                        className="row-action icon-btn h-10 w-10"
                        aria-label={`Actions for ${c.title}`}
                      >
                        <MoreIcon className="h-3.5 w-3.5" />
                      </button>
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Portal>
                      <DropdownMenu.Content
                        align="end"
                        sideOffset={4}
                        className="menu z-50 w-44 rounded-2xl border border-line bg-surface p-1.5 shadow-float"
                        style={{
                          transformOrigin:
                            "var(--radix-dropdown-menu-content-transform-origin)"
                        }}
                      >
                        <DropdownMenu.Item
                          className="menu-item"
                          onSelect={() => onTogglePin(c.id)}
                        >
                          {pinned ? (
                            <UnpinIcon className="h-3.5 w-3.5" />
                          ) : (
                            <PinIcon className="h-3.5 w-3.5" />
                          )}
                          {pinned ? "Unpin" : "Pin to top"}
                        </DropdownMenu.Item>
                        <DropdownMenu.Item
                          className="menu-item"
                          onSelect={() => setRenameTarget(c)}
                        >
                          <PencilIcon className="h-3.5 w-3.5" />
                          Rename
                        </DropdownMenu.Item>
                        <DropdownMenu.Separator className="my-1 h-px bg-line" />
                        <DropdownMenu.Item
                          className="menu-item text-danger"
                          onSelect={() => setDeleteTarget(c)}
                        >
                          <TrashIcon className="h-3.5 w-3.5" />
                          Delete
                        </DropdownMenu.Item>
                      </DropdownMenu.Content>
                    </DropdownMenu.Portal>
                  </DropdownMenu.Root>
                </div>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="flex-none border-t border-line p-2">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex h-10 w-full items-center gap-2 rounded-xl px-2.5 text-ink-2 transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <SettingsIcon className="h-4 w-4 flex-none" />
          <span className="text-[13.5px]">Settings</span>
        </button>

        <DropdownMenu.Root>
          <DropdownMenu.Trigger asChild>
            <button
              type="button"
              className="account-trigger mt-0.5 flex min-h-12 w-full cursor-pointer items-center gap-2.5 rounded-xl px-2 py-1.5 text-left"
              aria-label={`Account menu for ${displayName}, ${email ?? "signed out"}`}
              title="Account menu"
            >
              <span
                aria-hidden="true"
                className="flex h-7 w-7 flex-none items-center justify-center rounded-full border border-line bg-surface-2 text-[11px] font-semibold text-ink-2"
              >
                {initial}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12.5px] font-medium leading-tight text-ink">
                  {displayName}
                </span>
                <span className="mt-0.5 block truncate text-2xs leading-tight text-ink-3">
                  {email ?? "Signed out"}
                </span>
              </span>
              <ChevronDownIcon
                className="account-chevron h-3.5 w-3.5 flex-none text-ink-3"
                aria-hidden="true"
              />
            </button>
          </DropdownMenu.Trigger>
          <DropdownMenu.Portal>
            <DropdownMenu.Content
              side="top"
              align="start"
              sideOffset={6}
              className="menu z-50 w-60 rounded-2xl border border-line bg-surface p-1.5 shadow-float"
              style={{
                transformOrigin:
                  "var(--radix-dropdown-menu-content-transform-origin)"
              }}
            >
              <DropdownMenu.Item
                className="menu-item text-danger"
                onSelect={onLogout}
              >
                <LogoutIcon className="h-3.5 w-3.5" />
                Sign out
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu.Portal>
        </DropdownMenu.Root>
      </div>

      <RenameDialog
        open={!!renameTarget}
        initial={renameTarget?.title ?? ""}
        onOpenChange={(open) => !open && setRenameTarget(null)}
        onSave={(title) => renameTarget && onRename(renameTarget.id, title)}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete conversation"
        description={`"${deleteTarget?.title ?? ""}" and its messages will be removed. This cannot be undone.`}
        confirmLabel="Delete"
        destructive
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        onConfirm={() => deleteTarget && onDelete(deleteTarget.id)}
      />
    </aside>
  );
}
