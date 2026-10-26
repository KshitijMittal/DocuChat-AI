# App Flow - DocuChat-AI

This document outlines the user journey and system logic flow for DocuChat-AI,
delivered through the React SPA + FastAPI backend (replacing the prior Chainlit
interface).

## 1. Landing & Authentication
1. **Initial View**: A clean login/landing screen (React).
2. **Access Choice**:
   - **Demo Mode**: Uses the owner's provided API key (subject to strict rate limits).
   - **BYOK (Bring Your Own Key)**: User supplies their own Google Gemini key in Settings after login.
3. **Identity**: Email/password login via Supabase Auth through `POST /auth/login`. On first use, the backend auto-signs-up the account (same behavior as before). The returned JWT is stored client-side and sent as `Authorization: Bearer` on subsequent requests.

## 2. Document Ingestion Flow
1. **Upload**: User clicks the **➕** in the composer (or "New Conversation" in the sidebar) and selects a PDF file (max 50MB).
2. **Asynchronous Processing (Status Stepper)**:
   - The backend `/documents/upload` runs PyMuPDF extraction + LangChain parent-child chunking + Gemini embeddings, storing vectors in Supabase pgvector.
   - The UI displays progress: "Extracting Text" → "Chunking" → "Generating Embeddings" → "Storing in Database" → "Initialising RAG" → "✅ Ready".
3. **Confirmation**: A "Ready to go" card unlocks the chat input.

## 3. Query & Response Loop
1. **User Input**: User types a question in the composer; optional Reasoning (Strict/Balanced/Creative) and Persona (Formal/Friendly/Minimalist) are chosen in Settings.
2. **Retrieval Phase**:
   - UI shows a subtle "Searching sources…" state.
   - Backend performs Hybrid Search (RRF) combining vector similarity and keyword matching.
   - Top 5 relevant "Child" chunks are retrieved, and their "Parent" context is reconstructed.
3. **Generation Phase**:
   - `POST /api/chat` streams the response token-by-token via SSE, using the selected Persona/Reasoning.
   - In-text footnotes (e.g., [1]) are inserted during streaming.
4. **Citation Interaction**:
   - User clicks a footnote / source chip to see a preview of the source text in the right side panel.

## 4. Conversation Management
1. **New Chat**: User clicks "New Conversation" to start fresh (document context carries over).
2. **History Panel**: Sidebar lists past conversations with inline **✏️ rename · 📌 pin · 🗑️ delete** actions; pinned items sort first. Clicking a conversation loads *only* its messages — the transcript is cleanly switched (no mixing of chats).
3. **Deletion**: User can delete conversations (cascades to messages) and documents (cascades to chunks).

## 5. Session Termination
1. **Logout**: Clears the JWT; documents remain in Supabase tied to the user.
2. **Reconnect**: On next login, all prior documents and conversations are restored.
