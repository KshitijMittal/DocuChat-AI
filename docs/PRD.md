# Product Requirements Document (PRD) - DocuChat-AI

## 1. Vision & Purpose
DocuChat-AI is a retrieval-augmented generation (RAG) application for asking questions about PDFs. It uses a Bring Your Own Key (BYOK) model so users can supply their own Gemini API key while the owner's key covers the free demo. The product is a React + TypeScript single-page frontend and a FastAPI (Python) backend that wraps the RAG engine, deployed as a single Docker container on Render's free web service tier.

## 2. Core Value Propositions
- **Zero-Cost Operation**: Runs on free-tier infrastructure (Render, Supabase, Google Gemini).
- **Grounded Answers**: Answers are limited to retrieved context and include inline citations with source excerpts, page numbers, and relevance scores.
- **Flexibility**: Users can bring their own Gemini API key instead of using the shared demo key.
- **Privacy**: Per-user accounts and database Row-Level Security isolate documents and chat history.

## 3. User Personas
- **The Researcher**: Needs deep, citation-heavy analysis of scientific papers.
- **The Professional**: Requires quick extraction of clauses from contracts or data from reports.
- **The Casual Learner**: Wants to summarize books or manuals in a friendly, conversational tone.

## 4. Functional Requirements
### 4.1 User Management & Privacy
- **Authentication**: Email/password and Google sign-in via Supabase Auth.
- **Multi-Tenancy**: Database Row-Level Security isolates documents, chunks, conversations, and messages per user.
- **Session Management**: Persistent chat sessions allowing users to resume conversations.

### 4.2 Ingestion & Processing
- **PDF Upload**: Support for files up to 50MB.
- **Hybrid Indexing**: Combination of vector embeddings and keyword matching for technical precision.
- **Parent-Child Chunking**: Maintains hierarchical context for better retrieval accuracy.

### 4.3 Conversational Capabilities
- **Streaming Responses**: Real-time token-by-token generation.
- **Citation System**: Inline footnotes [1] mapped to source excerpts.
- **Persona Modes**: Formal, Friendly, Minimalist response styles.
- **Mode Toggle**: Strict, Balanced, or Creative reasoning levels.

## 5. Non-Functional Requirements
- **Cost Efficiency**: $0/month via free-tier services.
- **Latency**: Responses begin streaming within 2s of query.
- **Scalability**: Supports concurrent users via async architecture.
- **Sustainability**: Keep-alive pings prevent Render spin-down (UptimeRobot) and Supabase DB hibernation (GitHub Actions heartbeat).

## 6. Success Metrics
- **Retrieval Accuracy**: >90% top-5 chunk relevance.
- **User Retention**: 40% weekly return rate.
- **Cost**: $0 infrastructure spend.

## 7. Out-of-Scope
- Real-time collaborative editing.
- Native mobile apps (web-responsive only).
- Fine-tuning proprietary models.