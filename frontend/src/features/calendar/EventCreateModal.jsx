import { useState } from "react";
import { CATEGORIES } from "./categoryConfig";
import { createEvent } from "./calendarApi";
import { useIsAdmin } from "./useIsAdmin";

export default function EventCreateModal({ date, onClose, onCreated }) {
  const [form, setForm] = useState({
    title: "",
    category: "other",
    location: "",
    description: "",
    start_date: date,
    start_time: "",
    end_date: "",
    end_time: "",
  });
  const [saving, setSaving] = useState(false);
  const isAdmin = useIsAdmin();
  const [university, setUniversity] = useState(false);
  const [error, setError] = useState("");
  const set = (key) => (e) => setForm((current) => ({ ...current, [key]: e.target.value }));

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const created = await createEvent({
        ...form,
        start_time: form.start_time || null,
        end_date: form.end_date || null,
        end_time: form.end_time || null,
        ...(isAdmin && university ? { visibility: "university" } : {}),
      });
      onCreated(created);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !saving && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="create-event-title">
        <header className="modal__head">
          <h2 id="create-event-title">Add event</h2>
          <button type="button" className="icon-btn" onClick={onClose} disabled={saving} aria-label="Close">×</button>
        </header>
        <form className="form" onSubmit={submit}>
          <label>Title<input value={form.title} onChange={set("title")} required maxLength={255} autoFocus /></label>
          <label>Category
            <select value={form.category} onChange={set("category")}>
              {CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
            </select>
          </label>
          <div className="form__row">
            <label>Date<input type="date" value={form.start_date} onChange={set("start_date")} required /></label>
            <label>Start time<input type="time" value={form.start_time} onChange={set("start_time")} /></label>
          </div>
          <div className="form__row">
            <label>End date<input type="date" value={form.end_date} onChange={set("end_date")} /></label>
            <label>End time<input type="time" value={form.end_time} onChange={set("end_time")} /></label>
          </div>
          <p className="hint">Leave the start time empty for an all-day event.</p>
          <label>Location<input value={form.location} onChange={set("location")} maxLength={255} /></label>
          <label>Description<textarea rows={3} value={form.description} onChange={set("description")} /></label>
          {isAdmin && (
            <label className="check">
              <input type="checkbox" checked={university} onChange={(e) => setUniversity(e.target.checked)} />
              Publish university-wide
            </label>
          )}
          {error && <p className="notice notice--error" role="alert">{error}</p>}
          <div className="actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? "Saving…" : "Add event"}</button>
            <button type="button" className="btn" onClick={onClose} disabled={saving}>Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}
