from google.genai import types
from .models import MemorySetting, UserMemory

MEMORY_SYSTEM_NOTE = """
Memory tools:
- Call read_memory only when personal context would help your answer, or when the student asks you to recall something. Never call it if the student says not to use memory.
- Call save_memory when the student shares a lasting fact about themselves (program, interests, preferences, goals) or asks you to remember something. Save one short note per fact.
- Call delete_memory when the student asks you to forget something. Use read_memory first to find the note id.
- Never mention these tools or note ids to the student; just answer naturally."""


def memory_enabled(user):
    """The Settings > Memory switch. No row yet means memory is on."""
    setting = MemorySetting.objects.filter(user=user).first()
    return setting.enabled if setting else True


def read_memory(user):
    notes = UserMemory.objects.filter(user=user).order_by("created")
    return {"notes": [{"id": n.id, "note": n.note} for n in notes]}


def save_memory(user, note):
    note = (note or "").strip()
    if not note:
        return {"saved": False}
    UserMemory.objects.create(user=user, note=note[:500])
    return {"saved": True}


def delete_memory(user, note_id):
    deleted, _ = UserMemory.objects.filter(user=user, id=note_id).delete()
    return {"deleted": bool(deleted)}


# Tool descriptions that Gemini sees
TOOLS = [
    types.Tool(
        function_declarations=[
            types.FunctionDeclaration(
                name="read_memory",
                description="Read all saved notes about this student.",
                parameters=types.Schema(type="OBJECT", properties={}),
            ),
            types.FunctionDeclaration(
                name="save_memory",
                description="Save one short lasting fact about this student.",
                parameters=types.Schema(
                    type="OBJECT",
                    properties={"note": types.Schema(type="STRING")},
                    required=["note"],
                ),
            ),
            types.FunctionDeclaration(
                name="delete_memory",
                description="Delete one saved note by its id.",
                parameters=types.Schema(
                    type="OBJECT",
                    properties={"note_id": types.Schema(type="INTEGER")},
                    required=["note_id"],
                ),
            ),
        ]
    )
]


def run_tool(user, name, args):
    """Run the tool Gemini asked for, always for this user only."""
    args = args or {}
    if name == "read_memory":
        return read_memory(user)
    if name == "save_memory":
        return save_memory(user, args.get("note"))
    if name == "delete_memory":
        return delete_memory(user, args.get("note_id"))
    return {"error": "unknown tool"}