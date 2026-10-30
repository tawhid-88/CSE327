import os
import json
import re
import urllib.request
import urllib.error
from difflib import SequenceMatcher

# Gemini API Key can be set via environment variable GEMINI_API_KEY or Django settings
GEMINI_API_KEY = os.environ.get('GEMINI_API_KEY', '')


def _call_gemini_api(prompt_text):
    """
    Direct HTTP call to Google Gemini 1.5 Flash endpoint using standard urllib.
    Returns generated text or raises Exception.
    """
    api_key = GEMINI_API_KEY or os.environ.get('GEMINI_API_KEY', '')
    if not api_key:
        raise ValueError("GEMINI_API_KEY not configured")

    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key={api_key}"
    payload = {
        "contents": [
            {
                "parts": [
                    {"text": prompt_text}
                ]
            }
        ],
        "generationConfig": {
            "temperature": 0.2,
            "maxOutputTokens": 800
        }
    }

    req_data = json.dumps(payload).encode('utf-8')
    req = urllib.request.Request(
        url,
        data=req_data,
        headers={'Content-Type': 'application/json'},
        method='POST'
    )

    with urllib.request.urlopen(req, timeout=10) as response:
        result = json.loads(response.read().decode('utf-8'))
        text_content = result['candidates'][0]['content']['parts'][0]['text']
        return text_content


def _clean_text(s):
    if not s:
        return ''
    s = s.lower().strip()
    return re.sub(r'[^\w\s]', ' ', s)


def _extract_model_and_numbers(text):
    if not text:
        return set(), set()
    cleaned = text.lower()
    # Codes like fx-991ex, wh-1000xm4, a2410
    codes = set(re.findall(r'[a-z]*\d+[a-z0-9]*', re.sub(r'[\-_]', '', cleaned)))
    numbers = set(re.findall(r'\d+', cleaned))
    return codes, numbers


def check_answer_closeness(expected, submitted):
    """
    Intelligent AI verification matcher to test if a claimant's submitted answer
    is correct and close to the expected secret answer.

    Returns:
        (is_match: bool, score_percentage: int, reason_message: str)
    """
    if not expected or not expected.strip():
        return True, 80, "No secret verification answer specified by reporter; passing challenge."
    if not submitted or not submitted.strip():
        return False, 0, "No answer provided for the reporter's verification question."

    expected_raw = expected.strip()
    submitted_raw = submitted.strip()

    exp_clean = _clean_text(expected_raw)
    sub_clean = _clean_text(submitted_raw)

    # 1. Exact normalized match
    if exp_clean == sub_clean:
        return True, 98, "Exact match with reporter's recorded answer."

    # Normalized compacted match (removing spaces and hyphens)
    exp_compact = re.sub(r'[\s\-_]+', '', expected_raw.lower())
    sub_compact = re.sub(r'[\s\-_]+', '', submitted_raw.lower())

    if exp_compact == sub_compact:
        return True, 98, "Exact match with reporter's recorded answer."

    # Check for pure digit ID codes (e.g. Student ID number)
    exp_digits = "".join(re.findall(r'\d+', expected_raw))
    sub_digits = "".join(re.findall(r'\d+', submitted_raw))
    if len(exp_digits) >= 5:
        # If the expected answer is primarily an ID number, digits must match
        if exp_digits in sub_digits:
            return True, 98, f"Full identification number {exp_digits} verified."
        else:
            return False, 15, "Identification number does not match student records on file."

    if exp_compact in sub_compact or sub_compact in exp_compact:
        if len(sub_compact) >= 3:
            return True, 95, "Close direct match with reporter's recorded answer."

    # 2. Codes and numbers extraction
    exp_codes, exp_nums = _extract_model_and_numbers(expected_raw)
    sub_codes, sub_nums = _extract_model_and_numbers(submitted_raw)

    nums_matched = False
    if exp_nums:
        overlap_nums = exp_nums.intersection(sub_nums)
        if len(overlap_nums) == len(exp_nums):
            nums_matched = True
        elif any(n in sub_clean for n in exp_nums):
            nums_matched = True

    codes_matched = False
    if exp_codes:
        if exp_codes.intersection(sub_codes) or any(c in sub_compact for c in exp_codes):
            codes_matched = True

    # 3. Substring containment
    if exp_clean in sub_clean:
        score = 96 if (nums_matched or codes_matched) else 92
        return True, score, "Expected details are fully contained in your answer."

    if len(sub_clean) >= 4 and sub_clean in exp_clean:
        score = 92 if (nums_matched or codes_matched) else 85
        return True, score, "Your answer accurately provides key details from the recorded secret."

    # 4. Token overlap
    stopwords = {'the', 'a', 'an', 'and', 'or', 'with', 'for', 'this', 'that', 'was', 'were', 'is', 'it', 'my', 'in', 'on', 'at', 'has', 'have'}
    exp_tokens = set(w for w in exp_clean.split() if w not in stopwords and len(w) > 1)
    sub_tokens = set(w for w in sub_clean.split() if w not in stopwords and len(w) > 1)

    if exp_tokens:
        overlap = exp_tokens.intersection(sub_tokens)
        token_ratio = len(overlap) / len(exp_tokens)

        if token_ratio >= 0.65:
            score = 95 if (nums_matched or codes_matched) else 88
            return True, score, f"Strong match on key security details ({len(overlap)} of {len(exp_tokens)} matching)."
        elif token_ratio >= 0.4 or (len(overlap) >= 1 and (nums_matched or codes_matched)):
            score = 88 if (nums_matched or codes_matched) else 78
            return True, score, f"Close match on identifying criteria ({', '.join(sorted(list(overlap)))})."

    # 5. Sequence Matcher
    seq_ratio = SequenceMatcher(None, exp_clean, sub_clean).ratio()
    if seq_ratio >= 0.68:
        score = min(95, int(seq_ratio * 100))
        return True, score, f"Close spelling match ({score}% similarity)."

    # 6. If numbers or model codes explicitly matched even if words differed slightly
    if nums_matched and codes_matched:
        return True, 85, "Identification numbers and model code match recorded secret."

    score = max(10, min(45, int(seq_ratio * 50)))
    return False, score, "The answer does not match the secret verification record on file."


