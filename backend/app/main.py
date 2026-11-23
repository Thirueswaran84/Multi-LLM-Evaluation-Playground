import asyncio, csv, io, json, time, uuid
from datetime import datetime, timezone
from fastapi import FastAPI, Depends, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func
from sqlalchemy.orm import Session
from .config import settings
from .database import Base, engine, get_db, SessionLocal
from .models import Conversation, Message, Evaluation
from .schemas import ChatRequest, RatingRequest, ConversationTitleRequest
from .validation import gibberish_reason
from .metrics import estimate_metrics
from .openrouter import fetch_free_models, complete, OpenRouterError

Base.metadata.create_all(bind=engine)
app = FastAPI(title="Multi-LLM Evaluation Playground API", version="1.0.0", description="Compare free OpenRouter LLMs, maintain conversations, evaluate responses and inspect analytics.")
app.add_middleware(CORSMiddleware, allow_origins=[settings.app_origin, "http://127.0.0.1:5173"], allow_credentials=True, allow_methods=["*"], allow_headers=["*"])

@app.get("/api/health")
def health():
    return {"status": "ok", "api_key_configured": bool(settings.openrouter_api_key), "max_models_per_run": settings.max_models_per_run}

@app.get("/api/models")
async def models():
    try:
        items = await fetch_free_models()
        return {"models": items, "source": "OpenRouter live catalogue", "free_only": True, "count": len(items)}
    except Exception as exc:
        raise HTTPException(502, f"Could not load OpenRouter models: {str(exc)[:300]}")

@app.post("/api/validate-prompt")
def validate_prompt(payload: dict):
    prompt = str(payload.get("prompt", ""))
    reason = gibberish_reason(prompt)
    return {"valid": reason is None, "message": reason or "Prompt looks ready."}

@app.post("/api/chat")
async def chat(payload: ChatRequest, db: Session = Depends(get_db)):
    reason = gibberish_reason(payload.prompt)
    if reason:
        raise HTTPException(422, detail={"code": "GIBBERISH_PROMPT", "message": reason})
    if len(payload.model_ids) > settings.max_models_per_run:
        raise HTTPException(422, f"You can compare up to {settings.max_models_per_run} models in one run.")
    # Verify every selected model against the live free catalogue, not just a client-side filter.
    try:
        free_catalog = await fetch_free_models()
        allowed = {m["id"] for m in free_catalog}
        catalog_by_id = {m["id"]: m for m in free_catalog}
    except Exception as exc:
        raise HTTPException(502, f"Unable to verify free model eligibility: {str(exc)[:250]}")
    invalid = [model for model in payload.model_ids if model not in allowed]
    if invalid:
        raise HTTPException(400, detail=f"These models are not currently verified as free: {', '.join(invalid)}")
    conversation = db.get(Conversation, payload.conversation_id) if payload.conversation_id else None
    if payload.conversation_id and not conversation:
        raise HTTPException(404, "Conversation not found.")
    if conversation is None:
        conversation = Conversation(id=str(uuid.uuid4()), title=payload.prompt[:72].strip())
        db.add(conversation)
        db.flush()
    db.add(Message(conversation_id=conversation.id, role="user", content=payload.prompt))
    db.commit()
    run_id = str(uuid.uuid4())

    async def run_one(model_id: str):
        model = catalog_by_id.get(model_id)
        label = model["name"] if model else model_id
        worker_db = SessionLocal()
        try:
            history = worker_db.query(Evaluation).filter(Evaluation.conversation_id == conversation.id, Evaluation.model_id == model_id, Evaluation.status == "success").order_by(Evaluation.id.asc()).all()
            messages = []
            for old in history:
                messages.extend([{"role": "user", "content": old.prompt}, {"role": "assistant", "content": old.response_text}])
            messages.append({"role": "user", "content": payload.prompt})
            started = time.perf_counter()
            try:
                result = await complete(model_id, messages, payload.temperature, payload.max_tokens)
                latency = (time.perf_counter() - started) * 1000
                text = result["content"]
                metrics = estimate_metrics(payload.prompt, text, latency)
                usage = result.get("usage", {})
                row = Evaluation(conversation_id=conversation.id, run_id=run_id, prompt=payload.prompt, model_id=model_id, model_name=label, response_text=text, status="success", latency_ms=latency, prompt_tokens=usage.get("prompt_tokens"), completion_tokens=usage.get("completion_tokens"), metrics=metrics)
                worker_db.add(row); worker_db.commit(); worker_db.refresh(row)
                return {"evaluation_id": row.id, "model_id": model_id, "model_name": label, "status": "success", "response": text, "latency_ms": round(latency, 1), "usage": usage, "metrics": metrics}
            except Exception as exc:
                latency = (time.perf_counter() - started) * 1000
                message = str(exc)[:600]
                row = Evaluation(conversation_id=conversation.id, run_id=run_id, prompt=payload.prompt, model_id=model_id, model_name=label, response_text=message, status="error", latency_ms=latency, metrics={"latency_ms": round(latency, 1)})
                worker_db.add(row); worker_db.commit(); worker_db.refresh(row)
                return {"evaluation_id": row.id, "model_id": model_id, "model_name": label, "status": "error", "error": message, "latency_ms": round(latency, 1), "metrics": row.metrics}
        finally:
            worker_db.close()

    results = await asyncio.gather(*(run_one(model_id) for model_id in payload.model_ids))
    conversation.updated_at = datetime.now(timezone.utc)
    db.commit()
    return {"conversation_id": conversation.id, "title": conversation.title, "results": results, "success_count": sum(r["status"] == "success" for r in results), "failed_count": sum(r["status"] == "error" for r in results)}

