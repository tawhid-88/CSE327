import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../calendarApi");
import * as api from "../calendarApi";
import CalendarPage from "../CalendarPage";
import { ApiError } from "../../../shared/apiClient";
import { todayInCalendarZone, startOfMonth } from "../dateUtils";

const today = todayInCalendarZone();
const monthDay = (n) => `${startOfMonth(today).slice(0, 8)}${String(n).padStart(2, "0")}`;

const makeEvent = (over = {}) => ({
  id: 1, title: "Robotics Club Showcase", description: "Annual showcase.", category: "club_event",
  category_label: "Club event", start_date: monthDay(14), start_time: "15:00", end_date: monthDay(14), end_time: "17:00",
  all_day: false, location: "Main Auditorium", status: "confirmed", needs_review: false, review_reasons: [],
  visibility: "private", synced_from_email: true, can_edit: true, is_owner: true,
  source: {
    id: 9, subject: "Robotics Club Showcase", sender_name: "Robotics Club", sender_email: "robotics@campusconnect.example",
    received_at: "2026-10-13T04:00:00Z", original_link: "", source_type_label: "Demo sample", is_demo: true,
  },
  ...over,
});

const respond = (events) => ({ results: events, count: events.length });

beforeEach(() => {
  vi.resetAllMocks();
  api.listEvents.mockResolvedValue(respond([]));
  api.listSyncedEvents.mockResolvedValue({ results: [], count: 0 });
  api.createEvent.mockResolvedValue(makeEvent({
    title: "Quiz", category: "exam", start_date: monthDay(24), start_time: null,
    end_date: monthDay(24), end_time: null, all_day: true,
  }));
  api.getSyncStatus.mockResolvedValue({ extraction_backend: "demo-fixtures", demo_mode: true });
  api.getSampleEmails.mockResolvedValue([]);
});

