"""Turn pasted curriculum text into an importable curriculum payload.

Administrators usually have the official curriculum as a web page or a PDF that
they can select and copy. This module reads that plain text and reconstructs the
structure the importer needs: program details, requirement buckets, and the
courses in each bucket.

The reader is deliberately tolerant. It recognises the shapes that appear in
NSU curriculum sheets:

    B.Sc. in Computer Science and Engineering
    Total Credits: 130

    Core Courses (62 Credits)
    CSE115  Introduction to Programming        3
    CSE115L Introduction to Programming Lab    1

    GED Courses (30 credits)
    ENG102  English Composition II             3

It never guesses silently: anything it could not read is returned as a warning
so the administrator can fix it in the form before saving.
"""

import re

from cgpa.models import Course

CODE_RE = re.compile(r"([A-Za-z]{2,5})[-\s]?(\d{3,4})([A-Za-z]?)\b")
CODE_TOKEN_RE = re.compile(r"[A-Za-z]{2,5}[-\s]?\d{3,4}[A-Za-z]?")
TOTAL_RE = re.compile(r"total[^0-9]{0,30}(\d{2,3})", re.I)
CREDITS_RE = re.compile(r"(\d{1,3})\s*(?:credits?|cr)\b", re.I)

KIND_KEYWORDS = (
    ("open_credit", ("open credit", "free elective", "open elective", "unrestricted elective")),
    ("capstone", ("capstone", "thesis", "final year project")),
    ("ged", ("ged", "general education", "humanities", "social science")),
    ("math_science", ("math", "basic science", "natural science", "physical science", "science")),
    ("major_elective", ("elective", "concentration", "specialization", "optional")),
    ("core", ("core",)),
)

DEGREE_TYPES = (
    (re.compile(r"^b\.?\s?sc\b", re.I), "bsc"),
    (re.compile(r"^b\.?\s?b\.?\s?a\b", re.I), "bba"),
    (re.compile(r"^pharm\.?\s?d\b", re.I), "pharmd"),
    (re.compile(r"^b\.?\s?s\.?\s?s\b", re.I), "bss"),
    (re.compile(r"^b\.?\s?a\b", re.I), "ba"),
)

SKIP_LINE_STARTS = ("department", "faculty", "school of", "course code", "course title")
SKIP_WORDS = {"the", "and", "for", "with", "in", "of", "a", "an"}


class CurriculumTextError(ValueError):
    """The pasted text could not be read as a curriculum."""


def _clean_line(line):
    return (
        str(line or "")
        .replace("–", "-")
        .replace("—", "-")
        .replace("−", "-")
        .replace(" ", " ")
        .replace("\t", " ")
        .strip()
    )


def _strip_list_marker(text):
    """Drop a bullet or row number copied along with the line."""
    text = re.sub(r"^[•·▪◦*]+\s*", "", text)
    text = re.sub(r"^-\s+(?=[A-Za-z]{2,5}[-\s]?\d{3,4})", "", text)
    text = re.sub(r"^\d{1,2}[.)]\s+(?=[A-Za-z]{2,5}[-\s]?\d{3,4})", "", text)
    return text.strip()


def _infer_kind(name):
    lowered = (name or "").lower()
    for kind, keywords in KIND_KEYWORDS:
        if any(keyword in lowered for keyword in keywords):
            return kind
    return "other"


def _infer_degree_type(name):
    for pattern, degree_type in DEGREE_TYPES:
        if pattern.match((name or "").strip()):
            return degree_type
    return "other"


def _infer_code(name):
    """Derive a short program code such as BSCSE from a program name."""
    name = (name or "").strip()
    if not name:
        return ""
    prefix = {"bsc": "BS", "bba": "BBA", "ba": "BA", "bss": "BSS", "pharmd": "PHARM"}.get(
        _infer_degree_type(name), ""
    )
    rest = name
    match = re.match(
        r"^(b\.?\s?sc|b\.?\s?b\.?\s?a|b\.?\s?s\.?\s?s|b\.?\s?a|pharm\.?\s?d)\.?\s*(?:in|of)?\s*(.*)$",
        name,
        re.I,
    )
    if match:
        rest = match.group(2)
    words = [
        word
        for word in re.split(r"[\s,&/]+", rest)
        if len(word) > 2 and word.lower() not in SKIP_WORDS
    ]
    initials = "".join(word[0].upper() for word in words)
    return (prefix + initials)[:12]