@app.get("/api/conversations")
def conversations(db: Session = Depends(get_db)):
    rows = db.query(Conversation).order_by(desc(Conversation.updated_at)).limit(200).all()
    return [{"id": r.id, "title": r.title, "created_at": r.created_at.isoformat(), "updated_at": r.updated_at.isoformat(), "message_count": db.query(func.count(Message.id)).filter(Message.conversation_id == r.id).scalar() or 0} for r in rows]

@app.get("/api/conversations/{conversation_id}")
def conversation_detail(conversation_id: str, db: Session = Depends(get_db)):
    row = db.get(Conversation, conversation_id)
    if not row: raise HTTPException(404, "Conversation not found.")
    messages = db.query(Message).filter(Message.conversation_id == conversation_id).order_by(Message.id.asc()).all()
    evaluations = db.query(Evaluation).filter(Evaluation.conversation_id == conversation_id).order_by(Evaluation.id.asc()).all()
    return {"id": row.id, "title": row.title, "messages": [{"id": m.id, "role": m.role, "content": m.content, "created_at": m.created_at.isoformat()} for m in messages], "evaluations": [evaluation_dict(e) for e in evaluations]}

def evaluation_dict(e):
    return {"id": e.id, "conversation_id": e.conversation_id, "run_id": e.run_id, "prompt": e.prompt, "model_id": e.model_id, "model_name": e.model_name, "response": e.response_text, "status": e.status, "latency_ms": e.latency_ms, "prompt_tokens": e.prompt_tokens, "completion_tokens": e.completion_tokens, "metrics": e.metrics, "rating": e.rating, "feedback": e.feedback, "created_at": e.created_at.isoformat()}

@app.patch("/api/evaluations/{evaluation_id}/rating")
def rate_evaluation(evaluation_id: int, payload: RatingRequest, db: Session = Depends(get_db)):
    row = db.get(Evaluation, evaluation_id)
    if not row: raise HTTPException(404, "Evaluation not found.")
    row.rating, row.feedback = payload.rating, payload.feedback
    db.commit()
    return {"success": True, "evaluation": evaluation_dict(row)}

