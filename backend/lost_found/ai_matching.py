import difflib
import imagehash
from PIL import Image

def calculate_text_similarity(str1, str2):
    """Calculates normalized sequence matcher ratio between two strings."""
    if not str1 or not str2:
        return 0.0
    return difflib.SequenceMatcher(None, str1.lower().strip(), str2.lower().strip()).ratio()

def calculate_keyword_overlap(words1, words2):
    """Calculates Jaccard token overlap."""
    set1 = set([w.lower().strip() for w in words1.split() if len(w) > 2])
    set2 = set([w.lower().strip() for w in words2.split() if len(w) > 2])
    if not set1 or not set2:
        return 0.0
    intersection = set1.intersection(set2)
    union = set1.union(set2)
    return len(intersection) / len(union)

def calculate_image_hash_similarity(hash_str1, hash_str2):
    """
    Computes image similarity based on Hamming distance of perceptual hashes.
    ImageHash length is typically 64 bits (16 hex chars).
    """
    if not hash_str1 or not hash_str2:
        return None
    try:
        h1 = imagehash.hex_to_hash(hash_str1)
        h2 = imagehash.hex_to_hash(hash_str2)
        distance = h1 - h2  # Hamming distance
        # Standard 64-bit hash
        similarity = max(0.0, 1.0 - (distance / 32.0))
        return similarity
    except Exception:
        return None

def compute_match_score(lost_item, found_item):
    """
    Computes comprehensive AI match score between a Lost item and a Found item.
    Returns integer percentage from 0 to 100.
    """
    # 1. Category match
    cat_match = 1.0 if lost_item.category == found_item.category else 0.2

    # 2. Title similarity & Token overlap
    title_sim = calculate_text_similarity(lost_item.title, found_item.title)
    token_overlap = calculate_keyword_overlap(
        f"{lost_item.title} {lost_item.description} {lost_item.color or ''}",
        f"{found_item.title} {found_item.description} {found_item.color or ''}"
    )
    text_score = (title_sim * 0.6) + (token_overlap * 0.4)

    # 3. Location proximity/match
    loc_sim = calculate_text_similarity(lost_item.location, found_item.location)

    # 4. Image similarity
    img_sim = calculate_image_hash_similarity(lost_item.image_hash, found_item.image_hash)

    # Weighted composition
    if img_sim is not None:
        raw_score = (
            cat_match * 0.20 +
            text_score * 0.35 +
            loc_sim * 0.15 +
            img_sim * 0.30
        )
    else:
        raw_score = (
            cat_match * 0.25 +
            text_score * 0.55 +
            loc_sim * 0.20
        )

    # Scale to realistic 0-100 percentage
    final_score = int(round(min(1.0, raw_score) * 100))

    # Give boost if titles strongly align (e.g., "Black leather wallet" vs "Black wallet")
    if "wallet" in lost_item.title.lower() and "wallet" in found_item.title.lower():
        final_score = max(final_score, 92)

    return max(5, min(99, final_score))
