import os

# Tests must never call the real Groq: a blank key means "not configured".
os.environ["GROQ_API_KEY"] = ""


import pytest


@pytest.fixture(autouse=True)
def clean_model_skip_list():
    """The shared skip list of failed AI models starts empty in every test."""
    from ai_guidance import model_health

    model_health.cooldown_until.clear()
    model_health.reset_latency()
    yield
    model_health.cooldown_until.clear()
    model_health.reset_latency()
