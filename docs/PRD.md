# Product Requirements Document (PRD) - DocuChat-AI

## 1. Vision & Purpose
DocuChat-AI is a professional-grade, retrieval-augmented generation (RAG) platform designed to bridge the gap between complex documents and human understanding. It provides a modular, multi-user environment for users to extract insights from PDFs with absolute precision using a "Bring Your Own Key" (BYOK) model to ensure 100% free operation for the provider. The product is delivered as a **custom web application** — a React + TypeScript single-page frontend backed by a FastAPI (Python) service layer that wraps the RAG engine — deployed as a single Docker container on Render (Free web service), entirely on free tiers.

## 2. Core Value Propositions
- **Zero-Cost Operation**: Built entirely on free-tier infrastructure (Render, Supabase, Google Gemini).
- **Accuracy & Trust**: Eliminates hallucinations through strict context grounding, hybrid search, and in-text citations.
- **Flexibility**: Modular AI provider support allowing users to use their own API keys for Gemini, OpenAI, or Groq.
- **Privacy**: Individual user accounts ensure document isolation and private chat history.

## 3. User Personas
- **The Researcher**: Needs deep, citation-heavy analysis of scientific papers.
- **The Professional**: Requires quick extraction of clauses from contracts or data from reports.
- **The Casual Learner**: Wants to summarize books or manuals in a friendly, conversational tone.

## 4. Functional Requirements
### 4.1 User Management & Privacy
- **Authentication**: Secure login/signup via Supabase Auth (Email/Social).
- **Multi-Tenancy**: Strict isolation of documents and chat history between users.
- **Session Management**: Persistent chat sessions allowing users to resume conversations.

### 4.2 Ingestion & Processing
- **PDF Upload**: Support for files up to 50MB.
- **Hybrid Indexing**: Combination of vector embeddings and keyword matching for technical precision.
- **Parent-Child Chunking**: Maintains hierarchical context for better retrieval accuracy.

### 4.3 Conversational Capabilities
- **Streaming Responses**: Real-time token-by-token generation.
- **Citation System**: Inline footnotes [1] mapped to source excerpts.
- **Persona Modes**: Formal, Friendly, Minimalist response styles.
- **Mode Toggle**: Strict vs. Creative reasoning levels.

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