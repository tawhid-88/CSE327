import { useState } from "react";
import { categoryStyle, getCategory } from "./categoryConfig";
import { confirmEvent, deleteEvent, rejectEvent } from "./calendarApi";
import { describeWhen } from "./dateUtils";
import EventEditForm from "./EventEditForm";
import SourceInfo from "./SourceInfo";

const REASONS = {
  ambiguous_date: "The announcement's date was unclear.",
  missing_or_invalid_date: "No clear date was found.",
  low_confidence: "The AI was not confident about these details.",
  implausible_date: "The date is far from the email's date.",
  invalid_time: "The time could not be read.",
  end_before_start: "The end time was before the start.",
  unknown_category: "The category was unclear.",
};

export default function EventDetailsPanel({ event, onBack, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const category = getCategory(event.category);
  const pending = event.status === "pending_review";

  async function decide(action) {
    setBusy(true);
    setError("");
    try {
      const updated = await action(event.id);
      onChanged(updated, action === rejectEvent ? "rejected" : "confirmed");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await deleteEvent(event.id);
      onChanged(event, "deleted");
    } catch (err) {
      setError(err.message);
      setConfirmingDelete(false);
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <section aria-label="Edit event">
        <h3 className="panel__title">Edit event</h3>
        <EventEditForm
          event={event}
          onCancel={() => setEditing(false)}
          onSaved={(saved) => {
            setEditing(false);
            onChanged(saved, "saved");
          }}
        />
      </section>
    );
  }

  return (
    <section aria-label="Event details">
      <button type="button" className="link-btn" onClick={onBack}>← Back to imported events</button>
      <div className="details__badges">
        <span className="badge" style={categoryStyle(event.category)}>{category.label}</span>
        {event.synced_from_email && <span className="badge badge--synced">Imported from announcement</span>}
        {event.visibility === "university" && <span className="badge badge--uni">University-wide</span>}
      </div>
      <h3 className="panel__title">{event.title}</h3>

      {pending && (
        <div className="notice notice--warn" role="status">
          <strong>Needs review.</strong>{" "}
          {(event.review_reasons || []).map((r) => REASONS[r]).filter(Boolean).join(" ") || "Please check these details."}
          {!event.start_date && " Set a date (Edit) before confirming."}
        </div>
      )}

      <dl className="details">
        <dt>When</dt><dd>{describeWhen(event)}</dd>
        {event.location && (<><dt>Where</dt><dd>{event.location}</dd></>)}
        {event.description && (<><dt>Details</dt><dd>{event.description}</dd></>)}
      </dl>

      <SourceInfo source={event.source} />
      {error && <p className="notice notice--error" role="alert">{error}</p>}

      {event.can_edit && (
        <div className="actions">
          <button type="button" className="btn" onClick={() => setEditing(true)} disabled={busy}>Edit</button>
          {confirmingDelete ? (
            <>
              <span className="muted">Delete this event?</span>
              <button type="button" className="btn btn--danger" disabled={busy} onClick={remove}>Yes, delete</button>
              <button type="button" className="btn" disabled={busy} onClick={() => setConfirmingDelete(false)}>Keep it</button>
            </>
          ) : (
            <button type="button" className="btn btn--danger" disabled={busy} onClick={() => setConfirmingDelete(true)}>Delete</button>
          )}
          {pending && (
            <>
              <button type="button" className="btn btn--primary" disabled={busy || !event.start_date} onClick={() => decide(confirmEvent)}>
                Confirm
              </button>
              <button type="button" className="btn btn--danger" disabled={busy} onClick={() => decide(rejectEvent)}>
                Reject
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
