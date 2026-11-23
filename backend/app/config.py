from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    openrouter_api_key: str = ""
    openrouter_base_url: str = "https://openrouter.ai/api/v1"
    app_origin: str = "http://localhost:5173"
    database_url: str = "sqlite:///./playground.db"
    max_models_per_run: int = 12
    request_timeout_seconds: int = 90
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", case_sensitive=False)

settings = Settings()
