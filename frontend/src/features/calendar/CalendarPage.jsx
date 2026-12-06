import { useState } from "react";
import "./tokens.css";
import "./calendar.css";
import "./calendarPolish.css";
import CalendarToolbar from "./CalendarToolbar";
import CategoryLegend from "./CategoryLegend";
import EventDetailsPanel from "./EventDetailsPanel";
import EventCreateModal from "./EventCreateModal";
import ImportAnnouncementModal from "./ImportAnnouncementModal";
import MonthGrid from "./MonthGrid";
import SyncedEventsList from "./SyncedEventsList";
import WeekGrid from "./WeekGrid";
import { shiftAnchor, todayInCalendarZone, monthLabel, weekLabel } from "./dateUtils";
import { useCalendarEvents, useSyncedEvents } from "./useCalendarEvents";

/** The whole "Calendar & Events" screen. Owns the state; children only display. */
export default function CalendarPage() {
  const [today] = useState(() => todayInCalendarZone());
  const [view, setView] = useState("month");
  const [anchor, setAnchor] = useState(today);
  const [category, setCategory] = useState("");
  const [selected, setSelected] = useState(null);
  const [importOpen, setImportOpen] = useState(false);
  const [createDate, setCreateDate] = useState(null);
  const [banner, setBanner] = useState("");
  const [syncedKey, setSyncedKey] = useState(0);

  const { status, events, error, reload } = useCalendarEvents(view, anchor, category);
  const synced = useSyncedEvents(syncedKey);

  const refreshAll = () => {
    reload();
    setSyncedKey((k) => k + 1);
  };

  function selectEvent(event) {
    setSelected(event);
    setBanner("");
    if (event.start_date) setAnchor((a) => (event.start_date.slice(0, 7) === a.slice(0, 7) || view === "week" ? a : event.start_date));
  }

  function handleChanged(updated, action) {
    setSelected(action === "rejected" || action === "deleted" ? null : updated);
    setBanner(action === "saved" ? "Event updated." : action === "confirmed" ? "Event confirmed." : action === "deleted" ? "Event deleted." : "Event rejected and removed.");
    refreshAll();
  }

  function handleImported(result) {
    setImportOpen(false);
    setBanner(
      result.duplicate_announcement
        ? "That announcement was already imported."
        : result.imported === 0 && !result.skipped_duplicates
          ? "No events were found in that announcement."
        : `Imported ${result.imported} event(s)${result.needs_review ? `, ${result.needs_review} need your review` : ""}.`
    );
    refreshAll();
  }

  function handleCreated() {
    setCreateDate(null);
    setCategory("");
    setBanner("Event added to your calendar.");
    refreshAll();
  }

  const reviewCount = events.filter((e) => e.status === "pending_review").length;
  const periodLabel = view === "week" ? weekLabel(anchor) : monthLabel(anchor);

  return (
    <div className="calendar-page">
      <header className="page-head">
        <div>
          <h1>Calendar &amp; Events</h1>
          <p>
  Import university announcements, preview extracted events,
  and add them to your calendar.
</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setImportOpen(true)}>Import announcement</button>
      </header>

      {banner && <p className="notice notice--ok" role="status">{banner}</p>}

      {reviewCount > 0 && (
        <p className="notice notice--warn review-count">{reviewCount} event(s) in this view are waiting for your check.</p>
      )}

      <div className="layout">
        <section className="card card--calendar" aria-busy={status === "loading"}>
          <CalendarToolbar
            view={view}
            anchor={anchor}
            onViewChange={setView}
            onPrev={() => setAnchor(shiftAnchor(view, anchor, -1))}
            onNext={() => setAnchor(shiftAnchor(view, anchor, 1))}
            onToday={() => setAnchor(today)}
          />

          {status === "error" && (
            <div className="notice notice--error" role="alert">
              <span>Couldn’t load events. {error}</span>
              <button type="button" className="btn btn--small" onClick={reload}>Try again</button>
            </div>
          )}
          {status === "loading" && <p className="muted loading" role="status">Loading events…</p>}
          {status === "success" && events.length === 0 && (
            <p className="notice notice--info" role="status">
              {category ? `No ${category.replace("_", " ")} events in ${periodLabel}.` : `No events in ${periodLabel}.`}
            </p>
          )}

          <div className={status === "loading" ? "is-loading" : ""}>
            {view === "week" ? (
              <WeekGrid anchor={anchor} today={today} events={events} selectedId={selected?.id} onSelect={selectEvent} onCreate={setCreateDate} />
            ) : (
              <MonthGrid anchor={anchor} today={today} events={events} selectedId={selected?.id} onSelect={selectEvent} onCreate={setCreateDate} />
            )}
          </div>
          <CategoryLegend selected={category} onChange={setCategory} />
        </section>

        <aside className="card card--side">
          {selected ? (
            <EventDetailsPanel key={selected.id} event={selected} onBack={() => setSelected(null)} onChanged={handleChanged} />
          ) : (
            <>
              <h3 className="panel__title">Imported events</h3>
              <SyncedEventsList {...synced} onSelect={selectEvent} />
            </>
          )}
        </aside>
      </div>

      {importOpen && <ImportAnnouncementModal onClose={() => setImportOpen(false)} onImported={handleImported} />}
      {createDate && <EventCreateModal date={createDate} onClose={() => setCreateDate(null)} onCreated={handleCreated} />}
    </div>
  );
}