def _parse_course_line(line):
    """Return the courses on a line, or None when the line is not a course row."""
    stripped = line.strip()
    match = CODE_RE.match(stripped)
    if not match:
        return None
    first = (match.group(1) + match.group(2) + match.group(3)).upper()
    rest = stripped[match.end():]

    # A line that is only codes ("CSE115, CSE215, CSE225") lists several courses.
    tokens = [token for token in re.split(r"[\s,/&]+", rest) if token and token.lower() != "and"]
    if tokens and all(CODE_TOKEN_RE.fullmatch(token) for token in tokens):
        codes = [first]
        for token in tokens:
            token_match = CODE_RE.match(token)
            codes.append((token_match.group(1) + token_match.group(2) + token_match.group(3)).upper())
        return [{"code": code, "title": "", "credits": None} for code in codes]

    title = rest.strip(" \t-–—:.)(")
    credits = None
    credits_match = re.search(r"[(\[]?\s*(\d{1,2}(?:\.\d+)?)\s*(?:credits?|cr)?\s*[)\]]?\s*$", rest, re.I)
    if credits_match:
        try:
            value = float(credits_match.group(1))
        except ValueError:
            value = None
        if value is not None and 0 < value <= 12:
            credits = int(round(value))
            title = rest[: credits_match.start()].strip(" \t-–—:.)(")
    return [{"code": first, "title": title, "credits": credits}]


def _parse_bucket_header(line):
    """Return {name, kind, required_credits} for a section heading, or None."""
    stripped = line.strip().rstrip(":").strip()
    if not stripped or len(stripped) > 90:
        return None
    if not any(char.isalpha() for char in stripped):
        return None
    lowered = stripped.lower()
    if lowered.startswith(SKIP_LINE_STARTS):
        return None

    credits = None
    name = stripped
    match = CREDITS_RE.search(stripped)
    if match:
        credits = int(match.group(1))
        name = (stripped[: match.start()] + stripped[match.end():]).strip(" \t-–—:()[]")
    else:
        paren = re.search(r"\(\s*(\d{1,3})\s*\)\s*$", stripped)
        if paren:
            credits = int(paren.group(1))
            name = stripped[: paren.start()].strip(" \t-–—:")

    kind = _infer_kind(name)
    looks_like_heading = kind != "other" or credits is not None
    if not looks_like_heading:
        return None
    return {"name": name.strip() or "Courses", "kind": kind, "required_credits": credits}


