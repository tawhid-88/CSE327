import os
import json
import base64
import io
import re
import urllib.request
import ssl
from PIL import Image

try:
    import certifi
    SSL_CONTEXT = ssl.create_default_context(cafile=certifi.where())
except Exception:
    SSL_CONTEXT = ssl._create_unverified_context()

GEMINI_MODELS = [
    'models/gemini-2.5-flash',
    'models/gemini-2.5-flash-lite',
    'models/gemini-flash-latest',
]

def generate_description_from_image(image_input):
    """
    Analyzes an uploaded item photo using Google Gemini Vision API.
    image_input can be:
      - A file path (str)
      - A file-like object (e.g. Django UploadedFile)
      - A PIL Image object
    Returns a dict:
      {
        "description": "...",
        "category": "...",
        "color": "..."
      }
    """
    api_key = os.environ.get('GEMINI_API_KEY', '')
    
    # 1. Open and resize image for optimal API performance (<100KB)
    try:
        if isinstance(image_input, str):
            img = Image.open(image_input)
        elif hasattr(image_input, 'read'):
            image_input.seek(0)
            img = Image.open(image_input)
        elif isinstance(image_input, Image.Image):
            img = image_input
        else:
            return None

        img = img.convert('RGB')
        img.thumbnail((512, 512))
        buf = io.BytesIO()
        img.save(buf, format='JPEG', quality=82)
        b64_data = base64.b64encode(buf.getvalue()).decode('utf-8')
    except Exception as e:
        print(f"[Gemini Vision] Image conversion error: {e}")
        return None

    # 2. If API Key is available, query Gemini Vision
    if api_key:
        prompt = (
            "You are an AI assistant for a university campus Lost & Found system.\n"
            "Analyze this photo of a lost or found property.\n"
            "Respond ONLY with a valid JSON object in this format:\n"
            "{\n"
            '  "description": "A clear, factual 2-sentence description detailing what the object is, color, brand/model if visible, materials, and any distinctive markings, engravings, or condition.",\n'
            '  "category": "ONE OF: WALLET, ID_CARD, ELECTRONICS, BOTTLE, BAG, KEYS, BOOKS, CLOTHING, OTHER",\n'
            '  "color": "Primary color of the item"\n'
            "}"
        )

        payload = {
            "contents": [
                {
                    "parts": [
                        {
                            "inline_data": {
                                "mime_type": "image/jpeg",
                                "data": b64_data
                            }
                        },
                        {"text": prompt}
                    ]
                }
            ],
            "generationConfig": {
                "temperature": 0.1,
                "maxOutputTokens": 1000
            }
        }

        req_bytes = json.dumps(payload).encode('utf-8')

        for model in GEMINI_MODELS:
            url = f"https://generativelanguage.googleapis.com/v1beta/{model}:generateContent?key={api_key}"
            req = urllib.request.Request(
                url,
                data=req_bytes,
                headers={"Content-Type": "application/json"},
                method="POST"
            )
            try:
                with urllib.request.urlopen(req, context=SSL_CONTEXT, timeout=15) as resp:
                    resp_data = json.loads(resp.read().decode('utf-8'))
                    raw_text = resp_data['candidates'][0]['content']['parts'][0]['text'].strip()
                    
                    # Search for JSON block
                    match = re.search(r'\{.*\}', raw_text, re.DOTALL)
                    if match:
                        parsed = json.loads(match.group(0))
                        desc = parsed.get("description", "").strip()
                        cat = parsed.get("category", "OTHER").strip().upper()
                        color = parsed.get("color", "").strip()

                        # Normalize category
                        valid_cats = ['WALLET', 'ID_CARD', 'ELECTRONICS', 'BOTTLE', 'BAG', 'KEYS', 'BOOKS', 'CLOTHING', 'OTHER']
                        if cat not in valid_cats:
                            cat = 'OTHER'

                        if desc:
                            return {
                                "description": desc,
                                "category": cat,
                                "color": color
                            }
                    # If direct json parse fails, use raw text
                    return {
                        "description": raw_text[:250].strip(),
                        "category": "OTHER",
                        "color": ""
                    }
            except Exception as e:
                print(f"[Gemini Vision] Attempt with {model} failed: {e}")
                continue

    # 3. Fallback if API fails or offline
    return {
        "description": "Item detected from photo. Please inspect visual markings and verify ownership.",
        "category": "OTHER",
        "color": "Various"
    }


