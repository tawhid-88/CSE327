import { useCallback, useEffect, useState } from "react";
import { listEvents, listSyncedEvents } from "./calendarApi";
import { rangeFor } from "./dateUtils";

/**
 * Loads the events for the visible range. It re-runs whenever the view, the date or the
 * category filter changes, so the grid, the filter and the server data always agree.
 * status: "loading" | "success" | "error"
 */
export function useCalendarEvents(view, anchor, category) {
  const [state, setState] = useState({ status: "loading", events: [], error: "" });
  const [version, setVersion] = useState(0);
  const { start, end } = rangeFor(view, anchor);

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => ({ ...s, status: "loading", error: "" }));
    listEvents({ start, end, category }, controller.signal)
      .then((data) => setState({ status: "success", events: data.results, error: "" }))
      .catch((err) => {
        if (err?.name === "AbortError") return; // a newer request replaced this one
        setState({ status: "error", events: [], error: err.message });
      });
    return () => controller.abort(); // ignore stale responses when the user navigates quickly
  }, [start, end, category, version]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload, range: { start, end } };
}

/** The "Synced from email" side list. */
export function useSyncedEvents(refreshKey) {
  const [state, setState] = useState({ status: "loading", events: [], error: "" });

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => ({ ...s, status: "loading" }));
    listSyncedEvents({ pageSize: 6 }, controller.signal)
      .then((data) => setState({ status: "success", events: data.results, error: "" }))
      .catch((err) => {
        if (err?.name !== "AbortError") setState({ status: "error", events: [], error: err.message });
      });
    return () => controller.abort();
  }, [refreshKey]);

  return state;
}
