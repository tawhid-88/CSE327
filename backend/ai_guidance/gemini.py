import os
import time

from google import genai
from google.genai import types

from . import model_health
from . import progress
from .memory_tools import TOOLS, MEMORY_SYSTEM_NOTE, memory_enabled, run_tool
from .calendar_tools import CALENDAR_DECLARATIONS, CALENDAR_TOOL_NAMES, calendar_system_note, run_calendar_tool
from .pabx_tools import PABX_DECLARATIONS, PABX_SYSTEM_NOTE, PABX_TOOL_NAMES, run_pabx_tool
from .faculty_tools import FACULTY_DECLARATIONS, FACULTY_SYSTEM_NOTE, FACULTY_TOOL_NAMES, run_faculty_tool
from .lost_found_tools import LOST_FOUND_DECLARATIONS, LOST_FOUND_SYSTEM_NOTE, LOST_FOUND_TOOL_NAMES, run_lost_found_tool
from .community_tools import COMMUNITY_DECLARATIONS, COMMUNITY_SYSTEM_NOTE, COMMUNITY_TOOL_NAMES, run_community_tool
from .cgpa_tools import CGPA_DECLARATIONS, CGPA_SYSTEM_NOTE, CGPA_TOOL_NAMES, run_cgpa_tool

# Tried in this order. If one fails for any reason (quota, overloaded, error),
# the next one is used. Limits are per model, so each has its own allowance.
MODELS = [
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-3.8-flash",
]

SYSTEM_PROMPT = """You are AI Guidance, a friendly assistant inside the CampusConnect university portal.
You help students with campus life, courses, procedures and study questions.

Reply format:
- Start with one short intro sentence or paragraph.
- If the answer is a process or has several parts, give it as a numbered list.
  Write each item as: 1. **Short title** - one or two sentences of detail.
- Keep it clear and concise. Do not invent university policies; if you are not sure, say so.
- If the student attached a file, use it when answering."""

BUSY_MESSAGE = "AI Guidance is very busy right now. Please try again in a few minutes."

# Most tool calls Gemini may make for one reply (safety so it can never loop forever)
MAX_TOOL_ROUNDS = 4
MEMORY_OFF_NOTE = (
    "Memory is turned off. You cannot save or recall notes about the student. "
    "If they ask you to remember something, tell them memory is off "
    "and that they can turn it on in Settings > Memory to save notes."
)


def build_contents(chat):
    contents = []
    for msg in chat.messages.prefetch_related("attachments").order_by("created", "id"):
        parts = []
        for att in msg.attachments.all():
            parts.append(
                types.Part.from_bytes(data=bytes(att.file_data), mime_type=att.mime_type)
            )
        if msg.text:
            parts.append(types.Part.from_text(text=msg.text))
        if parts:
            if contents and contents[-1].role == msg.role:
                contents[-1].parts.extend(parts)
            else:
                contents.append(types.Content(role=msg.role, parts=parts))
    return contents


def build_config(chat):
    # The calendar tool is always on. The memory tools only when memory is on.
    memory_on = not getattr(chat, "memory_off", False) and memory_enabled(chat.user)
    notes = [SYSTEM_PROMPT, calendar_system_note(), PABX_SYSTEM_NOTE, FACULTY_SYSTEM_NOTE, LOST_FOUND_SYSTEM_NOTE, COMMUNITY_SYSTEM_NOTE, CGPA_SYSTEM_NOTE]
    declarations = list(CALENDAR_DECLARATIONS) + list(PABX_DECLARATIONS) + list(LOST_FOUND_DECLARATIONS) + list(COMMUNITY_DECLARATIONS) + list(FACULTY_DECLARATIONS) + list(CGPA_DECLARATIONS)
    if memory_on:
        notes.append(MEMORY_SYSTEM_NOTE)
        declarations += TOOLS[0].function_declarations
    else:
        notes.append(MEMORY_OFF_NOTE)
    return types.GenerateContentConfig(
        system_instruction="\n\n".join(notes),
        tools=[types.Tool(function_declarations=declarations)],
        # we run the tools ourselves, so the SDK must not do it automatically
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
    )


def run_one_call(chat, name, args):
    """Run one tool the model asked for and return its result."""
    if name in COMMUNITY_TOOL_NAMES:
        return run_community_tool(chat.user, name, args)
    if name in LOST_FOUND_TOOL_NAMES:
        return run_lost_found_tool(chat.user, name, args)
    if name in FACULTY_TOOL_NAMES:
        return run_faculty_tool(chat.user, name, args)
    if name in PABX_TOOL_NAMES:
        return run_pabx_tool(chat.user, name, args)
    if name in CALENDAR_TOOL_NAMES:
        return run_calendar_tool(chat.user, name, args, chat)
    if name in CGPA_TOOL_NAMES:
        return run_cgpa_tool(chat.user, name, args)
    return run_tool(chat.user, name, args)