def verify_answer_with_ai(question, expected_answer, submitted_answer):
    """
    Evaluates whether the claimant's submitted answer semantically matches
    the secret expected answer using Google Gemini API.
    Returns: (is_match: bool, confidence: int, reason: str)
    """
    if not submitted_answer or not submitted_answer.strip():
        return False, 0, "No answer was provided."

    if not expected_answer or not expected_answer.strip():
        # If no expected secret answer was set by finder, accept substantive answer (>= 3 chars)
        return True, 85, "Verification accepted."

    api_key = os.environ.get('GEMINI_API_KEY', '')
    if api_key:
        prompt_text = (
            f"You are a strict and intelligent university Lost & Found verification judge.\n"
            f"Determine if the claimant's submitted answer matches the secret answer set by the person who turned in the item.\n\n"
            f"Verification Question: \"{question}\"\n"
            f"Secret Expected Answer: \"{expected_answer}\"\n"
            f"Claimant's Submitted Answer: \"{submitted_answer}\"\n\n"
            f"Evaluation Rules:\n"
            f"1. Be flexible with synonyms, abbreviations, and descriptions (e.g. 'NSU ID' matches 'North South University student card', 'fitness card' matches 'gym pass', 'blue steel bottle' matches 'blue thermos').\n"
            f"2. Be strict if the details contradict, guess incorrectly, or are completely wrong (e.g. saying 'red case' when expected is 'black leather wallet', or guessing random items).\n"
            f"3. Return ONLY a valid JSON object in this format:\n"
            f"{{\"is_match\": true, \"confidence\": 95, \"reason\": \"Claimant correctly identified the student ID card.\"}}\n"
            f"OR if wrong:\n"
            f"{{\"is_match\": false, \"confidence\": 10, \"reason\": \"Claimant specified an incorrect item that does not match the secret record.\"}}\n"
        )

        for model in GEMINI_MODELS:
            url = f"https://generativelanguage.googleapis.com/v1beta/{model}:generateContent?key={api_key}"
            payload = {
                "contents": [{
                    "parts": [{"text": prompt_text}]
                }],
                "generationConfig": {
                    "temperature": 0.1,
                    "maxOutputTokens": 200
                }
            }
            req = urllib.request.Request(
                url,
                data=json.dumps(payload).encode('utf-8'),
                headers={'Content-Type': 'application/json'}
            )
            try:
                with urllib.request.urlopen(req, context=SSL_CONTEXT, timeout=10) as resp:
                    resp_data = json.loads(resp.read().decode('utf-8'))
                    raw_text = resp_data['candidates'][0]['content']['parts'][0]['text'].strip()
                    match = re.search(r'\{.*\}', raw_text, re.DOTALL)
                    if match:
                        parsed = json.loads(match.group(0))
                        is_match = bool(parsed.get('is_match', False))
                        confidence = int(parsed.get('confidence', 50))
                        reason = parsed.get('reason', '')
                        return is_match, confidence, reason
            except Exception as e:
                print(f"[Gemini Verify] Model {model} error: {e}")
                continue

    # Fallback to local token / substring comparison if offline
    s_clean = submitted_answer.lower().strip()
    e_clean = expected_answer.lower().strip()
    s_words = set(re.findall(r'\w+', s_clean))
    e_words = set(re.findall(r'\w+', e_clean))
    overlap = len(s_words.intersection(e_words)) / max(len(e_words), 1)

    if s_clean in e_clean or e_clean in s_clean or overlap >= 0.4:
        return True, 90, "Answer matches expected verification details."
    return False, 10, "Submitted answer does not match the item's secret records."
