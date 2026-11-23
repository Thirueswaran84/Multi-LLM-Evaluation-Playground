import httpx
from .config import settings

class OpenRouterError(Exception):
    pass

async def fetch_free_models() -> list[dict]:
    if not settings.openrouter_api_key:
        return []
    async with httpx.AsyncClient(timeout=25) as client:
        response = await client.get(f"{settings.openrouter_base_url}/models", headers={"Authorization": f"Bearer {settings.openrouter_api_key}"})
        response.raise_for_status()
        payload = response.json()
    models = []
    for item in payload.get("data", []):
        model_id = item.get("id", "")
        # Strict allow-list: only explicit free variants, not merely models with a zero price.
        if not model_id.endswith(":free"):
            continue
        pricing = item.get("pricing") or {}
        try:
            if float(pricing.get("prompt", 1)) != 0 or float(pricing.get("completion", 1)) != 0:
                continue
        except (TypeError, ValueError):
            continue
        models.append({
            "id": model_id,
            "name": item.get("name") or model_id,
            "description": item.get("description") or "",
            "context_length": item.get("context_length"),
            "architecture": item.get("architecture") or {},
            "pricing": pricing,
            "is_free": True,
        })
    return sorted(models, key=lambda x: x["name"].lower())

async def complete(model_id: str, messages: list[dict], temperature: float, max_tokens: int) -> dict:
    if not model_id.endswith(":free"):
        raise OpenRouterError("Only explicitly free OpenRouter model variants are allowed.")
    if not settings.openrouter_api_key:
        raise OpenRouterError("OpenRouter API key is missing. Add it to backend/.env and restart the backend.")
    body = {"model": model_id, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
    headers = {"Authorization": f"Bearer {settings.openrouter_api_key}", "Content-Type": "application/json", "HTTP-Referer": settings.app_origin, "X-Title": "Multi-LLM Evaluation Playground"}
    async with httpx.AsyncClient(timeout=settings.request_timeout_seconds) as client:
        response = await client.post(f"{settings.openrouter_base_url}/chat/completions", headers=headers, json=body)
        if response.is_error:
            try:
                detail = response.json().get("error", {}).get("message", response.text)
            except Exception:
                detail = response.text
            raise OpenRouterError(f"OpenRouter {response.status_code}: {detail[:500]}")
        data = response.json()

        debug_choices = data.get("choices") or []
        debug_choice = debug_choices[0] if debug_choices else {}
        debug_message = debug_choice.get("message") or {}
        debug_content = (
            debug_message.get("content")
            if isinstance(debug_message, dict)
            else None
        )

        print("[OpenRouter Diagnostic]", {
            "model": model_id,
            "provider": data.get("provider"),
            "choice_count": len(debug_choices),
            "finish_reason": debug_choice.get("finish_reason"),
            "content_type": type(debug_content).__name__,
            "content_length": (
                len(debug_content)
                if isinstance(debug_content, (str, list))
                else None
            ),
            "usage": data.get("usage"),
            "has_error": bool(data.get("error")),
        })
    choices = data.get("choices") or []

    if not choices or not isinstance(choices[0], dict):
        raise OpenRouterError(
            "OpenRouter returned no valid choices for this request."
        )

    choice = choices[0]
    message = choice.get("message") or {}

    if not isinstance(message, dict):
        raise OpenRouterError(
            "OpenRouter returned an invalid message format."
        )

    content = message.get("content")
    finish_reason = choice.get("finish_reason")

    # Handle providers that return content as text blocks.
    if isinstance(content, list):
        text_blocks = [
            block.get("text", "")
            for block in content
            if isinstance(block, dict)
            and isinstance(block.get("text"), str)
        ]
        content = "\n".join(text_blocks)

    # Reject null, empty, or unexpected response content.
    if not isinstance(content, str) or not content.strip():
        raise OpenRouterError(
            f"OpenRouter returned empty response content. "
            f"Finish reason: {finish_reason or 'unknown'}"
        )

    usage = data.get("usage") or {}

    return {
        "content": content,
        "usage": usage,
        "finish_reason": finish_reason,
    }
