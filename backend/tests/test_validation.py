from app.validation import gibberish_reason

def test_keyboard_gibberish_is_rejected():
    assert gibberish_reason("sdfghjkertyuioxcvbn")

def test_normal_prompt_is_allowed():
    assert gibberish_reason("Explain Java object-oriented programming with examples.") is None

def test_short_identifier_is_allowed():
    assert gibberish_reason("SQL") is None

def test_code_like_text_is_not_flagged_by_consonant_rule():
    assert gibberish_reason("const x = 123; function test() { return x; }") is None
