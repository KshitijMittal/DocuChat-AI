export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user_id: string;
  email: string;
}

export interface Conversation {
  id: string;
  title: string;
  document_ids: string[];
  created_at: string;
  /** Latest message time (falls back to created_at for empty chats). */
  last_activity_at?: string;
}

export interface DocumentItem {
  id: string;
  filename: string;
  total_pages: number;
  total_chunks: number;
  created_at: string;
}

export interface DocumentPreviewPage {
  page_num: number;
  text: string;
}

export interface DocumentPreview extends DocumentItem {
  pages: DocumentPreviewPage[];
}

export interface Profile {
  email: string;
  has_byok: boolean;
  name: string | null;
}

export interface Usage {
  tpm: number;
  rpm: number;
  rpd: number;
  tpm_limit: number;
  rpm_limit: number;
  rpd_limit: number;
}

export interface Source {
  index: number;
  document_id?: string;
  filename: string;
  page_num: number;
  score: number;
  content: string;
}

export type ChatEventType =
  | { type: "token"; value: string }
  | { type: "sources"; value: Source[] }
  | { type: "followups"; value: string[] }
  | { type: "done" }
  | { type: "error"; message: string };

export type UploadEventType =
  | { type: "progress"; step: number }
  | {
      type: "done";
      document_id: string;
      conversation_id: string;
      page_count: number;
      chunk_count: number;
      intro?: string;
      followups?: string[];
      intro_message_id?: string;
    }
  | { type: "error"; message: string };

export type Reasoning = "Strict" | "Balanced" | "Creative";
export type Persona = "Formal" | "Friendly" | "Minimalist";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  followups?: string[];
  streaming?: boolean;
  /** Waiting for the first token of this answer. */
  thinking?: boolean;
  /** Assistant turn ended by an error or by the user stopping it. */
  status?: "stopped" | "error";
  error?: string;
  ingestion?: IngestionState;
}

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[] | null;
  followups?: string[] | null;
  error?: string | null;
  status?: "stopped" | "error" | null;
  created_at?: string;
}

export interface IngestionState {
  steps: string[];
  current: number;
  status: "active" | "done" | "error";
  error?: string;
  documentId?: string;
  conversationId?: string;
  pageCount?: number;
  chunkCount?: number;
}

export interface ChatRequest {
  conversation_id: string;
  message: string;
  persona: string;
  reasoning: string;
  /** User message being replaced; its turn and everything after is discarded. */
  edit_message_id?: string | null;
  /** Client-generated ids so optimistic messages match persisted rows. */
  message_id?: string;
  assistant_message_id?: string;
}
