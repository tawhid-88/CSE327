import os

# Tests must never call the real Groq: a blank key means "not configured".
os.environ["GROQ_API_KEY"] = ""
