import { render, screen, waitFor } from "@testing-library/react";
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
  id: 1, title: "Robotics Club Showcase", description: "", category: "club_event",
  category_label: "Club event", start_date: monthDay(14), start_time: "15:00", end_date: monthDay(14), end_time: "17:00",
  all_day: false, location: "", status: "confirmed", needs_review: false, review_reasons: [],
  visibility: "private", synced_from_email: false, can_edit: true, is_owner: true, source: null,
  ...over,
});

async function openEvent(event) {
  api.listEvents.mockResolvedValue({ results: [event], count: 1 });
  render(<CalendarPage />);
  await userEvent.click(await screen.findByRole("button", { name: /Robotics Club Showcase, Club event/ }));
}

beforeEach(() => {
  vi.resetAllMocks();
  api.listSyncedEvents.mockResolvedValue({ results: [], count: 0 });
  api.getSyncStatus.mockResolvedValue({ extraction_backend: "demo-fixtures", demo_mode: false });
  api.getSampleEmails.mockResolvedValue([]);
});

describe("delete event", () => {
  it("asks first, then deletes and reloads the calendar", async () => {
    api.deleteEvent.mockResolvedValue(null);
    await openEvent(makeEvent());
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(api.deleteEvent).not.toHaveBeenCalled();
    expect(screen.getByText("Delete this event?")).toBeInTheDocument();
    const callsBefore = api.listEvents.mock.calls.length;
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(api.deleteEvent).toHaveBeenCalledWith(1));
    expect(await screen.findByText("Event deleted.")).toBeInTheDocument();
    await waitFor(() => expect(api.listEvents.mock.calls.length).toBeGreaterThan(callsBefore));
    expect(screen.queryByRole("button", { name: "Yes, delete" })).not.toBeInTheDocument();
  });

  it("Keep it cancels and deletes nothing", async () => {
    await openEvent(makeEvent());
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Keep it" }));
    expect(api.deleteEvent).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("shows the server message when delete is refused", async () => {
    api.deleteEvent.mockRejectedValue(new ApiError(403, "You cannot delete this event."));
    await openEvent(makeEvent());
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByText("You cannot delete this event.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete" })).toBeInTheDocument();
  });

  it("hides Delete when the user cannot edit the event", async () => {
    await openEvent(makeEvent({ can_edit: false, visibility: "university", is_owner: false }));
    expect(screen.queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });
});