describe("calendar page states", () => {
  it("shows a loading state, then events from the API in the right cell, coloured by category", async () => {
    let resolve;
    api.listEvents.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<CalendarPage />);
    expect(screen.getByText("Loading events…")).toBeInTheDocument();

    resolve(respond([makeEvent({ id: 1 }), makeEvent({ id: 2, title: "Midterm", category: "exam", all_day: true, start_time: null, end_time: null })]));
    const chip = await screen.findByRole("button", { name: /Robotics Club Showcase, Club event/ });
    expect(chip.closest("[data-date]")).toHaveAttribute("data-date", monthDay(14));
    expect(chip.style.getPropertyValue("--cat-bg")).toBe("#d1e9ff");
    expect(screen.getByRole("button", { name: /Midterm, Exam/ }).style.getPropertyValue("--cat-bg")).toBe("#fee4e2");
    expect(screen.queryByText("Loading events…")).not.toBeInTheDocument();
  });

  it("shows an empty state when there are no events", async () => {
    render(<CalendarPage />);
    expect(await screen.findByText(/No events in/)).toBeInTheDocument();
    expect(screen.getByText(/Nothing synced yet/)).toBeInTheDocument();
  });

  it("shows a recoverable error and retries", async () => {
    api.listEvents.mockRejectedValueOnce(new ApiError(0, "Cannot reach the server. Check your connection and try again."));
    render(<CalendarPage />);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/Couldn’t load events\. Cannot reach the server/);

    api.listEvents.mockResolvedValue(respond([makeEvent()]));
    await userEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Robotics Club Showcase/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("navigation and filtering stay in sync with the API range", () => {
  it("opens event creation from a date cell and saves the event", async () => {
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("gridcell", { name: `${monthDay(24)}. Add event` }));

    const dialog = await screen.findByRole("dialog", { name: "Add event" });
    expect(within(dialog).getByLabelText("Date")).toHaveValue(monthDay(24));
    await userEvent.type(within(dialog).getByLabelText("Title"), "Quiz");
    await userEvent.selectOptions(within(dialog).getByLabelText("Category"), "exam");
    await userEvent.click(within(dialog).getByRole("button", { name: "Add event" }));

    await waitFor(() => expect(api.createEvent).toHaveBeenCalledWith(expect.objectContaining({
      title: "Quiz",
      category: "exam",
      start_date: monthDay(24),
      start_time: null,
      end_date: null,
      end_time: null,
    })));
    expect(await screen.findByText("Event added to your calendar.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.listEvents.mock.calls.length).toBeGreaterThan(1);
  });

  it("month → week → next → today requests the matching date ranges", async () => {
    render(<CalendarPage />);
    await waitFor(() => expect(api.listEvents).toHaveBeenCalledTimes(1));
    const first = api.listEvents.mock.calls[0][0];
    expect(first.start).toBe(startOfMonth(today));
    expect(first.category).toBe("");

    await userEvent.click(screen.getByRole("button", { name: "Week" }));
    await waitFor(() => {
      const last = api.listEvents.mock.calls.at(-1)[0];
      expect(last.start <= today && today <= last.end).toBe(true);
      expect(new Date(`${last.end}T00:00:00Z`) - new Date(`${last.start}T00:00:00Z`)).toBe(6 * 86400000);
    });
    const weekCall = api.listEvents.mock.calls.at(-1)[0];

    await userEvent.click(screen.getByRole("button", { name: "Next week" }));
    await waitFor(() => expect(api.listEvents.mock.calls.at(-1)[0].start > weekCall.start).toBe(true));

    await userEvent.click(screen.getByRole("button", { name: "Today" }));
    await waitFor(() => expect(api.listEvents.mock.calls.at(-1)[0].start).toBe(weekCall.start));
  });

  it("the category filter is sent to the server and can be cleared", async () => {
    render(<CalendarPage />);
    await waitFor(() => expect(api.listEvents).toHaveBeenCalled());
    await userEvent.click(screen.getByRole("button", { name: "Exam" }));
    await waitFor(() => expect(api.listEvents.mock.calls.at(-1)[0].category).toBe("exam"));
    expect(await screen.findByText(/No exam events in/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show all" }));
    await waitFor(() => expect(api.listEvents.mock.calls.at(-1)[0].category).toBe(""));
  });
});

describe("event details and source", () => {
  it("opens details with the 'Synced from email' indicator and the source subject/sender/received date", async () => {
    api.listEvents.mockResolvedValue(respond([makeEvent()]));
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Robotics Club Showcase, Club event/ }));
    const panel = screen.getByRole("region", { name: "Event details" });
    expect(within(panel).getByText("Imported from announcement")).toBeInTheDocument();
    expect(within(panel).getByText("Demo sample", { selector: ".badge" })).toBeInTheDocument();
    expect(within(panel).getByText(/3:00 PM – 5:00 PM/)).toBeInTheDocument();
    expect(within(panel).getByText("Main Auditorium")).toBeInTheDocument();
    expect(within(panel).getByText(/Robotics Club <robotics@campusconnect.example>/)).toBeInTheDocument();
    expect(within(panel).getByText(/13 Oct 2026/)).toBeInTheDocument();         // received 04:00Z = 10:00 Dhaka, same day
    expect(within(panel).queryByText(/Open original message/)).not.toBeInTheDocument();
  });

  it("only renders https original-message links", async () => {
    api.listEvents.mockResolvedValue(respond([makeEvent({ source: { ...makeEvent().source, original_link: "https://mail.example/m/1" } })]));
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Robotics Club Showcase/ }));
    const link = screen.getByRole("link", { name: /Open original message/ });
    expect(link).toHaveAttribute("href", "https://mail.example/m/1");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("javascript: links from the server are never rendered", async () => {
    api.listEvents.mockResolvedValue(respond([makeEvent({ source: { ...makeEvent().source, original_link: "javascript:alert(1)" } })]));
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Robotics Club Showcase/ }));
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("review workflow: undated event can't be confirmed until it has a date", async () => {
    const undated = makeEvent({ id: 5, title: "Resume workshop", start_date: null, end_date: null, start_time: null, end_time: null,
      all_day: true, status: "pending_review", needs_review: true, review_reasons: ["ambiguous_date"], location: "" });
    api.listSyncedEvents.mockResolvedValue({ results: [undated], count: 1 });
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Resume workshop/ }));
    expect(screen.getByText(/The announcement's date was unclear\./)).toBeInTheDocument();
    expect(screen.getByText("Date not set yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
  });

  it("editing saves through the API and refreshes the calendar", async () => {
    api.listEvents.mockResolvedValue(respond([makeEvent()]));
    api.updateEvent.mockResolvedValue(makeEvent({ title: "Showcase 2.0" }));
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Robotics Club Showcase, Club event/ }));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Showcase 2.0");
    const callsBefore = api.listEvents.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateEvent).toHaveBeenCalledWith(1, expect.objectContaining({ title: "Showcase 2.0", start_date: monthDay(14), start_time: "15:00" })));
    expect(await screen.findByText("Event updated.")).toBeInTheDocument();
    await waitFor(() => expect(api.listEvents.mock.calls.length).toBeGreaterThan(callsBefore));
  });

  it("shows server validation errors when saving fails", async () => {
    api.listEvents.mockResolvedValue(respond([makeEvent()]));
    api.updateEvent.mockRejectedValue(new ApiError(400, "end time: The event cannot end before it starts."));
    render(<CalendarPage />);
    await userEvent.click(await screen.findByRole("button", { name: /Robotics Club Showcase, Club event/ }));
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("cannot end before it starts");
  });
});

