# Multi-LLM Evaluation Playground

A beginner-friendly, local-first application for comparing multiple **free OpenRouter chat models** side by side. Built with Python 3.12, FastAPI, React, TypeScript, Tailwind CSS v4, SQLite, SQLAlchemy, Recharts and Pytest.

## Features

- Live OpenRouter model discovery; strict server-side allow-list for model IDs ending in `:free`.
- Compare 1–12 models in parallel. A failed model does not stop the other model requests.
- Conversation-based chat: each selected model receives its own previous successful turns when you continue the same conversation.
- Prompt validation with conservative keyboard-mash / gibberish detection.
- Per-model latency, token usage (when returned), relevance/completeness/formatting **heuristic proxies**.
- Human 1–5 star ratings, conversation history, analytics, leaderboard, CSV export, and versioned JSON backup/restore.
- System / light / dark themes, adjustable typography, responsive sidebar and mobile layout.
- Swagger UI at `/docs`.

## Requirements

- Python 3.12 (you already have Python 3.12.10)
- Node.js 20.19+ or 22.12+ recommended for current Vite
- Git
- OpenRouter account and API key: https://openrouter.ai/keys

## 1. Configure the backend

Open a terminal in the project root:

```powershell
cd backend
py -3.12 -m venv .venv
.venv\Scripts\activate
python -m pip install --upgrade pip
pip install -r requirements.txt
copy .env.example .env
```

Edit `backend/.env` and set your own key:

```env
OPENROUTER_API_KEY=sk-or-v1-your-real-key
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
APP_ORIGIN=http://localhost:5173
DATABASE_URL=sqlite:///./playground.db
MAX_MODELS_PER_RUN=12
REQUEST_TIMEOUT_SECONDS=90
```

Do not share your key, place it in frontend code, or commit `.env` to GitHub.

Start the backend (from the `backend` folder):

```powershell
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

- API health: http://127.0.0.1:8000/api/health
- Swagger: http://127.0.0.1:8000/docs
- ReDoc: http://127.0.0.1:8000/redoc

## 2. Start the frontend

Open a **second terminal** in the project root:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

## 3. Run tests

In a backend terminal with `.venv` activated:

```powershell
cd backend
python -m pytest -q
```

## 4. Build frontend for production

```powershell
cd frontend
npm run build
```

## How model discovery and free-only protection work

The backend calls OpenRouter's `GET /api/v1/models`, filters the catalogue to model IDs ending in `:free`, and verifies zero prompt and completion prices. Before every comparison it refreshes the live catalogue and rejects model IDs not in that verified set. This intentionally excludes paid model IDs and non-`:free` variants even if their displayed prices happen to be zero. OpenRouter's free inventory, availability and rate limits can change; the app does not hardcode a permanent latest-model list.

Official references:

- https://openrouter.ai/collections/free-models
- https://openrouter.ai/docs/api/api-reference/models/get-models
- https://openrouter.ai/docs/api-reference/chat-completion
- https://openrouter.ai/docs/api_reference/limits

## Evaluation metric interpretation

- **Measured:** wall-clock request latency; token counts only when OpenRouter returns usage fields.
- **Heuristic proxies:** combined quality proxy, keyword overlap relevance proxy, response-length completeness proxy, and simple structure/formatting proxy.
- **Not automatically measured:** reasoning correctness and hallucination rate. Those require a ground-truth dataset, verified claims, or a separately configured judge model. They are shown as unavailable rather than fabricated.
- Human rating is stored separately and can inform the leaderboard.

A response that is longer or more structured is not necessarily more accurate. Use a test dataset with expected answers to make a stronger benchmark in a later iteration.

## Conversation behavior

Each conversation stores user messages and each model's evaluations in SQLite. When you continue a conversation, the backend reconstructs the previous successful user/assistant turns for each selected model independently. This avoids mixing one model's answers into another model's context.

## Database

SQLite file is created automatically at `backend/playground.db` on first startup. Tables: `conversations`, `messages`, and `evaluations`. Delete a conversation from History to remove its associated messages and evaluations.

## Troubleshooting

- **No models:** check `.env`, API key validity, internet connection, and `/api/models` response.
- **401 / 403:** check your OpenRouter API key and account access.
- **429:** free model rate limits or provider limits may have been reached. Wait and retry, or choose another available free model.
- **Model unavailable:** providers can change free availability; refresh the model catalogue and select another `:free` variant.
- **Frontend cannot connect:** ensure FastAPI is running on port 8000 and Vite on 5173.
- **Python command not found:** use `py -3.12` on Windows.

## Suggested next improvements

1. Add a benchmark dataset with expected answers and deterministic scoring.
2. Add an optional LLM-as-judge evaluator with explicit cost/free-model guardrails and judge model disclosure.
3. Add streaming Server-Sent Events for token-by-token response display.
4. Add prompt templates, tags, conversation search, and model capability filters.
5. Add import/restore for JSON backups with schema validation.
6. Add a rate-limit dashboard and concurrency queue for large N-model runs.

## Project structure

```text
multi-llm-evaluation-playground/
├── backend/
│   ├── app/
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── main.py
│   │   ├── metrics.py
│   │   ├── models.py
│   │   ├── openrouter.py
│   │   ├── schemas.py
│   │   └── validation.py
│   ├── tests/
│   ├── .env.example
│   └── requirements.txt
├── frontend/
│   ├── src/App.tsx
│   ├── src/api.ts
│   ├── src/styles.css
│   └── package.json
├── docs/
├── .gitignore
└── README.md
```
