# DocChat: RAG-Powered Document Q&A Platform

Users sign up, upload PDFs, and chat with them. Answers stream in token by token and cite the exact page they came from.

**Goal:** a resume-ready project for an AI Engineer / Full Stack internship.

---

## 1. Project Overview

| Part | Responsibility | Stack |
|------|----------------|-------|
| **Backend** | Auth, file upload, PDF ingestion, embeddings, retrieval, LLM calls, streaming API, evaluation | Python, FastAPI, PostgreSQL + pgvector, Docker |
| **Frontend** | Login/signup, upload UI, document list, streaming chat UI, citation display | Next.js (React), TypeScript, Tailwind CSS |

### Architecture

```
Next.js (React) ──► FastAPI backend ──► PostgreSQL + pgvector
  chat UI             auth, upload,       users, documents,
  upload UI           ingest, retrieve    chunks + embeddings, chats
                          │
                          └──► LLM API + Embedding model
```

### Repo Structure

```
docchat/
├── backend/
├── frontend/
├── docker-compose.yml
├── README.md
└── .gitignore
```

---

# PART A: BACKEND

## A1. Folder Structure

```
backend/
├── app/
│   ├── main.py                 # FastAPI app entry point
│   ├── config.py               # env variables, settings
│   ├── database.py             # DB connection / session
│   ├── models.py               # SQLAlchemy models
│   ├── schemas.py              # Pydantic request/response schemas
│   ├── auth/
│   │   ├── routes.py           # signup, login
│   │   └── utils.py            # password hashing, JWT
│   ├── documents/
│   │   ├── routes.py           # upload, list, delete
│   │   └── ingestion.py        # PDF -> chunks -> embeddings
│   ├── chat/
│   │   ├── routes.py           # chat endpoint (streaming)
│   │   ├── retrieval.py        # similarity search, hybrid, rerank
│   │   └── prompts.py          # prompt templates
│   └── services/
│       ├── embeddings.py       # embedding model wrapper
│       └── llm.py              # LLM client wrapper
├── eval/
│   ├── questions.json          # test Q&A set
│   └── run_eval.py             # computes retrieval hit rate
├── tests/
├── requirements.txt
├── Dockerfile
└── .env.example
```

## A2. Database Schema

- **users**: id, email, hashed_password, created_at
- **documents**: id, user_id, filename, page_count, status, created_at
- **chunks**: id, document_id, user_id, page_number, content, embedding (vector), created_at
- **conversations**: id, user_id, document_id (nullable), title, created_at
- **messages**: id, conversation_id, role, content, sources (JSON), created_at

Add an index on `chunks.embedding` (HNSW or IVFFlat) and on `chunks.user_id`.

## A3. API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/signup` | Create account |
| POST | `/auth/login` | Return JWT |
| POST | `/documents/upload` | Upload PDF, trigger ingestion |
| GET | `/documents` | List the user's documents |
| DELETE | `/documents/{id}` | Delete document and its chunks |
| POST | `/chat` | Ask a question, streams answer (SSE) with sources |
| GET | `/conversations` | List past chats |
| GET | `/conversations/{id}` | Load chat history |

## A4. Backend Build Steps

### Phase 1: Setup
- [ ] Create FastAPI project and virtual environment
- [ ] Run PostgreSQL with pgvector via Docker Compose
- [ ] Connect with SQLAlchemy, create tables, enable `vector` extension
- [ ] Add `.env` for API keys and DB URL

### Phase 2: Ingestion Pipeline
- [ ] Extract text per page (PyMuPDF or pdfplumber)
- [ ] Chunk text (~500 tokens, 50-100 token overlap), keep the page number with each chunk
- [ ] Generate embeddings in batches
- [ ] Store chunks + embeddings in pgvector
- [ ] Handle errors: empty PDFs, scanned PDFs (no text), oversized files

### Phase 3: Retrieval + Generation
- [ ] Embed the question and run top-k similarity search, **filtered by user_id**
- [ ] Build a prompt that includes retrieved chunks and instructs the model to answer only from the context
- [ ] Return answer plus sources (document, page number, snippet)
- [ ] Stream the response using Server-Sent Events
- [ ] Add a fallback: "I couldn't find this in your documents" when similarity is low

### Phase 4: Auth and Security
- [ ] Password hashing (bcrypt/passlib) and JWT tokens
- [ ] Auth dependency on all protected routes
- [ ] Per-user data isolation on every query
- [ ] File type and size validation, CORS configuration, rate limiting

### Phase 5: Make It Stand Out
- [ ] **Evaluation script:** 50+ question/answer pairs with the expected source page; measure hit rate @ top-k
- [ ] **Hybrid search:** combine keyword search (Postgres full-text) with vector search
- [ ] **Reranking:** rerank the top 20 results down to 5
- [ ] Tune chunk size and overlap, and record before/after numbers
- [ ] Cache repeated questions (Redis or in-memory)
- [ ] Unit tests for ingestion, retrieval, and auth
- [ ] Track latency and token cost per request

### Phase 6: Backend Deployment
- [ ] Write Dockerfile
- [ ] Deploy on Render, Railway, or Fly.io
- [ ] Use managed Postgres that supports pgvector (Supabase, Neon, or Railway)
- [ ] Set environment variables and CORS for the frontend domain

## A5. Backend Recommended Libraries

`fastapi`, `uvicorn`, `sqlalchemy`, `psycopg2-binary`, `pgvector`, `pydantic`, `python-jose`, `passlib[bcrypt]`, `python-multipart`, `pymupdf`, `openai` or `anthropic` SDK, `sentence-transformers` (optional, for reranking), `pytest`

## A6. Backend Done Checklist

