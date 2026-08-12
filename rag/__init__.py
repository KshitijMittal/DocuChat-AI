"""
DocuChat-AI RAG Pipeline.

A production-grade Retrieval-Augmented Generation pipeline with:
    - Parent-child chunking for precision + context
    - Gemini embeddings (768-dim) with batched rate-limit handling
    - Hybrid search (vector + keyword) with Reciprocal Rank Fusion
    - Streaming response generation with conversation history

Import directly from submodules:
    from rag.chunker import chunk_document
    from rag.embedder import GeminiEmbedder
    from rag.retriever import HybridRetriever
    from rag.generator import GeminiGenerator
"""
