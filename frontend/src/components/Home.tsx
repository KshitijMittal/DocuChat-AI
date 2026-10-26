import { NewChatIcon } from "./icons";

interface Props {
  name: string | null;
  email: string | null;
  onNewConversation: () => void;
}

function greeting(): string {
  const h = new Date().getHours();
  if (h < 12) return "Good morning";
  if (h < 17) return "Good afternoon";
  return "Good evening";
}

export default function Home({ name, email, onNewConversation }: Props) {
  const displayName =
    name || (email ? email.split("@")[0] : "there");

  return (
    <div className="flex h-full flex-col items-center justify-center px-4 text-center">
      <div className="text-3xl font-semibold text-ink dark:text-white">
        {greeting()}, {displayName}!
      </div>
      <p className="mt-2 max-w-md text-sm text-muted dark:text-slate-400">
        Ask questions about your documents, or start a new conversation to begin
        chatting with cited answers.
      </p>
      <button
        onClick={onNewConversation}
        className="mt-6 inline-flex items-center gap-2 rounded-input bg-primary px-5 py-2.5 text-sm font-medium text-white hover:bg-blue-700"
      >
        <NewChatIcon />
        New Conversation
      </button>
    </div>
  );
}
