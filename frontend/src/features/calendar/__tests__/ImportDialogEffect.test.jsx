import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../calendarApi");
import * as api from "../calendarApi";
import ImportAnnouncementModal from "../ImportAnnouncementModal";

beforeEach(() => {
  vi.resetAllMocks();
  api.getSyncStatus.mockResolvedValue({ extraction_backend: "gemini", demo_mode: false });
  api.getSampleEmails.mockResolvedValue([]);
});

describe("import dialog setup", () => {
  it("loads its data once, even when the parent re-renders with a new onClose", async () => {
    const { rerender } = render(<ImportAnnouncementModal onClose={() => {}} onImported={() => {}} />);
    await waitFor(() => expect(api.getSyncStatus).toHaveBeenCalled());
    rerender(<ImportAnnouncementModal onClose={() => {}} onImported={() => {}} />);
    rerender(<ImportAnnouncementModal onClose={() => {}} onImported={() => {}} />);
    expect(api.getSyncStatus).toHaveBeenCalledTimes(1);
    expect(api.getSampleEmails).toHaveBeenCalledTimes(1);
  });

  it("Escape still calls the latest onClose", async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<ImportAnnouncementModal onClose={first} onImported={() => {}} />);
    rerender(<ImportAnnouncementModal onClose={second} onImported={() => {}} />);
    await userEvent.keyboard("{Escape}");
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});
