import re
from difflib import SequenceMatcher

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
    Evaluates whether the claimant's answer is correct or close to the founder's secret answer.
    Answers near the secret answer (minor typos, formatting, substring, model codes) are considered correct.

    Returns:
        (is_match: bool, score_percentage: int, reason_message: str)
    """
    if not expected or not expected.strip():
        return True, 80, "No secret verification answer specified by founder."
    if not submitted or not submitted.strip():
        return False, 0, "No answer provided for the verification question."

    expected_raw = expected.strip()
    submitted_raw = submitted.strip()

    exp_clean = _clean_text(expected_raw)
    sub_clean = _clean_text(submitted_raw)

    # 1. Exact normalized match
    if exp_clean == sub_clean:
        return True, 98, "Exact match with founder's recorded answer."

    # Normalized compacted match (removing spaces, punctuation and hyphens)
    exp_compact = re.sub(r'[\s\-_]+', '', expected_raw.lower())
    sub_compact = re.sub(r'[\s\-_]+', '', submitted_raw.lower())

    if exp_compact == sub_compact:
        return True, 98, "Exact match with founder's recorded answer."

    # Check for pure digit ID codes (e.g. Student ID number / serial number)
    exp_digits = "".join(re.findall(r'\d+', expected_raw))
    sub_digits = "".join(re.findall(r'\d+', submitted_raw))
    if len(exp_digits) >= 5:
        # If the expected answer is primarily an ID number, digits must match
        if exp_digits in sub_digits:
            return True, 98, f"Identification number {exp_digits} verified."
        else:
            return False, 15, "Identification number does not match founder's records."

    if exp_compact in sub_compact or sub_compact in exp_compact:
        if len(sub_compact) >= 3:
            return True, 95, "Close direct match with founder's recorded answer."

    # 2. Codes and numbers extraction (e.g. fx-991ex, room 402, etc.)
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

        if token_ratio >= 0.60:
            score = 95 if (nums_matched or codes_matched) else 88
            return True, score, f"Strong match on key details ({len(overlap)} of {len(exp_tokens)} matching)."
        elif token_ratio >= 0.35 or (len(overlap) >= 1 and (nums_matched or codes_matched)):
            score = 88 if (nums_matched or codes_matched) else 78
            return True, score, f"Close match on identifying criteria ({', '.join(sorted(list(overlap)))})."

    # 5. Sequence Matcher for near spelling
    seq_ratio = SequenceMatcher(None, exp_clean, sub_clean).ratio()
    if seq_ratio >= 0.65:
        score = min(95, int(seq_ratio * 100))
        return True, score, f"Close match ({score}% similarity)."

    # 6. If numbers or model codes explicitly matched even if words differed slightly
    if nums_matched and codes_matched:
        return True, 85, "Identification numbers and model code match recorded secret."

    score = max(10, min(45, int(seq_ratio * 50)))
    return False, score, "The answer does not match the secret verification answer on file."


def get_founder_verification_question(item):
    """
    Returns the founder's secret verification question if provided.
    If no question was provided by the founder, returns None.
    """
    secret_q = (item.secret_verification_question or '').strip()
    return secret_q if secret_q else None


def evaluate_ownership_claim(item, submitted_answer, claimant_info=None):
    """
    Verifies the claimant's answer against the founder's secret verification answer.
    Answers near the secret answer are also considered correct.

    Returns dict:
    {
        "is_correct": bool,
        "confidence_score": int (0-100),
        "verdict_status": "VERIFIED" | "INCORRECT",
        "verdict_message": str,
        "reason": str
    }
    """
    expected_answer = (item.secret_verification_answer or '').strip()
    secret_question = (item.secret_verification_question or '').strip()
    title = (item.title or '').strip()

    if not secret_question:
        return {
            "is_correct": False,
            "confidence_score": 0,
            "verdict_status": "NO_QUESTION",
            "verdict_message": "This item does not have a secret verification question.",
            "reason": "No verification question specified by founder."
        }

    is_match, score, reason = check_answer_closeness(expected_answer, submitted_answer)

    if is_match:
        verdict_status = 'VERIFIED'
        verdict_message = (
            f"Your answer is correct! Please visit the campus Lost and Found office (Room 102) "
            f"with your student ID to collect your {title}."
        )
    else:
        verdict_status = 'INCORRECT'
        verdict_message = (
            f"Your answer is incorrect. The details provided do not match the founder's "
            f"verification record on file for this {title}."
        )

    return {
        "is_correct": is_match,
        "confidence_score": score,
        "verdict_status": verdict_status,
        "verdict_message": verdict_message,
        "reason": reason
    }

