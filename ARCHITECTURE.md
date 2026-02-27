# 🏗️ System Architecture & Data Flow

This document explains exactly how data moves through our Banking RAG system.

## 1. High-Level Concept
The system is divided into two main parts: **Ingestion** (Learning) and **Retrieval** (Answering).

```mermaid
graph TD
    A[New CSV File] -->|Watcher| B[Pipeline Ingest]
    B -->|Checksum Check| C{Has changed?}
    C -->|Yes| D[OpenAI Embedder]
    D --> E[(Postgres pgvector)]
    E -->|Search| F[Retriever]
    F --> G[User Answer]
```

---

## 2. The Components

### 🧠 The Embedder (`src/embeddings/index.ts` & `src/providers/embeddings.ts`)
The Embedder is the "translator." It takes human words and turns them into a list of numbers (Vectors).
- **Multi-Provider**: We support both **Google Gemini** (Default) and **OpenAI**. 
- **Dynamic Dims**: Gemini uses 768 dimensions, OpenAI uses 1536. The system adjusts automatically!
- **Checksum Logic**: We calculate a unique ID (fingerprint) for every Q&A pair. If the text hasn't changed, we don't spend money re-embedding it.
- **Batching**: We send rows efficiently to the AI providers.

### 🔍 The Retriever (`src/retriever/index.ts`)
The Retriever is the "librarian." 
- When a user asks: *"How do I block my card?"*, the retriever turns that question into numbers too.
- It then asks the Database: *"Find me the top 5 rows where the numbers are most similar to these numbers."*
- It uses **Cosine Similarity** (math) to find the best match.

---

## 3. The Data Flow (The "Pipe")

### Step A: Ingestion Pipeline
1. **Watch**: `chokidar` sees a file added to `Dummy_data/`.
2. **Dedup**: The system checks if the row is already in the DB.
3. **Embed**: Unseen rows are sent to OpenAI.
4. **Store**: Results are saved in `chatbot_embeddings`.

### Step B: Observability (Monitoring)
- **Local Logs**: Every step is written to `logs/pipeline.log`.
- **LangSmith**: Every API call is traced online so you can debug "why" the AI picked a certain answer.

---

## 4. Database Schema
- **`banking_chatbot`**: Stores the raw text (Query and Response).
- **`chatbot_embeddings`**: Stores the math (Vector) and a link back to the text.

---
[Return to Main README](./README.md)
