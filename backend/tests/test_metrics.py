
from app.metrics import estimate_metrics


def test_metrics_are_transparent_and_bounded():
    result = estimate_metrics(
        "Explain Java classes",
        "A class is a blueprint.\n- It defines fields.",
        120
    )

    assert 0 <= result["relevance_proxy"] <= 100
    assert result["latency_ms"] == 120
    assert result["reasoning_quality"] is None
    assert result["hallucination_rate"] is None
    assert "heuristic" in result["metric_note"]


def test_quality_proxy_is_combined_heuristic():
    result = estimate_metrics(
        "Explain APIs",
        "An API is an interface.\n- It connects software.",
        80
    )

    expected = round(
        (
            result["relevance_proxy"]
            + result["completeness_proxy"]
            + result["formatting_proxy"]
        ) / 3,
        1
    )

    assert result["quality_proxy"] == expected


def test_response_statistics_are_calculated():
    result = estimate_metrics(
        "Explain Java",
        "Java is popular. Java is powerful!",
        1000
    )

    assert result["response_length_words"] == 6
    assert result["response_length_characters"] == 34
    assert result["unique_word_count"] == 4
    assert result["sentences"] == 2


def test_words_per_second_is_calculated():
    result = estimate_metrics(
        "Explain Java",
        "Java is popular and powerful.",
        2000
    )

    assert result["words_per_second"] == 2.5


def test_zero_latency_does_not_cause_division_by_zero():
    result = estimate_metrics(
        "Explain Java",
        "Java is popular.",
        0
    )

    assert result["latency_ms"] == 0
    assert result["words_per_second"] is None


def test_empty_response_is_handled():
    result = estimate_metrics("Explain Java", "", 100)

    assert result["response_length_words"] == 0
    assert result["response_length_characters"] == 0
    assert result["unique_word_count"] == 0
    assert result["words_per_second"] == 0
    assert result["quality_proxy"] >= 0


def test_negative_latency_is_clamped_to_zero():
    result = estimate_metrics(
        "Explain Java",
        "Java is a programming language.",
        -10
    )

    assert result["latency_ms"] == 0
    assert result["words_per_second"] is None
