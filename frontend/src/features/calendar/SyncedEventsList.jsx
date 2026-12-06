import { categoryStyle } from "./categoryConfig";
import { dayOfMonth, monthShort } from "./dateUtils";

function senderLabel(event) {
  const s = event.source;
  if (!s) return "an announcement";
  return s.sender_name || s.sender_email || s.subject || "an announcement";
}

/** The "Synced from email" card contents: date tile + title + where it came from. */
export default function SyncedEventsList({ status, events, error, onSelect }) {
  if (status === "loading" && events.length === 0) return <p className="muted" role="status">Loading imported events…</p>;
  if (status === "error") return <p className="notice notice--error" role="alert">{error}</p>;
  if (events.length === 0) {
    return <p className="muted">Nothing synced yet. Use “Import announcement” to add events from an email.</p>;
  }
  return (
    <ul className="synced">
      {events.map((ev) => (
        <li key={ev.id}>
          <button type="button" className="synced__item" onClick={() => onSelect(ev)}>
            <span className="datetile" style={categoryStyle(ev.category)}>
              {ev.start_date ? (
                <>
                  <small>{monthShort(ev.start_date)}</small>
                  <strong>{dayOfMonth(ev.start_date)}</strong>
                </>
              ) : (
                <strong aria-label="No date">?</strong>
              )}
            </span>
            <span className="synced__text">
              <strong>{ev.title}</strong>
              <span>From: {senderLabel(ev)}</span>
              {ev.needs_review && <em className="badge badge--review">Needs review</em>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
