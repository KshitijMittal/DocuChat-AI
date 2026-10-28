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
}

export interface DocumentItem {
  id: string;
  filename: string;
  total_pages: number;
  total_chunks: number;
  created_at: string;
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
  filename: string;
  page_num: number;
  score: number;
  content: string;
}

export type ChatEventType =
  | { type: "token"; value: string }
  | { type: "sources"; value: Source[] }
  | { type: "done" }
  | { type: "error"; message: string };

export type UploadEventType =
  | { type: "progress"; step: number }
  | { type: "done"; document_id: string; conversation_id: string; page_count: number; chunk_count: number }
  | { type: "error"; message: string };

export type Reasoning = "Strict" | "Balanced" | "Creative";
export type Persona = "Formal" | "Friendly" | "Minimalist";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources?: Source[];
  streaming?: boolean;
  error?: string;
  ingestion?: IngestionState;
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
}
