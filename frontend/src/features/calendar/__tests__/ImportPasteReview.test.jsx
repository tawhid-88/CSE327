// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

vi.mock("../calendarApi");
import * as api from "../calendarApi";
import CalendarPage from "../CalendarPage";

const TWO = {
  already_imported: false,
  no_event_reason: "",
  events: [
    {
      title: "Report deadline", category: "deadline", start_date: "2026-12-20", start_time: "17:00",
      end_date: "2026-12-20", end_time: null, all_day: false, needs_review: false, review_reasons: [],
    },
    {
      title: "Quiz two", category: "exam", start_date: "2026-12-22", start_time: null,
      end_date: "2026-12-22", end_time: null, all_day: true, needs_review: false, review_reasons: [],
    },
  ],
};

beforeEach(() => {
  vi.resetAllMocks();
  api.listEvents.mockResolvedValue({ results: [], count: 0 });
  api.listSyncedEvents.mockResolvedValue({ results: [], count: 0 });
  api.getSyncStatus.mockResolvedValue({ extraction_backend: "gemini", demo_mode: false });
  api.getSampleEmails.mockResolvedValue([]);
  api.importAnnouncement.mockResolvedValue({
    status: "imported", imported: 2, skipped_duplicates: 0, needs_review: 0, duplicate_announcement: false,
  });
});

afterEach(cleanup);

async function openAndExtract(preview, text = "Submit by 20 Dec, 5pm") {
  api.previewAnnouncement.mockResolvedValue(preview);
  render(<CalendarPage />);
  await userEvent.click(await screen.findByRole("button", { name: "Import announcement" }));
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText(/Announcement text/), text);
  await userEvent.click(within(dialog).getByRole("button", { name: "Extract & Review" }));
  return dialog;
}

describe("pasted text: one extraction, then a reviewed save", () => {
  it("reads the text once, lets the student edit, then sends the reviewed list", async () => {
    const dialog = await openAndExtract(TWO);
    const titles = await within(dialog).findAllByLabelText("Title");
    expect(titles).toHaveLength(2);
    fireEvent.change(titles[0], { target: { value: "Edited deadline" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm / Add events to Calendar" }));
    await waitFor(() => expect(api.importAnnouncement).toHaveBeenCalledTimes(1));
    expect(api.previewAnnouncement).toHaveBeenCalledTimes(1);
    const sent = api.importAnnouncement.mock.calls[0][0];
    expect(sent.confirmed).toBe("true");
    expect(sent.body).toBe("Submit by 20 Dec, 5pm");
    expect(sent.visibility).toBe("private");
    expect(JSON.parse(sent.extracted_events).map((event) => event.title)).toEqual(["Edited deadline", "Quiz two"]);
  });

  it("a removed event is not sent", async () => {
    const dialog = await openAndExtract(TWO);
    await within(dialog).findAllByLabelText("Title");
    await userEvent.click(within(dialog).getAllByRole("button", { name: "Remove this event" })[0]);
    await userEvent.click(within(dialog).getByRole("button", { name: "Confirm / Add to Calendar" }));
    await waitFor(() => expect(api.importAnnouncement).toHaveBeenCalledTimes(1));
    const sent = api.importAnnouncement.mock.calls[0][0];
    expect(JSON.parse(sent.extracted_events).map((event) => event.title)).toEqual(["Quiz two"]);
  });

  it("changing the text clears the review, so old events cannot be saved under new text", async () => {
    const dialog = await openAndExtract(TWO);
    await within(dialog).findAllByLabelText("Title");
    await userEvent.type(within(dialog).getByLabelText(/Announcement text/), " more");
    expect(within(dialog).queryAllByLabelText("Title")).toHaveLength(0);
    expect(within(dialog).queryByRole("button", { name: /Confirm/ })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Extract & Review" })).toBeTruthy();
    expect(api.importAnnouncement).not.toHaveBeenCalled();
  });

  it("offers nothing to confirm when no event was found", async () => {
    const dialog = await openAndExtract({ already_imported: false, no_event_reason: "Nothing here.", events: [] });
    expect(await within(dialog).findByText(/No event found/)).toBeTruthy();
    expect(within(dialog).queryByRole("button", { name: /Confirm/ })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "Retry extraction" }).disabled).toBe(false);
  });

  it("an already imported text cannot be extracted again", async () => {
    const dialog = await openAndExtract({ already_imported: true, no_event_reason: "", events: [] });
    expect(await within(dialog).findByText(/already imported/)).toBeTruthy();
    expect(within(dialog).getByRole("button", { name: "Retry extraction" }).disabled).toBe(true);
  });
});
