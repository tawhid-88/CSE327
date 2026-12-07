import { useState } from "react";
import { CATEGORIES } from "./categoryConfig";
import { updateEvent } from "./calendarApi";
import { useIsAdmin } from "./useIsAdmin";

/** Edit form. Sends plain dates/times; the server (not the browser) works out the timezone. */
export default function EventEditForm({ event, onSaved, onCancel }) {
  const [form, setForm] = useState({
    title: event.title,
    category: event.category,
    location: event.location || "",
    description: event.description || "",
    start_date: event.start_date || "",
    start_time: event.start_time || "",
    end_date: event.end_date && event.end_date !== event.start_date ? event.end_date : "",
    end_time: event.end_time || "",
  });
  const [saving, setSaving] = useState(false);
  const isAdmin = useIsAdmin();
  const [university, setUniversity] = useState(event.visibility === "university");
  const [error, setError] = useState("");
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const saved = await updateEvent(event.id, {
        title: form.title,
        category: form.category,
        location: form.location,
        description: form.description,
        start_date: form.start_date || null,
        start_time: form.start_time || null,
        end_date: form.end_date || null,
        end_time: form.end_time || null,
        ...(isAdmin && university !== (event.visibility === "university") ? { visibility: university ? "university" : "private" } : {}),
      });
      onSaved(saved);
    } catch (err) {
      setError(err.message);
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={submit}>
      <label>Title<input value={form.title} onChange={set("title")} required maxLength={255} /></label>
      <label>Category
        <select value={form.category} onChange={set("category")}>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </label>
      <div className="form__row">
        <label>Date<input type="date" value={form.start_date} onChange={set("start_date")} /></label>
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
        <button type="submit" className="btn btn--primary" disabled={saving}>{saving ? "Saving…" : "Save changes"}</button>
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  );
}
