import pytest
from pydantic import ValidationError
from app.schemas import ChatRequest

def test_duplicate_models_rejected():
    with pytest.raises(ValidationError):
        ChatRequest(prompt="hello there", model_ids=["a:free", "a:free"])

def test_chat_request_accepts_multiple_models():
    item = ChatRequest(prompt="Explain Java", model_ids=["a:free", "b:free"])
    assert len(item.model_ids) == 2
