import { useEffect, useRef, useState } from "react";
import {
  getSampleEmails, getSyncStatus, importAnnouncement, previewAnnouncement, runDemoSync,
} from "./calendarApi";
import { describeWhen, todayInCalendarZone } from "./dateUtils";
import { getCategory } from "./categoryConfig";

const EMPTY = { subject: "", sender_email: "", sender_name: "", body: "", received: todayInCalendarZone(), university: false };

/**
 * Import dialog. Input paths: pasted text, an uploaded .eml file, or an image.
 * "Preview" shows what the AI found WITHOUT saving; "Import" saves.
 */
export default function ImportAnnouncementModal({ onClose, onImported }) {
  const [tab, setTab] = useState("paste");
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [sync, setSync] = useState(null);
  const [samples, setSamples] = useState([]);
  const firstField = useRef(null);

  useEffect(() => {
    firstField.current?.focus();
    getSyncStatus().then(setSync).catch(() => {});
    getSampleEmails().then(setSamples).catch(() => setSamples([])); // 404 when demo mode is off: fine
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  function buildPayload() {
    const visibility = form.university ? "university" : "private";
    if (tab === "eml") {
      if (!file) throw new Error("Choose an .eml file first.");
      const data = new FormData();
      data.append("eml_file", file);
      data.append("visibility", visibility);
      return data;
    }
    if (tab === "image") {
      if (!imageFile) throw new Error("Choose a .png, .jpg, or .jpeg image first.");
      const data = new FormData();
      data.append("image_file", imageFile);
      data.append("visibility", visibility);
      return data;
    }
    if (!form.body.trim()) throw new Error("Paste the announcement text first.");
    return {
      subject: form.subject, sender_name: form.sender_name, sender_email: form.sender_email, body: form.body,
      received_at: form.received ? `${form.received}T12:00` : null, // naive: the server reads it as Asia/Dhaka
      visibility,
    };
  }

  async function run(kind) {
    setError("");
    setPreview(null);
    setResult(null);
    setBusy(kind);
    try {
      const payload = buildPayload();
      if (kind === "preview") setPreview(await previewAnnouncement(payload));
      else setResult(await importAnnouncement(payload));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  async function demoSync() {
    setError("");
    setBusy("demo");
    try {
      const summary = await runDemoSync();
      setResult({ demo: true, ...summary.totals, status: summary.status });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy("");
    }
  }

  function loadSample() {
    const sample = samples[Math.floor(Math.random() * samples.length)];
    if (!sample) return;
    setTab("paste");
    setPreview(null);
    setResult(null);
    setForm((f) => ({ ...f, subject: sample.subject, sender_name: sample.sender_name, sender_email: sample.sender_email, body: sample.body }));
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <header className="modal__head">
          <h2 id="import-title">Import announcement</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>

        {sync && (
          <p className="notice notice--info">
            {sync.extraction_backend === "gemini"
              ? "AI extraction: Gemini. "
              : sync.extraction_backend === "demo-fixtures"
                ? "Demo mode: only the built-in sample emails can be extracted (no Gemini key configured). "
                : "AI extraction is not configured. "}
            Live mailbox sync is not available in this build: emails are imported manually.
          </p>
        )}

        <div className="segmented segmented--wide" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "paste"} className={`segmented__btn${tab === "paste" ? " segmented__btn--active" : ""}`} onClick={() => setTab("paste")}>Paste text</button>
          <button type="button" role="tab" aria-selected={tab === "eml"} className={`segmented__btn${tab === "eml" ? " segmented__btn--active" : ""}`} onClick={() => setTab("eml")}>Upload .eml</button>
          <button type="button" role="tab" aria-selected={tab === "image"} className={`segmented__btn${tab === "image" ? " segmented__btn--active" : ""}`} onClick={() => setTab("image")}>Upload image</button>
        </div>

        {tab === "paste" ? (
          <div className="form">
            <label>Subject<input ref={firstField} value={form.subject} onChange={set("subject")} maxLength={255} /></label>
            <div className="form__row">
              <label>Sender email<input type="email" value={form.sender_email} onChange={set("sender_email")} /></label>
              <label>Date received<input type="date" value={form.received} onChange={set("received")} /></label>
            </div>
            <label>Announcement text
              <textarea rows={6} value={form.body} onChange={set("body")} maxLength={20000} placeholder="Paste the email text here…" />
            </label>
            {samples.length > 0 && <button type="button" className="link-btn" onClick={loadSample}>Load a sample email</button>}
          </div>
        ) : tab === "eml" ? (
          <div className="form">
            <label>Email file (.eml, max 1 MB)
              <input type="file" accept=".eml,message/rfc822" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          </div>
        ) : (
          <div className="form">
            <label>Announcement image (.png, .jpg, .jpeg; max 10 MB)
              <input type="file" accept=".png,.jpg,.jpeg,image/png,image/jpeg" onChange={(e) => setImageFile(e.target.files?.[0] || null)} />
            </label>
          </div>
        )}

        <label className="check">
          <input type="checkbox" checked={form.university} onChange={(e) => setForm((f) => ({ ...f, university: e.target.checked }))} />
          Publish university-wide (staff only)
        </label>

        {error && <p className="notice notice--error" role="alert">{error}</p>}

        {preview && (
          <div className="result" role="status">
            {preview.already_imported ? (
              <p>This announcement was already imported. Nothing new would be added.</p>
            ) : preview.events.length === 0 ? (
              <p>No event found. {preview.no_event_reason}</p>
            ) : (
              <>
                <p><strong>{preview.events.length}</strong> event(s) found (not saved yet):</p>
                <ul>
                  {preview.events.map((e, i) => (
                    <li key={i}>
                      <strong>{e.title}</strong> · {getCategory(e.category).label} · {describeWhen(e)}
                      {e.needs_review && <em className="badge badge--review">Needs review</em>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {result && (
          <div className="result result--ok" role="status">
            <p>
              {result.demo && <strong>Simulated demo sync: </strong>}
              {result.duplicate_announcement
                ? "Already imported earlier; nothing was duplicated."
                : `Imported ${result.imported} event(s)`}
              {!result.duplicate_announcement && `, skipped ${result.skipped_duplicates} duplicate(s), ${result.needs_review} need review.`}
              {result.failed ? ` ${result.failed} failed.` : ""}
            </p>
            <button type="button" className="btn btn--primary" onClick={() => onImported(result)}>Done</button>
          </div>
        )}

        <footer className="modal__foot">
          {sync?.demo_mode && (
            <button type="button" className="btn" onClick={demoSync} disabled={!!busy} title="Imports the built-in sample emails. Not a real mailbox.">
              {busy === "demo" ? "Syncing…" : "Run demo sync (simulated)"}
            </button>
          )}
          <span className="spacer" />
          <button type="button" className="btn" onClick={() => run("preview")} disabled={!!busy}>{busy === "preview" ? "Reading…" : "Preview"}</button>
          <button type="button" className="btn btn--primary" onClick={() => run("import")} disabled={!!busy}>{busy === "import" ? "Importing…" : "Import"}</button>
        </footer>
      </div>
    </div>
  );
}
