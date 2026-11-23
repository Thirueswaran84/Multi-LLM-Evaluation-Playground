
import re


def estimate_metrics(prompt: str, response: str, latency_ms: float) -> dict:
    """
    Calculate transparent heuristic metrics and response statistics.

    These metrics are proxies, not verified measurements of factuality,
    reasoning ability, or semantic quality.
    """

    prompt = prompt or ""
    response = response or ""

    words = re.findall(r"\b\w+\b", response)
    sentences = len(re.findall(r"[.!?]+", response))
    sentence_count = max(1, sentences)

    prompt_terms = {
        word.lower()
        for word in re.findall(r"\w{4,}", prompt)
    }

    response_terms = {
        word.lower()
        for word in words
    }

    overlap = (
        len(prompt_terms & response_terms)
        / max(1, len(prompt_terms))
    )

    has_structure = bool(
        re.search(
            r"(^|\n)\s*(#{1,6}\s|[-*]\s|\d+[.)]\s)|```",
            response
        )
    )

    completeness_proxy = min(
        100,
        35 + min(len(words), 180) * 0.36
    )

    relevance_proxy = min(
        100,
        45 + overlap * 55
    )

    formatting_proxy = min(
        100,
        65
        + (20 if has_structure else 0)
        + (15 if len(response.strip()) > 80 else 0)
    )

    quality_proxy = round(
        (
            relevance_proxy
            + completeness_proxy
            + formatting_proxy
        ) / 3,
        1
    )

    latency = max(0.0, float(latency_ms))
    words_per_second = (
        len(words) / (latency / 1000)
        if latency > 0
        else None
    )

    return {
        "quality_proxy": quality_proxy,
        "response_length_words": len(words),
        "response_length_characters": len(response),
        "unique_word_count": len(response_terms),
        "sentences": sentence_count,
        "relevance_proxy": round(relevance_proxy, 1),
        "completeness_proxy": round(completeness_proxy, 1),
        "formatting_proxy": round(formatting_proxy, 1),
        "latency_ms": round(latency, 1),
        "words_per_second": (
            round(words_per_second, 2)
            if words_per_second is not None
            else None
        ),
        "reasoning_quality": None,
        "hallucination_rate": None,
        "metric_note": (
            "Proxy scores are heuristic signals, not verified "
            "quality, reasoning, or hallucination measurements. "
            "Words per second is a response-throughput estimate."
        )
    }