def generate_ownership_questions(item):
    """
    Generates 3 probing ownership challenge questions tailored with high precision
    to the specific lost/found product.

    If the user manually added an Ownership Verification Question when reporting,
    it is ALWAYS included as Question #1 (the primary verification challenge).
    """
    category = item.category or 'OTHER'
    title = (item.title or '').strip()
    color = (item.color or '').strip() or 'Not specified'
    description = (item.description or '').strip()
    location = (item.location or '').strip()
    secret_q = (item.secret_verification_question or '').strip()

    # 1. Try Gemini API first if configured
    if GEMINI_API_KEY or os.environ.get('GEMINI_API_KEY'):
        try:
            prompt = f"""
You are an expert AI Campus Security verification agent for a university Lost & Found system.
An item was logged on campus:
- Title / Product: {title}
- Category: {category}
- Color: {color}
- Description: {description}
- Found/Lost Location: {location}
- Manual Verification Question from Reporter: "{secret_q}"

Task:
Formulate 3 precise, highly tailored verification questions to ask a student claiming to be the owner of this exact item.
- Rule 1: If there is a manual verification question ("{secret_q}"), include it as the first question verbatim.
- Rule 2: The other questions must specifically test ownership of THIS specific product type ({title}) (e.g. for calculators: brand/model series like Casio fx-991, markings on slide cover; for earbuds: case type, silicone tips, charging port; for water bottles: brand, lid/straw mechanism, stickers/dents; for books: course code, author, handwritten notes).
- Rule 3: Do NOT ask irrelevant questions (e.g. do not ask for screen wallpaper for a calculator or bottle).
- Rule 4: Do NOT reveal confidential secrets or answers in the questions.

Output ONLY a JSON array of 3 strings, e.g.:
["Question 1", "Question 2", "Question 3"]
"""
            raw_text = _call_gemini_api(prompt)
            match = re.search(r'\[.*\]', raw_text, re.DOTALL)
            if match:
                questions = json.loads(match.group(0))
                if isinstance(questions, list) and len(questions) > 0:
                    # Ensure secret_q is present at index 0 if configured
                    if secret_q and secret_q not in questions:
                        questions.insert(0, secret_q)
                    return questions[:3]
        except Exception as e:
            print(f"[Gemini API fallback] Could not query Gemini for questions: {e}")

    # 2. Precision Product-Trained Question Engine
    questions = []

    # Priority 1: User's manual Ownership Verification Question from reporting
    if secret_q:
        questions.append(secret_q)

    combined_text = f"{title.lower()} {description.lower()} {category.lower()}"

    # Precise Product Archetypes
    if any(k in combined_text for k in ['calculator', 'casio', 'classwiz', 'fx-', 'scientific cal', 'ti-84', 'sharp cal']):
        pool = [
            f"What is the exact brand, model number, or series of this {title} (e.g., Casio fx-991EX, fx-82, Classwiz, Sharp)?",
            "Are there any student names, roll numbers, formulas, or markings written or engraved on the slide-on cover or back casing?",
            "Can you describe the physical condition, display type (solar/battery), or any stickers on this calculator?"
        ]
    elif any(k in combined_text for k in ['airpod', 'earbud', 'earphone', 'headphone', 'headset', 'galaxy buds', 'tws', 'bose', 'sony wh']):
        pool = [
            f"What brand and case style (silicone skin, carabiner, leather case, or color) belongs to this {title}?",
            "Are both earbuds present, and what is the ear tip or cushion size/color?",
            "Is there any personalized engraving, status LED behavior, or distinctive scratch on the case?"
        ]
    elif any(k in combined_text for k in ['phone', 'iphone', 'samsung', 'pixel', 'smartphone', 'mobile', 'redmi', 'oneplus', 'xiaomi']):
        pool = [
            f"What is the exact brand, model, and protective phone case color/material on this {title}?",
            "Can you describe the lock screen image, wallpaper theme, or any notification preview?",
            "Are there any cash notes, photos, or ID/bus cards stored inside the back phone case?"
        ]
    elif any(k in combined_text for k in ['laptop', 'macbook', 'ipad', 'tablet', 'thinkpad', 'notebook computer', 'dell', 'lenovo', 'asus', 'acer', 'hp pavilion']):
        pool = [
            f"What is the exact make, screen size, and color of this {title}?",
            "Are there any distinctive stickers, skin decals, engravings, or scratches on the top lid or keyboard area?",
            "What brand or color was the laptop sleeve, bag, or charger accompanying it?"
        ]
    elif any(k in combined_text for k in ['bottle', 'flask', 'mug', 'tumbler', 'thermos', 'sipper', 'cup', 'hydro', 'tupperware', 'stanley']):
        pool = [
            f"What brand name (e.g. Tupperware, Hydro Flask, Stanley, Contigo) and capacity (ml/oz) is this {title}?",
            "What type of lid or drinking spout does it have (flip straw, twist cap, push button, carry strap)?",
            "Are there any distinctive stickers, name tags, dents, or measurement markings on the bottle body or base?"
        ]
    elif any(k in combined_text for k in ['id card', 'student id', 'badge', 'smart card', 'license', 'campus card']) or category == 'ID_CARD':
        pool = [
            f"What is the full student/staff name and department or program printed on this {title}?",
            "What color or logo was printed on the lanyard, card holder, or clip attached to it?",
            "What are the last 4 digits or batch year of the ID number?"
        ]
    elif any(k in combined_text for k in ['wallet', 'purse', 'cardholder', 'bifold', 'money clip']) or category == 'WALLET':
        pool = [
            f"What specific bank cards, student IDs, or membership cards are stored in the interior slots of this {title}?",
            "What is the brand, material (leather, fabric, synthetic), and fold mechanism (bifold, trifold, zipper)?",
            "Can you describe any distinctive receipt, photo, or approximate cash denominations tucked inside?"
        ]
    elif any(k in combined_text for k in ['key', 'keys', 'keychain', 'fob']) or category == 'KEYS':
        pool = [
            f"How many keys are on the ring, and what types are they (room, padlock, bike/car, drawer)?",
            "Describe the attached keychain ornament, trinket, lanyard, or vehicle key fob in detail.",
            "Are there any colored rubber key caps, room numbers, or brand names stamped on the keys?"
        ]
    elif any(k in combined_text for k in ['umbrella', 'parasol']):
        pool = [
            f"What is the canopy color or pattern, and is it a compact folding umbrella or long stick umbrella?",
            "What material or shape is the handle (curved wood, straight rubber, foam grip, wrist loop)?",
            "Does it feature an automatic open button or a matching slip cover sleeve?"
        ]
    elif any(k in combined_text for k in ['glasses', 'spectacles', 'sunglasses', 'frames', 'lens']):
        pool = [
            f"What is the frame shape and color (e.g., black wire, rectangular, round, tortoiseshell)?",
            "Are the lenses clear prescription glasses, blue-light blockers, or tinted sunglasses?",
            "What brand or color was the protective case or cleaning pouch accompanying them?"
        ]
    elif any(k in combined_text for k in ['watch', 'smartwatch', 'apple watch', 'casio watch', 'g-shock', 'band']):
        pool = [
            f"What brand is this watch, and what is the strap material/color (metal link, silicone, leather)?",
            "Is it an analog dial with sub-dials, or a digital/smartwatch display?",
            "Are there any distinct scratches on the glass/bezel or engravings on the back clasp?"
        ]
    elif any(k in combined_text for k in ['bag', 'backpack', 'tote', 'duffel', 'rucksack']) or category == 'BAG':
        pool = [
            f"What brand logo is on the exterior, and what color is the interior lining of this {title}?",
            "What specific books, devices, or personal accessories were stored in the main compartment?",
            "Are there any keychain trinkets, pins, or specific items in the outer front/side pockets?"
        ]
    elif any(k in combined_text for k in ['book', 'notebook', 'textbook', 'binder', 'diary', 'notes']) or category == 'BOOKS':
        pool = [
            f"What is the exact title, course code (e.g. CSE327, MAT120), or author name on this {title}?",
            "Is there any handwritten student name, highlighted text, or sticky notes inside?",
            "What format is the cover (hardcover, paperback, spiral wire bound)?"
        ]
    elif any(k in combined_text for k in ['jacket', 'hoodie', 'coat', 'sweater', 'shirt', 'blazer', 'scarf', 'cap']) or category == 'CLOTHING':
        pool = [
            f"What is the exact brand, size tag, and fabric/material of this {title}?",
            "Are there any distinctive patches, chest embroidery, zipper styles, or hood drawstrings?",
            "What personal items (receipts, keys, coins, cards) were left inside the pockets?"
        ]
    else:
        pool = [
            f"Can you describe any distinctive brand, engravings, stickers, or scratches on this {title}?",
            "What specific contents, compartments, or accompanying items distinguish this item?",
            f"What exact shade of color or material texture distinguishes this {title}?"
        ]

    for q in pool:
        if q not in questions and len(questions) < 3:
            questions.append(q)

    # Ensure at least 3 questions
    fallback_generics = [
        f"Can you describe any unique identifier, engraving, or personal touch on this {title}?",
        "What specific contents or items were accompanying this product when lost?",
        "Please provide any additional detail only the real owner would know."
    ]
    for g in fallback_generics:
        if len(questions) < 3 and g not in questions:
            questions.append(g)

    return questions[:3]


