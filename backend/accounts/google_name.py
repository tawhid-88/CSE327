import re

# The ID is the LAST word, only digits, 6 or more. The name must not be empty.
ID_AT_END = re.compile(r"^(?P<name>.*\S)\s+(?P<id>\d{6,})$")


def splitGoogleName(full_name):
    """'Rahiqul Islam Alif 2412236642' -> ('Rahiqul Islam Alif', '2412236642').
    No ID at the end -> (the name as it is, '')."""
    full_name = " ".join((full_name or "").split())
    match = ID_AT_END.match(full_name)
    if match is None:
        return full_name, ""
    return match.group("name"), match.group("id")
