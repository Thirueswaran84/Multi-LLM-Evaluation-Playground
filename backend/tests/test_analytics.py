
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import Conversation, Evaluation


def test_analytics_aggregates_extended_metrics():
    test_engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    TestingSessionLocal = sessionmaker(
        bind=test_engine,
        autoflush=False,
        autocommit=False,
    )

    Base.metadata.create_all(bind=test_engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    try:
        db = TestingSessionLocal()

        db.add(Conversation(id="analytics-test-conversation"))

        db.add_all([
            Evaluation(
                conversation_id="analytics-test-conversation",
                run_id="analytics-run-1",
                prompt="Explain Java",
                model_id="demo/model:free",
                model_name="Demo Model",
                response_text="First response",
                status="success",
                latency_ms=100,
                rating=4,
                metrics={
                    "quality_proxy": 80,
                    "completeness_proxy": 70,
                    "relevance_proxy": 75,
                    "formatting_proxy": 85,
                    "words_per_second": 10,
                    "response_length_words": 100,
                },
            ),
            Evaluation(
                conversation_id="analytics-test-conversation",
                run_id="analytics-run-2",
                prompt="Explain Java",
                model_id="demo/model:free",
                model_name="Demo Model",
                response_text="Second response",
                status="success",
                latency_ms=200,
                rating=5,
                metrics={
                    "quality_proxy": 60,
                    "completeness_proxy": 50,
                    "relevance_proxy": 65,
                    "formatting_proxy": 75,
                    "words_per_second": 20,
                    "response_length_words": 200,
                },
            ),
            Evaluation(
                conversation_id="analytics-test-conversation",
                run_id="analytics-run-3",
                prompt="Explain Java",
                model_id="demo/model:free",
                model_name="Demo Model",
                response_text="Failed response",
                status="error",
                latency_ms=300,
                metrics={},
            ),
        ])

        db.commit()
        db.close()

        client = TestClient(app)
        response = client.get("/api/analytics")

        assert response.status_code == 200

        data = response.json()
        assert data["total_evaluations"] == 3
        assert data["successful_evaluations"] == 2
        assert data["failed_evaluations"] == 1

        model = data["leaderboard"][0]

        assert model["model_id"] == "demo/model:free"
        assert model["runs"] == 2
        assert model["avg_latency_ms"] == 150
        assert model["avg_rating"] == 4.5

        assert model["avg_quality_proxy"] == 70
        assert model["avg_completeness_proxy"] == 60
        assert model["avg_words_per_second"] == 15
        assert model["avg_response_length_words"] == 150

    finally:
        app.dependency_overrides.pop(get_db, None)
        Base.metadata.drop_all(bind=test_engine)
        test_engine.dispose()
