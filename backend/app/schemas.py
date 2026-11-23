from pydantic import BaseModel, Field, field_validator

class ChatRequest(BaseModel):
    conversation_id: str | None = None
    prompt: str = Field(min_length=2, max_length=20000)
    model_ids: list[str] = Field(min_length=1, max_length=12)
    temperature: float = Field(default=0.2, ge=0, le=2)
    max_tokens: int = Field(default=1024, ge=64, le=8192)

    @field_validator("model_ids")
    @classmethod
    def unique_models(cls, value):
        if len(set(value)) != len(value):
            raise ValueError("Select each model only once.")
        return value

class RatingRequest(BaseModel):
    rating: int = Field(ge=1, le=5)
    feedback: str | None = Field(default=None, max_length=4000)

class ConversationTitleRequest(BaseModel):
    title: str = Field(min_length=1, max_length=240)