def reply_with_model(client, model, chat, config):
    """Ask one model for a reply. If Gemini asks for a memory tool, run it and ask again."""
    contents = build_contents(chat)
    chat.pending_action = None  # set by a tool when the screen should open something

    for _ in range(MAX_TOOL_ROUNDS + 1):
        response = client.models.generate_content(
            model=model, contents=contents, config=config
        )

        candidates = response.candidates or []
        if not candidates or not candidates[0].content or not candidates[0].content.parts:
            return ""

        model_content = candidates[0].content
        calls = [p.function_call for p in model_content.parts if p.function_call]

        if not calls:
            # a normal text answer, we are done
            return "".join(p.text for p in model_content.parts if p.text).strip()

        # Gemini wants tools: keep its request, run each tool, send the results back
        contents.append(model_content)
        result_parts = []
        for call in calls:
            progress.tool_started(chat, call.name)
            result = run_one_call(chat, call.name, dict(call.args or {}))
            result_parts.append(
                types.Part.from_function_response(name=call.name, response={"result": result})
            )
        contents.append(types.Content(role="user", parts=result_parts))
        progress.writing(chat)

    return ""  # too many tool rounds counts as a failure, so the next model is tried


def stream_reply_with_model(client, model, chat, config):
    """Yield the answer piece by piece as the model writes it.

    Tool calls are handled exactly like the normal path: the tool runs, then the
    model is asked again and its next answer is streamed.
    """
    contents = build_contents(chat)
    chat.pending_action = None

    for _ in range(MAX_TOOL_ROUNDS + 1):
        calls = []
        model_parts = []
        for chunk in client.models.generate_content_stream(
            model=model, contents=contents, config=config
        ):
            candidates = chunk.candidates or []
            if not candidates or not candidates[0].content:
                continue
            for part in candidates[0].content.parts or []:
                model_parts.append(part)
                if part.function_call:
                    calls.append(part.function_call)
                elif part.text:
                    yield part.text

        if not calls:
            return  # the answer is finished

        # Gemini wants tools: keep its request, run each tool, send the results back
        contents.append(types.Content(role="model", parts=model_parts))
        result_parts = []
        for call in calls:
            progress.tool_started(chat, call.name)
            result = run_one_call(chat, call.name, dict(call.args or {}))
            result_parts.append(
                types.Part.from_function_response(name=call.name, response={"result": result})
            )
        contents.append(types.Content(role="user", parts=result_parts))
        progress.writing(chat)


# How long one Gemini call may take before we give up and try the next model.
# A flash model that has not answered in 10 s is almost never going to give a
# useful answer, and waiting longer only delays the next model or the backup.
REQUEST_TIMEOUT_SECONDS = 10
# A model that just failed is skipped for a while, so new questions do not wait for it again
COOLDOWN_QUOTA_SECONDS = model_health.COOLDOWN_QUOTA_SECONDS  # limit reached (429)
COOLDOWN_OTHER_SECONDS = model_health.COOLDOWN_OTHER_SECONDS  # timeout, overloaded, other errors
model_cooldown_until = model_health.cooldown_until  # the same list the calendar import and picture reading use
cooldown_for = model_health.cooldown_for


def models_to_try():
    return model_health.order(MODELS)


def _client():
    return genai.Client(
        api_key=os.environ["GEMINI_API_KEY"],
        http_options=types.HttpOptions(timeout=REQUEST_TIMEOUT_SECONDS * 1000),
    )


def _remember_timing(model, started):
    model_health.record(model, time.monotonic() - started)


def generate_reply(chat):
    # Send this chat's history (text + files) to Gemini, falling back across models.
    client = _client()
    config = build_config(chat)

    for model in models_to_try():
        started = time.monotonic()
        try:
            text = reply_with_model(client, model, chat, config)
            if text:
                _remember_timing(model, started)
                return text
            print(f"[gemini] {model} returned an empty reply, trying next model")
        except Exception as e:
            seconds = cooldown_for(e)
            model_cooldown_until[model] = time.monotonic() + seconds
            print(f"[gemini] {model} failed, skipped for {seconds} s: {e}")

    # every Gemini model failed: try the backup assistant (Groq) before giving up
    from .groq_fallback import groq_reply

    reply = groq_reply(chat)
    if reply:
        return reply
    return BUSY_MESSAGE


def generate_reply_stream(chat):
    """Yield the answer in pieces, so the page can show text while it is written.

    If a model fails before it says anything, the next model is tried, exactly
    like generate_reply. A model that fails after it has started answering ends
    the stream (the text the student already has stays on screen).
    """
    client = _client()
    config = build_config(chat)

    for model in models_to_try():
        started = time.monotonic()
        wrote = False
        try:
            for piece in stream_reply_with_model(client, model, chat, config):
                wrote = True
                yield piece
            if wrote:
                _remember_timing(model, started)
                return
            print(f"[gemini] {model} returned an empty reply, trying next model")
        except Exception as e:
            seconds = cooldown_for(e)
            model_cooldown_until[model] = time.monotonic() + seconds
            print(f"[gemini] {model} failed, skipped for {seconds} s: {e}")
            if wrote:
                return  # some text is already on the student's screen

    from .groq_fallback import groq_reply

    progress.set_step(chat, progress.SWITCH_LABEL)
    reply = groq_reply(chat)
    if reply:
        yield reply
        return
    yield BUSY_MESSAGE