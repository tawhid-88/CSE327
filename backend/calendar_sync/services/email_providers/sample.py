"""
DEMO provider: built-in sample announcements. Nothing here reads a real mailbox.

Dates are generated relative to today (in the calendar time zone) so the demo always
looks current. Each sample also carries the "answer" a perfect AI would give, which the
demo extractor (FixtureExtractor) uses for built-in sample announcements.
"""
from dataclasses import dataclass
from datetime import timedelta

from django.utils import timezone

from ..dates import to_local
from ..importer import compute_fingerprint
from ..schemas import RawEvent, RawExtraction
from ..types import AnnouncementInput
from .base import EmailProvider

DOMAIN = "campusconnect.example"


@dataclass
class _Sample:
    audience: str  # "student" (private) or "university" (published by staff)
    message: AnnouncementInput
    answer: RawExtraction


def _ev(**kw) -> RawEvent:
    base = dict(
        description=None, start_time=None, end_date=None, end_time=None, all_day=True, location=None,
        date_ambiguous=False, ambiguity_note=None, confidence=0.95,
    )
    base.update(kw)
    return RawEvent(**base)


def _fmt(day) -> str:
    return f"{day:%A, %d %B %Y}"


class SampleProvider(EmailProvider):
    name = "sample"
    is_live = False

    def is_available(self) -> bool:
        return True

    def _samples(self) -> list[_Sample]:
        today = to_local(timezone.now()).date()
        received = timezone.now()

        def mk(audience, key, sender_name, local_part, subject, body, answer):
            msg = AnnouncementInput(
                body=body, subject=subject, sender_name=sender_name, sender_email=f"{local_part}@{DOMAIN}",
                received_at=received, source_type="sample", external_message_id=f"sample-{key}",
            )
            return _Sample(audience, msg, answer)

        d = lambda n: today + timedelta(days=n)  # noqa: E731
        iso = lambda n: d(n).isoformat()  # noqa: E731
        no_reason = None

        return [
            mk("student", "robotics", "Robotics Club", "robotics", "Robotics Club Showcase",
               f"Dear members,\nThe annual Robotics Club Showcase will be held on {_fmt(d(1))} from 3:00 PM to 5:00 PM "
               f"in the Main Auditorium. Come and see this year's projects!\nRobotics Club",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Robotics Club Showcase", category="club_event", start_date=iso(1), start_time="15:00",
                   end_date=iso(1), end_time="17:00", all_day=False, location="Main Auditorium",
                   description="Annual showcase of Robotics Club projects.")])),
            mk("student", "career-fair", "Career Services", "careers", "Career Fair sign-ups closing",
               f"Sign-ups for the Career Fair close on {_fmt(d(2))}. Register through the Career Services desk before then.",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Career Fair sign-ups end", category="deadline", start_date=iso(2),
                   description="Last day to register for the Career Fair.")])),
            mk("student", "advising", "CSE Advising Office", "advising", "Pre-registration advising",
               f"Pre-registration advising for CSE students takes place on {_fmt(d(8))} in room 512, 10:00 AM to 1:00 PM. "
               "Bring your tentative course list.",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Pre-registration advising", category="advising", start_date=iso(8), start_time="10:00",
                   end_date=iso(8), end_time="13:00", all_day=False, location="Room 512")])),
            mk("student", "workshop-tbd", "Career Services", "careers", "Resume workshop (date to be announced)",
               "We will run a resume workshop sometime next month. The exact date and room will be announced soon.",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Resume workshop", category="other", start_date=None, date_ambiguous=True,
                   ambiguity_note="Only 'sometime next month' is stated.", confidence=0.4)])),
            mk("student", "newsletter", "Library", "library", "Library newsletter",
               "This month at the library: new books arrived, extended study corners, and a reminder to return "
               "borrowed items politely. Thank you for reading!",
               RawExtraction(events=[], no_event_reason="The newsletter has news but announces no dated event.")),
            mk("university", "add-drop", "Registrar Office", "registrar", "Add/drop closes soon",
               f"The Registrar Office reminds students that add/drop closes on {_fmt(d(3))} at 5:00 PM.",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Add/drop closes", category="deadline", start_date=iso(3), start_time="17:00",
                   all_day=False)])),
            mk("university", "programming-contest", "CSE Department", "cse", "Intra-University Programming Contest",
               f"The CSE Department invites you to the Programming Contest on {_fmt(d(4))} at 10:00 AM in Lab 3.",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Programming Contest", category="club_event", start_date=iso(4), start_time="10:00",
                   all_day=False, location="Lab 3")])),
            mk("university", "midterm", "Exam Office", "exams", "Midterm examination schedule",
               f"Midterm examinations begin on {_fmt(d(13))} and end on {_fmt(d(17))}. Detailed room plans follow.",
               RawExtraction(no_event_reason=no_reason, events=[_ev(
                   title="Midterm exams", category="exam", start_date=iso(13), end_date=iso(17))])),
        ]

    def fetch_messages(self, user) -> list[AnnouncementInput]:
        audience = "university" if getattr(user, "is_staff", False) else "student"
        return [s.message for s in self._samples() if s.audience == audience]

    def fixtures(self) -> dict:
        return {compute_fingerprint(s.message): s.answer for s in self._samples()}