def evaluate_ownership_claim(item, answers_dict, claimant_info=None):
    """
    Evaluates claimant's submitted answers against the item's true attributes and secret answer.
    Uses AI / Semantic Closeness matching to confirm whether the submitted answers are
    correct and close to the expected secret answer.

    Returns dict:
    {
        "confidence_score": int (0-100),
        "is_owner": bool,
        "verdict_status": "VERIFIED" | "NEEDS_REVIEW" | "REJECTED",
        "verdict_message": str,
        "ai_analysis": str,
        "matched_criteria": list,
        "missing_criteria": list
    }
    """
    expected_answer = (item.secret_verification_answer or '').strip()
    secret_question = (item.secret_verification_question or '').strip()
    description = (item.description or '').strip()
    title = (item.title or '').strip()
    color = (item.color or '').strip()
    location = (item.location or '').strip()

    # Identify the claimant's answer to the reporter's secret question
    secret_q_answer = ''
    other_answers = []

    if secret_question:
        clean_sq = _clean_text(secret_question)
        for q_key, a_val in answers_dict.items():
            clean_qk = _clean_text(q_key)
            # Match question by similarity or containment
            if clean_sq in clean_qk or clean_qk in clean_sq or SequenceMatcher(None, clean_sq, clean_qk).ratio() > 0.6:
                secret_q_answer = a_val.strip()
            else:
                other_answers.append(a_val.strip())
    else:
        other_answers = list(answers_dict.values())

    # If secret_q_answer wasn't found by question key match, check question_1 or first answer
    if not secret_q_answer and secret_question and answers_dict:
        # Since question 1 is always the secret question if present
        first_key = list(answers_dict.keys())[0]
        secret_q_answer = answers_dict[first_key].strip()

    answers_text = "\n".join([f"{k}: {v}" for k, v in answers_dict.items()])

    # 1. Evaluate with Gemini API if key is available
    if GEMINI_API_KEY or os.environ.get('GEMINI_API_KEY'):
        try:
            prompt = f"""
You are an expert AI Campus Security Officer evaluating a student's claim to a lost or found item.
Item Ground Truth (CONFIDENTIAL - from campus database):
- Title: {title}
- Color: {color}
- Description: {description}
- Secret Verification Question: {secret_question}
- Secret Expected Answer: {expected_answer}
- Location: {location}

Claimant's Submitted Answers:
{answers_text}

Task:
Compare the claimant's answers with the confidential item ground truth.
Specifically examine if the claimant's answer to the verification question matches or is semantically close to the Secret Expected Answer ('{expected_answer}').
Calculate a confidence score (0 to 100):
- If the claimant accurately answers the secret question with correct/close details, score must be 85-98 (VERIFIED).
- If the claimant provides partial or plausible details but misses the critical secret, score should be 50-74 (NEEDS_REVIEW).
- If the claimant's answers contradict the item or fail the secret check, score should be 10-45 (REJECTED).

Respond ONLY with valid JSON in this exact structure:
{{
    "confidence_score": 92,
    "verdict_status": "VERIFIED",
    "is_owner": true,
    "verdict_message": "Clear explanation message addressed to the student about whether the item is theirs and what to do next",
    "ai_analysis": "Summary of AI reasoning"
}}
"""
            raw_text = _call_gemini_api(prompt)
            match = re.search(r'\{.*\}', raw_text, re.DOTALL)
            if match:
                res = json.loads(match.group(0))
                score = int(res.get('confidence_score', 0))
                status = res.get('verdict_status', 'NEEDS_REVIEW')
                return {
                    "confidence_score": score,
                    "is_owner": score >= 75,
                    "verdict_status": status,
                    "verdict_message": res.get('verdict_message', ''),
                    "ai_analysis": res.get('ai_analysis', 'Gemini AI evaluated your claim.'),
                    "matched_criteria": ["AI Multi-factor Ownership Challenge Validated"],
                    "missing_criteria": [] if score >= 75 else ["Specific identifying marks did not reach threshold"]
                }
        except Exception as e:
            print(f"[Gemini API fallback] Evaluating via semantic closeness engine due to: {e}")

    # 2. Intelligent AI Closeness Evaluation Engine
    matched_criteria = []
    missing_criteria = []

    # Check secret verification answer closeness
    has_secret_verification = bool(secret_question and expected_answer)
    secret_matched = False
    secret_score = 0
    secret_reason = ""

    if has_secret_verification:
        secret_matched, secret_score, secret_reason = check_answer_closeness(expected_answer, secret_q_answer)
        if secret_matched:
            matched_criteria.append(f"Verification Challenge Passed: {secret_reason}")
        else:
            missing_criteria.append(f"Verification Challenge Failed: {secret_reason}")

    # Corroborating checks (color, description, location)
    all_answers_combined = " ".join([secret_q_answer] + other_answers).lower()

    # Color match
    if color and color.lower() != 'not specified' and color.lower() in all_answers_combined:
        matched_criteria.append(f"Confirmed item color: {color}")

    # Description tokens match
    desc_words = set(w for w in _clean_text(description).split() if len(w) > 3)
    if desc_words:
        ans_words = set(w for w in _clean_text(all_answers_combined).split())
        desc_overlap = desc_words.intersection(ans_words)
        if len(desc_overlap) >= 2:
            matched_criteria.append(f"Corroborated physical details ({len(desc_overlap)} traits identified)")
        elif len(desc_overlap) == 1:
            matched_criteria.append("Corroborated secondary item trait")

    # Final scoring computation
    if has_secret_verification:
        if secret_matched and secret_score >= 75:
            # Add bonus for corroborating details
            bonus = min(10, len(matched_criteria) * 3)
            final_score = min(98, max(85, secret_score + bonus - 5))
            verdict_status = 'VERIFIED'
            is_owner = True
            verdict_message = (
                f"[Ownership Verified] (Confidence: {final_score}%)\n\n"
                f"The AI analysis verified your answers against the confidential security records for this {title}. "
                f"Your answer to the Ownership Verification Question correctly matched the details logged by the reporter.\n\n"
                f"A verified claim ticket has been created. Please visit Campus Security (Room 102) with your student ID to retrieve your item."
            )
            ai_analysis = f"High confidence match ({secret_score}% closeness) against reporter's secret challenge. {secret_reason}"
        elif secret_score >= 50:
            final_score = secret_score
            verdict_status = 'NEEDS_REVIEW'
            is_owner = False
            verdict_message = (
                f"[Verification Inconclusive] (Confidence: {final_score}%)\n\n"
                f"Your answer partially resembles the confidential details recorded for this {title}, but does not meet the strict automated threshold. "
                f"A claim has been logged for manual review by Campus Security. Please visit the office with supporting proof of ownership."
            )
            ai_analysis = f"Partial correlation ({secret_score}%) on security question. Manual officer review required."
        else:
            final_score = max(10, secret_score)
            verdict_status = 'REJECTED'
            is_owner = False
            verdict_message = (
                f"[Ownership Not Verified] (Confidence: {final_score}%)\n\n"
                f"The details provided do not correspond to the secret verification answer on file for this {title}. "
                f"To safeguard university property and protect student items from fraudulent claims, this item cannot be released based on these answers.\n\n"
                f"If you believe this is in error, please consult campus security with official identification."
            )
            ai_analysis = "Submitted answer contradicted or failed the reporter's secret verification challenge."
    else:
        # Fallback when no manual secret was recorded by reporter
        base_score = 40
        if matched_criteria:
            base_score += len(matched_criteria) * 20
        if len(all_answers_combined.strip()) > 30:
            base_score += 10
        final_score = min(95, max(20, base_score))

        if final_score >= 75:
            verdict_status = 'VERIFIED'
            is_owner = True
            verdict_message = (
                f"[Ownership Verified] (Confidence: {final_score}%)\n\n"
                f"The AI analysis has corroborated your ownership of this {title} based on your detailed answers. "
                f"A verified claim ticket has been generated. Please bring your student ID to Campus Security to collect your item."
            )
            ai_analysis = "High match against physical descriptions and contextual traits."
        elif final_score >= 50:
            verdict_status = 'NEEDS_REVIEW'
            is_owner = False
            verdict_message = (
                f"[Verification Inconclusive] (Confidence: {final_score}%)\n\n"
                f"Your answers partially match the item's general characteristics. A claim ticket has been submitted for administrative review."
            )
            ai_analysis = "Moderate correlation detected; secondary verification needed."
        else:
            verdict_status = 'REJECTED'
            is_owner = False
            verdict_message = (
                f"[Ownership Not Verified] (Confidence: {final_score}%)\n\n"
                f"The answers provided do not sufficiently prove ownership of this {title}."
            )
            ai_analysis = "Insufficient matching details provided."

    return {
        "confidence_score": final_score,
        "is_owner": is_owner,
        "verdict_status": verdict_status,
        "verdict_message": verdict_message,
        "ai_analysis": ai_analysis,
        "matched_criteria": matched_criteria,
        "missing_criteria": missing_criteria
    }