describe("import dialog", () => {
  it("previews without saving, then imports and refreshes", async () => {
    api.previewAnnouncement.mockResolvedValue({
      already_imported: false, no_event_reason: "",
      events: [{ title: "Report deadline", category: "deadline", start_date: monthDay(20), start_time: "17:00", end_date: monthDay(20), end_time: null, all_day: false, needs_review: false }],
    });
    api.importAnnouncement.mockResolvedValue({ imported: 1, skipped_duplicates: 0, needs_review: 0, duplicate_announcement: false });
    render(<CalendarPage />);
    await userEvent.click(screen.getByRole("button", { name: "Import announcement" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Announcement text"), "Submit by the 20th, 5pm");
    await userEvent.click(within(dialog).getByRole("button", { name: "Extract & Review" }));
    expect(await within(dialog).findByText(/not saved yet/)).toBeInTheDocument();
    expect(within(dialog).getByText("Report deadline")).toBeInTheDocument();
    expect(api.importAnnouncement).not.toHaveBeenCalled();

    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm / Add to Calendar" }));
    await userEvent.click(await within(dialog).findByRole("button", { name: "Done" }));
    expect(api.previewAnnouncement).toHaveBeenCalledTimes(1);
    const sent = api.importAnnouncement.mock.calls[0][0];
    expect(sent.confirmed).toBe("true");
    expect(JSON.parse(sent.extracted_events).map((event) => event.title)).toEqual(["Report deadline"]);
    expect(await screen.findByText("Imported 1 event(s).")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(api.listSyncedEvents.mock.calls.length).toBeGreaterThan(1);
  });

  it("reviews and confirms every event extracted from an exam timetable", async () => {
    api.previewAnnouncement.mockResolvedValue({
      already_imported: false,
      no_event_reason: "",
      events: [
        {
          title: "CSE327 Software Engineering",
          category: "exam",
          start_date: "2027-12-10",
          start_time: "09:00",
          end_date: "2027-12-10",
          end_time: "12:00",
          location: "Room 501",
          description: "",
          confidence: 0.95,
          needs_review: false,
          review_reasons: [],
        },
        {
          title: "CSE332 Computer Networks",
          category: "exam",
          start_date: "2027-12-12",
          start_time: null,
          end_date: "2027-12-12",
          end_time: null,
          location: "Room 502",
          description: "Possible slots: 14:00-17:00 or 18:00-21:00",
          confidence: 0.9,
          needs_review: true,
          review_reasons: ["ambiguous_time", "low_confidence"],
        },
      ],
    });
    api.importAnnouncement.mockResolvedValue({
      imported: 2, skipped_duplicates: 0, needs_review: 0, duplicate_announcement: false,
    });
    render(<CalendarPage />);
    await userEvent.click(screen.getByRole("button", { name: "Import announcement" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("tab", { name: "Upload PDF/image" }));
    const routine = new File(["image"], "routine.png", { type: "image/png" });
    await userEvent.upload(within(dialog).getByLabelText(/Event poster or exam timetable/), routine);
    await userEvent.click(within(dialog).getByRole("button", { name: "Extract & Review" }));

    expect(await within(dialog).findByText("CSE327 Software Engineering")).toBeInTheDocument();
    expect(await within(dialog).findByText("CSE332 Computer Networks")).toBeInTheDocument();
    expect(within(dialog).getByText(/time is uncertain; verify the correct slot/)).toBeInTheDocument();
    expect(within(dialog).getByText(/low extraction confidence/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm / Add events to Calendar" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/several possible time slots/);
    expect(api.importAnnouncement).not.toHaveBeenCalled();

    const startTimes = within(dialog).getAllByLabelText("Start time");
    const endTimes = within(dialog).getAllByLabelText("End time");
    fireEvent.change(startTimes[1], { target: { value: "14:00" } });
    fireEvent.change(endTimes[1], { target: { value: "17:00" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm / Add events to Calendar" }));

    await waitFor(() => expect(api.importAnnouncement).toHaveBeenCalledTimes(1));
    const submitted = api.importAnnouncement.mock.calls[0][0];
    const submittedEvents = JSON.parse(submitted.get("extracted_events"));
    expect(submitted.get("confirmed")).toBe("true");
    expect(submittedEvents).toHaveLength(2);
    expect(submittedEvents.map((event) => event.title)).toEqual([
      "CSE327 Software Engineering",
      "CSE332 Computer Networks",
    ]);
    expect(submittedEvents[1].category).toBe("exam");
    expect(submittedEvents[1].start_time).toBe("14:00");
    expect(submittedEvents[1].end_time).toBe("17:00");
    expect(submittedEvents[1].time_ambiguous).toBe(false);
  });

  it("uploads a PDF through the extraction and review path", async () => {
    api.previewAnnouncement.mockResolvedValue({
      already_imported: false,
      no_event_reason: "No events found.",
      events: [],
    });
    render(<CalendarPage />);
    await userEvent.click(screen.getByRole("button", { name: "Import announcement" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("tab", { name: "Upload PDF/image" }));
    const pdf = new File(["%PDF-1.7"], "schedule.pdf", { type: "application/pdf" });
    await userEvent.upload(within(dialog).getByLabelText(/Event poster or exam timetable/), pdf);
    await userEvent.click(within(dialog).getByRole("button", { name: "Extract & Review" }));

    await waitFor(() => expect(api.previewAnnouncement).toHaveBeenCalledTimes(1));
    const submitted = api.previewAnnouncement.mock.calls[0][0];
    expect(submitted.get("image_file")).toBe(pdf);
  });

  it("explains honestly that sync is manual/demo and shows AI errors", async () => {
    api.previewAnnouncement.mockRejectedValue(new ApiError(503, "Demo mode only understands the built-in sample emails."));
    render(<CalendarPage />);
    await userEvent.click(screen.getByRole("button", { name: "Import announcement" }));
    const dialog = await screen.findByRole("dialog");
    await waitFor(() => expect(api.getSyncStatus).toHaveBeenCalled());
    expect(within(dialog).queryByText(/Gemini|Ollama|Live mailbox/)).not.toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Announcement text"), "anything");
    await userEvent.click(within(dialog).getByRole("button", { name: "Extract & Review" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("built-in sample emails");
  });
});
