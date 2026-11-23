from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)

def test_health_endpoint():
    response = client.get('/api/health')
    assert response.status_code == 200
    assert response.json()['status'] == 'ok'

def test_gibberish_validation_endpoint():
    response = client.post('/api/validate-prompt', json={'prompt': 'sdfghjkertyuioxcvbn'})
    assert response.status_code == 200
    assert response.json()['valid'] is False

def test_unsupported_backup_schema_is_rejected():
    response = client.post('/api/import', json={'schema_version': '99.0', 'conversations': [], 'messages': [], 'evaluations': []})
    assert response.status_code == 400
    assert "Expected '1.0'" in response.json()['detail']

def test_invalid_backup_arrays_are_rejected():
    response = client.post('/api/import', json={'schema_version': '1.0', 'conversations': {}, 'messages': [], 'evaluations': []})
    assert response.status_code == 400

def test_json_backup_import_and_conversation_delete_cascade():
    backup = {
        'schema_version': '1.0',
        'conversations': [{'id': 'old-conversation-1', 'title': 'Imported test'}],
        'messages': [{'id': 10, 'conversation_id': 'old-conversation-1', 'role': 'user', 'content': 'Hello'}],
        'evaluations': [{'id': 10, 'conversation_id': 'old-conversation-1', 'run_id': 'old-run-1', 'prompt': 'Hello', 'model_id': 'demo/model:free', 'model_name': 'Demo model', 'response': 'Hi', 'status': 'success', 'latency_ms': 12, 'metrics': {'quality_proxy': 80}, 'rating': 5}]
    }
    imported = client.post('/api/import', json=backup)
    assert imported.status_code == 200
    assert imported.json()['imported_evaluations'] == 1
    conversation_id = client.get('/api/conversations').json()[0]['id']
    assert client.get(f'/api/conversations/{conversation_id}').status_code == 200
    assert client.delete(f'/api/conversations/{conversation_id}').status_code == 200
    assert all(item['id'] != conversation_id for item in client.get('/api/conversations').json())