- [ ] Can sign up, log in, and upload a PDF through Swagger (`/docs`)
- [ ] Questions return grounded answers with page citations
- [ ] User A cannot see User B's documents
- [ ] Evaluation script prints hit rate
- [ ] Runs fully with `docker compose up`
- [ ] Deployed with a live URL

---

# PART B: FRONTEND

## B1. Folder Structure

```
frontend/
├── app/
│   ├── layout.tsx
│   ├── page.tsx                 # landing page
│   ├── login/page.tsx
│   ├── signup/page.tsx
│   └── dashboard/
│       ├── page.tsx             # documents list + upload
│       └── chat/[id]/page.tsx   # chat screen
├── components/
│   ├── UploadBox.tsx
│   ├── DocumentList.tsx
│   ├── ChatWindow.tsx
│   ├── MessageBubble.tsx
│   ├── CitationCard.tsx
│   └── Navbar.tsx
├── lib/
│   ├── api.ts                   # fetch wrapper with auth token
│   └── auth.ts                  # token storage helpers
├── types/
│   └── index.ts
├── .env.local.example
└── package.json
```

## B2. Pages and Features

| Page | Features |
|------|----------|
| **Landing** | What the app does, call-to-action buttons |
| **Signup / Login** | Forms with validation and error messages |
| **Dashboard** | Upload PDF (drag and drop), list of documents with status, delete |
| **Chat** | Message list, input box, streaming answers, citation cards, chat history sidebar |

## B3. Frontend Build Steps

### Phase 1: Setup
- [ ] Create Next.js app with TypeScript and Tailwind (`npx create-next-app@latest`)
- [ ] Add `.env.local` with `NEXT_PUBLIC_API_URL`
- [ ] Build `lib/api.ts`: a fetch wrapper that attaches the JWT

### Phase 2: Authentication UI
- [ ] Signup and login pages connected to the backend
- [ ] Store the token securely (httpOnly cookie preferred, or localStorage for the simple version)
- [ ] Protect dashboard routes: redirect to login if not authenticated
- [ ] Logout button

### Phase 3: Documents UI
- [ ] Drag-and-drop upload with progress indicator
- [ ] Document list showing name, pages, and processing status
- [ ] Delete document with confirmation
- [ ] Empty state, loading state, and error toasts

### Phase 4: Chat UI
- [ ] Chat layout: sidebar (history) + message area + input
- [ ] Consume the streaming response (SSE / `fetch` with `ReadableStream`) and render tokens live
- [ ] Markdown rendering for answers
- [ ] **Citation cards:** show document name, page number, and the source snippet under each answer
- [ ] Optional: click a citation to open the PDF at that page (`react-pdf`)
- [ ] Stop-generation button, copy button, auto-scroll

### Phase 5: Polish
- [ ] Responsive design (works on mobile)
- [ ] Dark mode toggle
- [ ] Loading skeletons and friendly error messages
- [ ] Optional: show an "evaluation results" page or badge with retrieval accuracy
- [ ] Basic accessibility: labels, focus states, keyboard support

### Phase 6: Frontend Deployment
- [ ] Push to GitHub and import in Vercel
- [ ] Set `NEXT_PUBLIC_API_URL` to the deployed backend
- [ ] Confirm the backend CORS allows the Vercel domain

## B4. Frontend Recommended Libraries

`next`, `react`, `typescript`, `tailwindcss`, `react-markdown`, `react-dropzone`, `react-hot-toast`, `lucide-react`, `react-pdf` (optional), `zod` (form validation)

## B5. Frontend Done Checklist

- [ ] Can sign up, log in, and log out
- [ ] Can upload a PDF and see its status
- [ ] Chat answers stream live
- [ ] Every answer shows page citations
- [ ] Works on mobile and desktop
- [ ] Deployed with a live URL

---

# PART C: TIMELINE

| Week | Backend | Frontend |
|------|---------|----------|
| **1** | Setup, ingestion pipeline, retrieval, test via Swagger | Project setup, design the layouts |
| **2** | Auth, per-user isolation, streaming endpoint | Auth pages, dashboard, upload, chat UI with streaming |
| **3** | Evaluation, hybrid search, reranking, caching, tests | Citation UI, polish, responsive design |
| **4** | Deploy backend, finalize Docker | Deploy frontend, README, demo video |

---

# PART D: RESUME AND PORTFOLIO

## Resume Bullets (replace X and Y with your real numbers)

**DocChat | Next.js, FastAPI, PostgreSQL (pgvector), Docker** | [Live Demo] | [GitHub]
- Built a full-stack RAG application enabling users to upload PDFs and query them with streaming, page-level cited answers
- Improved retrieval hit rate from X% to Y% on a 50-question evaluation set using hybrid search and reranking
- Implemented JWT authentication with per-user data isolation, and containerized the app with Docker for deployment on Vercel and Render
- Reduced average response time by Z% by adding caching and batched embedding generation

## README Must-Haves

- One-line description and a demo GIF or video link
- Architecture diagram
- Features list
- Tech stack
- Setup instructions (`docker compose up`)
- Evaluation results table (before vs. after improvements)
- Known limitations and future work

## Interview Talking Points

- Why you chose your chunk size and overlap, and how you tested it
- How you prevent hallucinations (grounded prompt, fallback answer, citations)
- How you isolate data between users
- What you would change to scale it (async ingestion queue, a dedicated vector DB, caching)
- Trade-offs between vector-only search and hybrid search

---

# PART E: FUTURE IMPROVEMENTS (OPTIONAL)

- Support DOCX, TXT, and web URLs
- OCR for scanned PDFs
- Multi-document chat and document collections
- Background job queue (Celery or RQ) for ingestion
- Chat with conversation memory and follow-up questions
- Usage dashboard (tokens, latency, cost)
- Feedback buttons (thumbs up/down) feeding into evaluation
