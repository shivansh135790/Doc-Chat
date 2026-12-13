# DocChat

> Upload PDFs and chat with them using streaming, page-level cited answers powered by RAG, hybrid search, and reranking.

<!-- Add your live demo link or demo GIF here -->
<!-- ![DocChat Demo](./docs/demo.gif) -->

## Architecture

```text
Next.js (React, TypeScript, Tailwind) ──► FastAPI Backend ──► PostgreSQL + pgvector
  Editorial Landing & WebGL/3D UI           JWT Auth (HS256)    users, documents,
  PDF Upload & Document Library             PyMuPDF Ingestion   chunks (HNSW + GIN FTS),
  SSE Streaming Chat + Citations            Hybrid RRF + Rerank conversations, messages
                                                 │
                                                 └──► OpenAI / Anthropic LLM & Embeddings
```

## Features

- **JWT Authentication & Per-User Isolation** — `bcrypt` password hashing, HS256 bearer tokens, and strict `user_id` scoping on every document, chunk, and conversation query.
- **PDF Ingestion Pipeline** — Page-by-page extraction via PyMuPDF, ~500-token overlapping chunks (75-token overlap) retaining 1-indexed page numbers, batched embeddings, and validation for invalid, empty, scanned, or >20 MB PDFs.
- **Hybrid Search + Reranking** — Combines `pgvector` cosine similarity (HNSW index) with PostgreSQL full-text search (`to_tsvector` / `plainto_tsquery`) via Reciprocal Rank Fusion (RRF), then reranks the top 20 candidates down to 5.
- **Grounded SSE Streaming Chat** — Token-by-token Server-Sent Events with inline document/page citations, source snippet cards, low-similarity fallback (`"I couldn't find this in your documents."`), per-user TTL query caching, and latency/token cost logging.
- **50-Question Retrieval Evaluation Suite** — Reproducible benchmark in `backend/eval/run_eval.py` comparing vector-only, hybrid RRF, and hybrid + rerank.
- **Editorial Frontend UI** — Next.js App Router with light/dark theme tokens, drag-and-drop upload, streaming chat with stop/copy/regenerate controls, and interactive WebGL/Canvas/3D visual effects.

## Tech Stack

| Layer | Technologies |
|-------|-------------|
| **Frontend** | Next.js 15, React 19, TypeScript, Tailwind CSS, `react-markdown`, `react-dropzone`, `zod` |
| **Backend** | Python, FastAPI, SQLAlchemy 2.0, Pydantic v2, PyMuPDF, PyJWT, `bcrypt`, OpenAI & Anthropic SDKs |
| **Database** | PostgreSQL 16 + `pgvector` (HNSW cosine index + GIN full-text index) |
| **Infra & QA** | Docker, Docker Compose, `pytest`, `ruff`, `mypy` |

## Quick Start

### Option 1: Docker Compose (PostgreSQL + pgvector + FastAPI)

```bash
cp backend/.env.example backend/.env
# Add your OPENAI_API_KEY (or set LLM_PROVIDER=mock and EMBEDDING_PROVIDER=local)
docker compose up --build
```

The API will be available at `http://localhost:8000` (Swagger UI at `http://localhost:8000/docs`).

### Option 2: Local Full-Stack Dev (`npm run dev:full`)

```bash
# Install frontend dependencies
npm --prefix frontend install

# Run both FastAPI (:8000) and Next.js (:3000) together
npm run dev:full
```

> If `backend/.env` is not present, `npm run dev:full` automatically starts the backend with local SQLite, local hash embeddings, and a mock grounded streaming LLM so you can test the full UI immediately without external API keys.

## Retrieval Evaluation Results

Measured on the 50-question corpus in `backend/eval/questions.json` using `python backend/eval/run_eval.py` (500-token chunks, 75-token overlap):

| Method | Hit@1 | Hit@5 | MRR | Chunk / Overlap |
|--------|------:|------:|----:|----------------:|
| Vector only | 66.00% | 94.00% | 0.7640 | 500 / 75 |
| Hybrid (vector + FTS) | 86.00% | 100.00% | 0.9217 | 500 / 75 |
| Hybrid + rerank (20 → 5) | **96.00%** | **100.00%** | **0.9767** | 500 / 75 |

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/auth/signup` | Create account and return JWT |
| `POST` | `/auth/login` | Authenticate and return JWT |
| `POST` | `/documents/upload` | Upload and ingest a PDF (max 20 MB) |
| `GET` | `/documents` | List the authenticated user's documents |
| `DELETE` | `/documents/{id}` | Delete a document and its chunks |
| `POST` | `/chat` | Stream a cited answer via SSE |
| `GET` | `/conversations` | List past conversations |
| `GET` | `/conversations/{id}` | Load full conversation history |
| `GET` | `/health` | Health check |

## Running Tests & Checks

```bash
# Backend tests, linting, type checking, and evaluation
cd backend
pytest -v
ruff check app tests eval
mypy app tests eval
python eval/run_eval.py

# Frontend lint and production build
npm run lint
npm run build
```

## Known Limitations & Future Work

- Scanned image-only PDFs are rejected with HTTP 400 (OCR support planned).
- Ingestion currently runs synchronously during upload (background queue via Celery/RQ planned for very large PDFs).
- Future additions: DOCX/TXT/URL ingestion, multi-turn conversation memory, interactive PDF viewer jump-to-page, and a usage/cost dashboard.
