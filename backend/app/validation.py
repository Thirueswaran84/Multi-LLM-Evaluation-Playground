import re

KEYBOARD_RUNS = ["qwertyuiop", "asdfghjkl", "zxcvbnm", "poiuytrewq", "lkjhgfdsa", "mnbvcxz"]

def gibberish_reason(text: str) -> str | None:
    """Conservative input-quality guard. Never treats short identifiers or code as gibberish."""
    value = text.strip()
    if len(value) < 2:
        return "Please enter a little more detail so the models can understand your request."
    if len(value) < 5:
        return None
    compact = re.sub(r"\s+", "", value.lower())
    letters = re.findall(r"[a-z]", compact)
    if len(letters) >= 8:
        alpha = "".join(letters)
        def ordered_run_length(sequence: str, keyboard: str) -> int:
            best = 0
            position = 0
            for char in sequence:
                found = keyboard.find(char, position)
                if found >= 0:
                    best += 1
                    position = found + 1
            return best
        if any(run in alpha for run in KEYBOARD_RUNS) or max(ordered_run_length(alpha, run) for run in KEYBOARD_RUNS) >= 7:
            return "This looks like a keyboard sequence or gibberish. Could you explain your request clearly?"
        # Detect long consonant-only strings, but allow technical identifiers and code-like punctuation.
        if len(alpha) >= 10 and not re.search(r"[0-9_./<>={}()\[\];:+*-]", value):
            vowels = sum(ch in "aeiouy" for ch in alpha)
            if vowels / len(alpha) < 0.16 and len(set(alpha)) >= 5:
                return "This text may be random characters rather than a clear prompt. Please rephrase it."
        if len(alpha) >= 12 and len(set(alpha)) <= 3:
            return "This prompt contains repeated characters and may be accidental. Please clarify what you mean."
    if len(value) >= 18 and len(value.split()) == 1 and re.fullmatch(r"[A-Za-z]+", value):
        vowels = sum(ch in "aeiouy" for ch in value.lower())
        if vowels / len(value) < 0.12:
            return "This single word doesn't look like a recognizable request. Could you explain it in a sentence?"
    return None
