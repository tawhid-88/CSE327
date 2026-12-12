import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../calendarApi");
import * as api from "../calendarApi";
import CalendarPage from "../CalendarPage";

beforeEach(() => {
  vi.resetAllMocks();
  api.listEvents.mockResolvedValue({ results: [], count: 0 });
  api.listSyncedEvents.mockResolvedValue({ results: [], count: 0 });
  api.getSyncStatus.mockResolvedValue({ extraction_backend: "gemini", demo_mode: false });
  api.getSampleEmails.mockResolvedValue([]);
});

async function importText(result) {
  api.importAnnouncement.mockResolvedValue(result);
  api.previewAnnouncement.mockResolvedValue({
    already_imported: false,
    no_event_reason: "",
    events: [{
      title: "Report deadline", category: "deadline", start_date: "2026-12-20", start_time: "17:00",
      end_date: "2026-12-20", end_time: null, all_day: false, needs_review: false, review_reasons: [],
    }],
  });
  render(<CalendarPage />);
  await userEvent.click(await screen.findByRole("button", { name: "Import announcement" }));
  await userEvent.type(await screen.findByLabelText(/Announcement text/), "Some text");
  await userEvent.click(screen.getByRole("button", { name: "Extract & Review" }));
  await userEvent.click(await screen.findByRole("button", { name: "Confirm / Add to Calendar" }));
  await userEvent.click(await screen.findByRole("button", { name: "Done" }));
}

describe("import banner wording", () => {
  it("says no events were found when nothing was imported", async () => {
    await importText({
      status: "no_events", imported: 0, skipped_duplicates: 0, needs_review: 0,
      duplicate_announcement: false, no_event_reason: "No event found.",
    });
    expect(await screen.findByText("No events were found in that announcement.")).toBeInTheDocument();
    expect(screen.queryByText(/Imported 0 event/)).not.toBeInTheDocument();
  });

  it("keeps the normal wording when events were imported", async () => {
    await importText({
      status: "imported", imported: 1, skipped_duplicates: 0, needs_review: 0,
      duplicate_announcement: false, no_event_reason: "",
    });
    expect(await screen.findByText("Imported 1 event(s).")).toBeInTheDocument();
  });
});