@app.patch("/api/conversations/{conversation_id}")
def rename_conversation(conversation_id: str, payload: ConversationTitleRequest, db: Session = Depends(get_db)):
    row = db.get(Conversation, conversation_id)
    if not row: raise HTTPException(404, "Conversation not found.")
    row.title = payload.title.strip(); db.commit()
    return {"id": row.id, "title": row.title}

@app.delete("/api/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, db: Session = Depends(get_db)):
    row = db.get(Conversation, conversation_id)
    if not row: raise HTTPException(404, "Conversation not found.")
    db.delete(row); db.commit()
    return {"success": True}


@app.post("/api/import")
def import_backup(payload: dict, db: Session = Depends(get_db)):
    if payload.get("schema_version") != "1.0":
        raise HTTPException(400, detail="Unsupported schema_version. Expected '1.0'.")
    conversations_data = payload.get("conversations", [])
    messages_data = payload.get("messages", [])
    evaluations_data = payload.get("evaluations", [])
    if not all(isinstance(x, list) for x in (conversations_data, messages_data, evaluations_data)):
        raise HTTPException(400, detail="Invalid backup format. conversations, messages and evaluations must be arrays.")
    if len(conversations_data) > 10000 or len(messages_data) > 100000 or len(evaluations_data) > 100000:
        raise HTTPException(413, detail="Backup contains too many records.")
    id_map = {}
    try:
        for item in conversations_data:
            if not isinstance(item, dict) or not item.get("id"):
                raise ValueError("Each conversation must include an id.")
            new_id = str(uuid.uuid4())
            id_map[str(item["id"])] = new_id
            db.add(Conversation(id=new_id, title=str(item.get("title") or "Imported conversation")[:240]))
        db.flush()
        for item in messages_data:
            if not isinstance(item, dict) or str(item.get("conversation_id")) not in id_map:
                raise ValueError("A message refers to a missing conversation.")
            role = item.get("role")
            if role not in ("user", "assistant", "system"):
                raise ValueError("A message has an invalid role.")
            db.add(Message(conversation_id=id_map[str(item["conversation_id"])], role=role, content=str(item.get("content", ""))))
        for item in evaluations_data:
            if not isinstance(item, dict) or str(item.get("conversation_id")) not in id_map:
                raise ValueError("An evaluation refers to a missing conversation.")
            db.add(Evaluation(
                conversation_id=id_map[str(item["conversation_id"])], run_id=str(item.get("run_id") or uuid.uuid4()),
                prompt=str(item.get("prompt", "")), model_id=str(item.get("model_id", "")),
                model_name=str(item.get("model_name", "Unknown model")), response_text=str(item.get("response", "")),
                status="success" if item.get("status") == "success" else "error", latency_ms=item.get("latency_ms"),
                prompt_tokens=item.get("prompt_tokens"), completion_tokens=item.get("completion_tokens"),
                metrics=item.get("metrics") if isinstance(item.get("metrics"), dict) else {},
                rating=item.get("rating") if item.get("rating") in (1, 2, 3, 4, 5) else None,
                feedback=item.get("feedback")
            ))
        db.commit()
        return {"success": True, "imported_conversations": len(conversations_data), "imported_messages": len(messages_data), "imported_evaluations": len(evaluations_data)}
    except Exception as exc:
        db.rollback()
        if isinstance(exc, HTTPException):
            raise
        raise HTTPException(400, detail=f"Invalid backup file: {str(exc)[:250]}")

@app.get("/api/evaluations")
def evaluations(limit: int = Query(100, ge=1, le=1000), db: Session = Depends(get_db)):
    rows = db.query(Evaluation).order_by(desc(Evaluation.created_at)).limit(limit).all()
    return [evaluation_dict(e) for e in rows]


@app.get("/api/analytics")
def analytics(db: Session = Depends(get_db)):
    rows = db.query(Evaluation).filter(
        Evaluation.status == "success"
    ).all()

    by_model = {}

    for e in rows:
        item = by_model.setdefault(
            e.model_id,
            {
                "model_id": e.model_id,
                "model_name": e.model_name,
                "runs": 0,
                "latencies": [],
                "ratings": [],
                "relevance": [],
                "formatting": [],
                "quality": [],
                "completeness": [],
                "words_per_second": [],
                "response_length_words": [],
            }
        )

        item["runs"] += 1

        if e.latency_ms is not None:
            item["latencies"].append(e.latency_ms)

        if e.rating is not None:
            item["ratings"].append(e.rating)

        metrics = e.metrics or {}

        metric_fields = {
            "relevance_proxy": "relevance",
            "formatting_proxy": "formatting",
            "quality_proxy": "quality",
            "completeness_proxy": "completeness",
            "words_per_second": "words_per_second",
            "response_length_words": "response_length_words",
        }

        for metric_name, target in metric_fields.items():
            value = metrics.get(metric_name)

            if value is not None:
                item[target].append(value)

    leaderboard = []

    for item in by_model.values():

        def avg(key):
            values = item[key]
            return round(sum(values) / len(values), 1) if values else None

        leaderboard.append({
            "model_id": item["model_id"],
            "model_name": item["model_name"],
            "runs": item["runs"],
            "avg_latency_ms": avg("latencies"),
            "avg_rating": avg("ratings"),
            "avg_relevance_proxy": avg("relevance"),
            "avg_formatting_proxy": avg("formatting"),
            "avg_quality_proxy": avg("quality"),
            "avg_completeness_proxy": avg("completeness"),
            "avg_words_per_second": avg("words_per_second"),
            "avg_response_length_words": avg("response_length_words"),
        })

    leaderboard.sort(
        key=lambda x: (
            x["avg_rating"] or 0,
            x["avg_quality_proxy"] or 0,
            x["avg_relevance_proxy"] or 0,
        ),
        reverse=True,
    )

    return {
        "total_evaluations": db.query(
            func.count(Evaluation.id)
        ).scalar() or 0,
        "successful_evaluations": len(rows),
        "failed_evaluations": db.query(
            func.count(Evaluation.id)
        ).filter(
            Evaluation.status == "error"
        ).scalar() or 0,
        "conversations": db.query(
            func.count(Conversation.id)
        ).scalar() or 0,
        "leaderboard": leaderboard,
    }

@app.get("/api/export")
def export_data(format: str = Query("json", pattern="^(json|csv)$"), db: Session = Depends(get_db)):
    rows = db.query(Evaluation).order_by(Evaluation.id.asc()).all()
    data = [evaluation_dict(e) for e in rows]
    if format == "json":
        conversations_data = db.query(Conversation).order_by(Conversation.created_at.asc()).all()
        messages_data = db.query(Message).order_by(Message.id.asc()).all()
        return {
            "schema_version": "1.0",
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "conversations": [{"id": c.id, "title": c.title, "created_at": c.created_at.isoformat(), "updated_at": c.updated_at.isoformat()} for c in conversations_data],
            "messages": [{"id": m.id, "conversation_id": m.conversation_id, "role": m.role, "content": m.content, "created_at": m.created_at.isoformat()} for m in messages_data],
            "evaluations": data,
        }
    output = io.StringIO(); fields = ["id", "conversation_id", "prompt", "model_id", "model_name", "response", "status", "latency_ms", "prompt_tokens", "completion_tokens", "rating", "feedback", "created_at", "metrics"]
    writer = csv.DictWriter(output, fieldnames=fields); writer.writeheader()
    for row in data:
        row["metrics"] = json.dumps(row["metrics"], ensure_ascii=False); writer.writerow({k: row.get(k) for k in fields})
    return StreamingResponse(iter([output.getvalue()]), media_type="text/csv", headers={"Content-Disposition": "attachment; filename=multi-llm-evaluations.csv"})
