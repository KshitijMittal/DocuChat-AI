"""
DocuChat-AI RAG pipeline: parent-child chunking, Gemini embeddings with
rate-limit pacing, hybrid search (pgvector + full-text via RRF), and Gemini
response streaming.

Import from submodules:
    from rag.chunker import chunk_document
    from rag.embedder import GeminiEmbedder
    from rag.retriever import HybridRetriever
    from rag.generator import GeminiGenerator
"""
