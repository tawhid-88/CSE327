import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../calendarApi");
vi.mock("../useIsAdmin");
import * as api from "../calendarApi";
import { useIsAdmin } from "../useIsAdmin";
import CalendarPage from "../CalendarPage";

beforeEach(() => {
  vi.resetAllMocks();
  api.listEvents.mockResolvedValue({ results: [], count: 0 });
  api.listSyncedEvents.mockResolvedValue({ results: [], count: 0 });
  api.getSyncStatus.mockResolvedValue({ extraction_backend: "gemini", demo_mode: false });
  api.getSampleEmails.mockResolvedValue([]);
  api.createEvent.mockResolvedValue({});
});

async function openImport() {
  render(<CalendarPage />);
  await userEvent.click(await screen.findByRole("button", { name: "Import announcement" }));
  return await screen.findByRole("dialog");
}

async function openAddEvent() {
  render(<CalendarPage />);
  const cells = await screen.findAllByRole("gridcell");
  await userEvent.click(cells[0]);
  const dialog = await screen.findByRole("dialog");
  await userEvent.type(within(dialog).getByLabelText("Title"), "Open day");
  return dialog;
}

describe("admin-only options and simpler import dialog", () => {
  it("students see no university checkbox, no .eml tab and no technical banner", async () => {
    useIsAdmin.mockReturnValue(false);
    const dialog = await openImport();
    await waitFor(() => expect(api.getSyncStatus).toHaveBeenCalled());
    expect(within(dialog).queryByLabelText(/Publish university-wide/)).not.toBeInTheDocument();
    expect(within(dialog).queryByRole("tab", { name: "Upload .eml" })).not.toBeInTheDocument();
    expect(within(dialog).getByRole("tab", { name: "Upload PDF/image" })).toBeInTheDocument();
    expect(within(dialog).queryByText(/Gemini|Ollama/)).not.toBeInTheDocument();
  });

  it("an admin can publish university-wide from the import dialog", async () => {
    useIsAdmin.mockReturnValue(true);
    api.previewAnnouncement.mockResolvedValue({ already_imported: false, events: [], no_event_reason: "none" });
    const dialog = await openImport();
    await userEvent.type(within(dialog).getByLabelText(/Announcement text/), "Some text");
    await userEvent.click(within(dialog).getByLabelText(/Publish university-wide/));
    await userEvent.click(within(dialog).getByRole("button", { name: "Extract & Review" }));
    await waitFor(() => expect(api.previewAnnouncement).toHaveBeenCalledTimes(1));
    expect(api.previewAnnouncement.mock.calls[0][0].visibility).toBe("university");
  });

  it("an admin can add a university-wide event by hand", async () => {
    useIsAdmin.mockReturnValue(true);
    const dialog = await openAddEvent();
    await userEvent.click(within(dialog).getByLabelText("Publish university-wide"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Add event" }));
    await waitFor(() => expect(api.createEvent).toHaveBeenCalledTimes(1));
    expect(api.createEvent.mock.calls[0][0]).toEqual(expect.objectContaining({ visibility: "university" }));
  });

  it("a student adds a normal event and no visibility is sent", async () => {
    useIsAdmin.mockReturnValue(false);
    const dialog = await openAddEvent();
    expect(within(dialog).queryByLabelText("Publish university-wide")).not.toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Add event" }));
    await waitFor(() => expect(api.createEvent).toHaveBeenCalledTimes(1));
    expect(api.createEvent.mock.calls[0][0]).not.toHaveProperty("visibility");
  });
});