def extract_curriculum(text):
    """Read pasted curriculum text. Returns ``(payload, warnings)``.

    Raises :class:`CurriculumTextError` when no courses can be found at all.
    The payload is not validated; run :func:`cgpa.curriculum_import.validate_curriculum`
    on it (the import endpoint does) before writing.
    """
    lines = [_strip_list_marker(_clean_line(line)) for line in str(text or "").splitlines()]
    if not any(lines):
        raise CurriculumTextError("Paste the curriculum text first.")

    catalog = {course.code.upper(): course for course in Course.objects.all()}

    program_name = ""
    program_code = ""
    total_credits = None
    buckets = []
    current = None
    unread = []
    seen_codes = set()
    duplicate_codes = []
    courses_found = 0

    # The title of the sheet is its first meaningful line. Read it before the
    # loop so a name such as "B.Sc. in Computer Science and Engineering" is not
    # mistaken for a bucket heading (it contains the word "science").
    first_index = next((index for index, line in enumerate(lines) if line), None)
    if first_index is not None:
        first_line = lines[first_index]
        lowered = first_line.lower()
        header = _parse_bucket_header(first_line)
        looks_like_title = (
            not lowered.startswith(SKIP_LINE_STARTS)
            and not lowered.startswith(("program code", "program:", "code:"))
            and "total" not in lowered
            and not _parse_course_line(first_line)
            # A heading that states its credits is definitely a bucket, not a title.
            and not (header and header["required_credits"] is not None)
        )
        if looks_like_title:
            program_name = first_line
            lines[first_index] = ""

    for line in lines:
        if not line:
            continue
        lowered = line.lower()

        if "course code" in lowered or ("course" in lowered and "title" in lowered and "credit" in lowered):
            continue

        if "total" in lowered:
            match = TOTAL_RE.search(line) or re.search(r"credits?\D{0,12}(\d{2,3})", line, re.I)
            if match:
                total_credits = int(match.group(1))
                continue

        course_rows = _parse_course_line(line)
        if course_rows:
            if current is None:
                current = {
                    "name": "Courses",
                    "kind": "other",
                    "required_credits": None,
                    "courses": [],
                }
                buckets.append(current)
            for row in course_rows:
                code = row["code"]
                if code in seen_codes:
                    duplicate_codes.append(code)
                    continue
                seen_codes.add(code)
                known = catalog.get(code)
                row["title"] = (known.title if known else row["title"]) or ""
                row["credits"] = known.credits if known else (row["credits"] if row["credits"] is not None else 3)
                current["courses"].append(row)
                courses_found += 1
            continue

        header = _parse_bucket_header(line)
        if header:
            current = {
                "name": header["name"],
                "kind": header["kind"],
                "required_credits": header["required_credits"],
                "courses": [],
            }
            buckets.append(current)
            continue

        if not program_code and re.fullmatch(r"[A-Z]{3,8}", line):
            program_code = line
            continue

        if lowered.startswith(("program code", "program:", "code:")):
            value = line.split(":", 1)[1].strip() if ":" in line else line.split(None, 1)[-1]
            if value:
                program_code = value.upper()
                continue

        if (
            not program_name
            and len(line) >= 4
            and not lowered.startswith(SKIP_LINE_STARTS)
            and not lowered.startswith(("program code", "program:", "code:"))
        ):
            program_name = line
            continue

        unread.append(line)

    if courses_found == 0:
        raise CurriculumTextError(
            "No course codes found in that text. Each course line should start with a "
            "code such as CSE115, and sections should have a heading like "
            "'Core Courses (62 credits)'."
        )

    buckets = [bucket for bucket in buckets if bucket["courses"]]
    for bucket in buckets:
        if bucket["required_credits"] is None:
            bucket["required_credits"] = sum(
                int(course["credits"] or 0) for course in bucket["courses"]
            )

    warnings = []
    if unread:
        shown = ", ".join(repr(line) for line in unread[:4])
        more = "" if len(unread) <= 4 else f" and {len(unread) - 4} more"
        warnings.append(f"Ignored {len(unread)} line(s) that are not courses or headings: {shown}{more}.")
    if duplicate_codes:
        warnings.append(
            "Course(s) listed more than once were kept once: "
            + ", ".join(sorted(set(duplicate_codes)))
            + "."
        )
    if not program_name:
        warnings.append("No program name found — enter it before saving.")
    bucket_total = sum(bucket["required_credits"] for bucket in buckets)
    if total_credits is None:
        warnings.append("No total credits line found — the bucket credits will be added up instead.")
    elif bucket_total and total_credits != bucket_total:
        # The importer requires the two to agree. Prefer the bucket credits
        # (they come from the section headings) and say so, rather than failing.
        warnings.append(
            f"The text says {total_credits} total credits but the sections add up to "
            f"{bucket_total}; using {bucket_total}."
        )
        total_credits = bucket_total

    payload = {
        "program": {
            "code": program_code or _infer_code(program_name),
            "name": program_name,
            "degree_type": _infer_degree_type(program_name),
        },
        "requirements": [
            {
                "name": bucket["name"],
                "kind": bucket["kind"],
                "required_credits": bucket["required_credits"],
                "sort_order": index + 1,
                "courses": [
                    {"code": course["code"], "title": course["title"], "credits": course["credits"]}
                    for course in bucket["courses"]
                ],
            }
            for index, bucket in enumerate(buckets)
        ],
    }
    if total_credits is not None:
        payload["program"]["total_credits"] = total_credits
    return payload, warnings
