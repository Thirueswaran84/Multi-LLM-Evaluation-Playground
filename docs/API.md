# API quick reference

Base URL: `http://127.0.0.1:8000`

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Health and key configuration status |
| GET | `/api/models` | Live free-only OpenRouter model catalogue |
| POST | `/api/validate-prompt` | Conservative prompt validation |
| POST | `/api/chat` | Run selected free models in parallel |
| GET | `/api/conversations` | List recent conversations |
| GET | `/api/conversations/{id}` | Retrieve messages and evaluations |
| PATCH | `/api/conversations/{id}` | Rename a conversation |
| DELETE | `/api/conversations/{id}` | Delete conversation and related rows |
| GET | `/api/evaluations` | List evaluations |
| POST | `/api/import` | Restore a schema-versioned JSON backup |
| PATCH | `/api/evaluations/{id}/rating` | Save human rating and feedback |
| GET | `/api/analytics` | Summary and leaderboard |
| GET | `/api/export?format=json` | JSON export |
| GET | `/api/export?format=csv` | CSV export |

Example chat request:

```json
{
  "conversation_id": null,
  "prompt": "Explain Java inheritance with a simple example.",
  "model_ids": ["provider/model-one:free", "provider/model-two:free"],
  "temperature": 0.2,
  "max_tokens": 1024
}
```

The model IDs above are placeholders. Always select current IDs from `/api/models`.

## JSON backup format

`GET /api/export?format=json` returns `schema_version: "1.0"` with `conversations`, `messages`, and `evaluations` arrays. Restore it with `POST /api/import`. Imports create new conversation IDs to avoid overwriting existing local history. Unsupported schema versions and invalid references are rejected; import is transactional.
