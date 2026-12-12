import { useEffect, useRef, useState } from "react";
import {
  getSampleEmails, getSyncStatus, importAnnouncement, previewAnnouncement, runDemoSync,
} from "./calendarApi";
import { describeWhen, todayInCalendarZone } from "./dateUtils";
import { CATEGORIES, getCategory } from "./categoryConfig";
import { useIsAdmin } from "./useIsAdmin";

const EMPTY = { subject: "", sender_email: "", sender_name: "", body: "", received: todayInCalendarZone(), university: false };
const MAX_REVIEW_EVENTS = 60;
const MAX_VISUAL_UPLOAD_BYTES = 10_000_000;
const REVIEW_REASON_LABELS = {
  ambiguous_date: "date is ambiguous",
  ambiguous_time: "time is uncertain; verify the correct slot",
  end_before_start: "end time is before start time",
  implausible_date: "date may be incorrect",
  invalid_time: "time could not be read",
  low_confidence: "low extraction confidence",
  missing_or_invalid_date: "date is missing or unreadable",
  unknown_category: "category could not be identified",
};

/**
 * Import dialog. Input paths: pasted text, an uploaded .eml file, or an image.
 * "Extract & Review" reads the events once and saves nothing; the student edits them,
 * then "Confirm" saves exactly that reviewed list (no second AI call). Same for text and pictures.
 */
export default function ImportAnnouncementModal({ onClose, onImported }) {
  const [tab, setTab] = useState("paste");
  const isAdmin = useIsAdmin();
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreviewUrl, setImagePreviewUrl] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [preview, setPreview] = useState(null);
  const [reviewEvents, setReviewEvents] = useState([]);
  const [result, setResult] = useState(null);
  const [sync, setSync] = useState(null);
  const [samples, setSamples] = useState([]);
  const firstField = useRef(null);
  const imagePreviewRef = useRef("");
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose; // always the latest function, without re-running the effect

  useEffect(() => {
    firstField.current?.focus();
    getSyncStatus().then(setSync).catch(() => {});
    getSampleEmails().then(setSamples).catch(() => setSamples([])); // 404 when demo mode is off: fine
    const onKey = (e) => e.key === "Escape" && onCloseRef.current();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => () => {
    if (imagePreviewRef.current) URL.revokeObjectURL(imagePreviewRef.current);
  }, []);

  function clearReview() {
    setPreview(null);
    setReviewEvents([]);
    setResult(null);
  }

  // changing the pasted text makes an earlier extraction out of date, so it is cleared
  const set = (key) => (e) => {
    const value = e.target.value;
    setForm((f) => ({ ...f, [key]: value }));
    if (preview || reviewEvents.length > 0) clearReview();
  };

  function switchTab(next) {
    if (next === tab) return;
    setTab(next);
    setError("");
    clearReview();
  }

  function buildPayload(kind) {
    const visibility = form.university ? "university" : "private";
    if (tab === "eml") {
      if (!file) throw new Error("Choose an .eml file first.");
      const data = new FormData();
      data.append("eml_file", file);
      data.append("visibility", visibility);
      return data;
    }
    if (tab === "image") {
      if (!imageFile) throw new Error("Choose a PDF, .png, .jpg, or .jpeg file first.");
      if (imageFile.size > MAX_VISUAL_UPLOAD_BYTES) throw new Error("The file is too large (maximum 10 MB).");
      const data = new FormData();
      data.append("image_file", imageFile);
      data.append("visibility", visibility);
      if (kind === "import") {
        data.append("confirmed", "true");
        data.append("extracted_events", JSON.stringify(reviewEvents));
      }
      return data;
    }
    if (!form.body.trim()) throw new Error("Paste the announcement text first.");
    const textPayload = {
      subject: form.subject, sender_name: form.sender_name, sender_email: form.sender_email, body: form.body,
      received_at: form.received ? `${form.received}T12:00` : null, // naive: the server reads it as Asia/Dhaka
      visibility,
    };
    if (kind === "import") {
      // save exactly the events the student reviewed: no second AI call
      textPayload.confirmed = "true";
      textPayload.extracted_events = JSON.stringify(reviewEvents);
    }
    return textPayload;
  }

  async function run(kind) {
    setError("");
    setPreview(null);
    setResult(null);
    setBusy(kind);
    try {
      const payload = buildPayload(kind);
      if (kind === "preview") {
        const next = await previewAnnouncement(payload);
        setPreview(next);
        if (tab === "image" || tab === "paste") {
          setReviewEvents((next.events || []).map((event) => {
            const reviewReasons = event.review_reasons || [];
            const timeAmbiguous = reviewReasons.includes("ambiguous_time");
            return {
              title: event.title || "",
              category: event.category || "other",
              confidence: event.confidence ?? null,
              needs_review: event.needs_review || false,
              review_reasons: reviewReasons,
              time_ambiguous: timeAmbiguous,
              start_date: event.start_date || "",
              start_time: timeAmbiguous ? "" : event.start_time || "",
              end_date: event.end_date || "",
              end_time: timeAmbiguous ? "" : event.end_time || "",
              location: event.location || "",
              description: event.description || "",
            };
          }));
        }
      } else setResult(await importAnnouncement(payload));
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
    setReviewEvents([]);
    setResult(null);
    setForm((f) => ({ ...f, subject: sample.subject, sender_name: sample.sender_name, sender_email: sample.sender_email, body: sample.body }));
  }

  function updateReview(index, key, value) {
    setReviewEvents((current) => current.map((event, i) => {
      if (i !== index) return event;
      const updated = { ...event, [key]: value };
      if (key === "start_date" && value) {
        updated.review_reasons = updated.review_reasons.filter(
          (reason) => !["ambiguous_date", "missing_or_invalid_date"].includes(reason),
        );
      }
      if (updated.time_ambiguous && updated.start_time && updated.end_time) {
        updated.time_ambiguous = false;
        updated.review_reasons = updated.review_reasons.filter((reason) => reason !== "ambiguous_time");
      }
      updated.needs_review = updated.review_reasons.length > 0;
      return updated;
    }));
  }

  function removeReview(index) {
    setReviewEvents((current) => current.filter((_, i) => i !== index));
  }

  function addReviewEvent() {
    if (reviewEvents.length >= MAX_REVIEW_EVENTS) return;
    setError("");
    setReviewEvents((current) => [...current, {
      title: "",
      category: "exam",
      confidence: null,
      needs_review: true,
      review_reasons: [],
      time_ambiguous: false,
      start_date: "",
      start_time: "",
      end_date: "",
      end_time: "",
      location: "",
      description: "",
    }]);
  }

  async function confirmImage() {
    if (reviewEvents.length === 0) {
      setError("Preview the poster first and review at least one event.");
      return;
    }
    const unresolvedTimeIndex = reviewEvents.findIndex(
      (event) => event.time_ambiguous && (!event.start_time || !event.end_time),
    );
    if (unresolvedTimeIndex !== -1) {
      setError(`Event ${unresolvedTimeIndex + 1} has several possible time slots. Enter the correct start and end times, or remove it.`);
      return;
    }
    const incompleteIndex = reviewEvents.findIndex((event) => !event.title.trim() || !event.start_date);
    if (incompleteIndex !== -1) {
      setError(`Event ${incompleteIndex + 1} needs a title and date. Complete it or remove the event.`);
      return;
    }
    await run("import");
  }

  const reviewTab = tab === "image" || tab === "paste";

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="import-title">
        <header className="modal__head">
          <h2 id="import-title">Import announcement</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="segmented segmented--wide" role="tablist">
          <button type="button" role="tab" aria-selected={tab === "paste"} className={`segmented__btn${tab === "paste" ? " segmented__btn--active" : ""}`} onClick={() => switchTab("paste")}>Paste text</button>
          <button type="button" role="tab" aria-selected={tab === "image"} className={`segmented__btn${tab === "image" ? " segmented__btn--active" : ""}`} onClick={() => switchTab("image")}>Upload PDF/image</button>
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
            <label>Event poster or exam timetable (.pdf, .png, .jpg, .jpeg; max 10 MB)
              <input
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                onChange={(e) => {
                  const nextFile = e.target.files?.[0] || null;
                  if (imagePreviewRef.current) URL.revokeObjectURL(imagePreviewRef.current);
                  imagePreviewRef.current = nextFile && nextFile.size <= MAX_VISUAL_UPLOAD_BYTES && typeof URL.createObjectURL === "function"
                    ? URL.createObjectURL(nextFile)
                    : "";
                  setImagePreviewUrl(imagePreviewRef.current);
                  setImageFile(nextFile && nextFile.size <= MAX_VISUAL_UPLOAD_BYTES ? nextFile : null);
                  setPreview(null);
                  setReviewEvents([]);
                  setResult(null);
                  setError(nextFile && nextFile.size > MAX_VISUAL_UPLOAD_BYTES ? "The file is too large (maximum 10 MB)." : "");
                }}
              />
            </label>
            <p className="hint">Select a poster or timetable, then choose Extract &amp; Review. Review, edit, or remove each event before confirming.</p>
          </div>
        )}

        {isAdmin && (
          <label className="check">
            <input type="checkbox" checked={form.university} onChange={(e) => setForm((f) => ({ ...f, university: e.target.checked }))} />
            Publish university-wide
          </label>
        )}

        {error && <p className="notice notice--error" role="alert">{error}</p>}

        {tab === "image" && reviewEvents.length === 0 && (
          <p className="hint" role="status">
            {!imageFile
              ? "Choose a PDF or image to begin."
              : preview?.already_imported
                ? "This poster was already imported. Nothing new can be added."
                : preview?.events?.length > 0
                  ? "All extracted events were removed. Retry extraction to restore them."
                : preview
                  ? `No event was extracted. ${preview.no_event_reason || "Try extracting again or choose a clearer poster."}`
                  : "The poster has not been processed yet. Select Extract & Review below."}
          </p>
        )}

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
                      {e.location && <> · {e.location}</>}
                      {e.needs_review && <em className="badge badge--review">Needs review</em>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        {tab === "image" && preview && imagePreviewUrl && !preview.already_imported && (
          <div className="image-review-source">
            {imageFile?.type === "application/pdf" || imageFile?.name.toLowerCase().endsWith(".pdf")
              ? <iframe src={imagePreviewUrl} title="Original timetable or event poster PDF for review" />
              : <img src={imagePreviewUrl} alt="Original timetable or event poster for review" />}
            <a href={imagePreviewUrl} target="_blank" rel="noopener noreferrer">Open full-size original</a>
          </div>
        )}

        {reviewTab && reviewEvents.length > 0 && (
          <div className="form" aria-label="Review extracted events">
            {reviewEvents.map((event, index) => (
              <fieldset key={index}>
                <legend>Extracted event {index + 1}</legend>
                {event.needs_review && (
                  <p className="notice notice--warn">
                    Verify this event carefully
                    {event.review_reasons.length > 0
                      ? ` (${event.review_reasons.map((reason) => REVIEW_REASON_LABELS[reason] || reason).join(", ")})`
                      : ""}.
                    {event.confidence != null && Number.isFinite(event.confidence)
                      ? ` Extraction confidence estimate: ${Math.round(event.confidence * 100)}%.`
                      : ""}
                  </p>
                )}
                <label>Title<input value={event.title} onChange={(e) => updateReview(index, "title", e.target.value)} maxLength={255} /></label>
                <label>Category
                  <select value={event.category} onChange={(e) => updateReview(index, "category", e.target.value)}>
                    {CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
                  </select>
                </label>
                <div className="form__row">
                  <label>Date<input type="date" value={event.start_date} onChange={(e) => updateReview(index, "start_date", e.target.value)} /></label>
                  <label>Start time<input type="time" value={event.start_time} onChange={(e) => updateReview(index, "start_time", e.target.value)} /></label>
                </div>
                <div className="form__row">
                  <label>End date<input type="date" value={event.end_date} onChange={(e) => updateReview(index, "end_date", e.target.value)} /></label>
                  <label>End time<input type="time" value={event.end_time} onChange={(e) => updateReview(index, "end_time", e.target.value)} /></label>
                </div>
                <label>Venue<input value={event.location} onChange={(e) => updateReview(index, "location", e.target.value)} maxLength={255} /></label>
                <label>Description<textarea rows={3} value={event.description} onChange={(e) => updateReview(index, "description", e.target.value)} /></label>
                <button type="button" className="btn btn--small" onClick={() => removeReview(index)}>Remove this event</button>
              </fieldset>
            ))}
            <button type="button" className="btn" onClick={addReviewEvent} disabled={reviewEvents.length >= MAX_REVIEW_EVENTS}>
              Add another event
            </button>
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
          {reviewTab ? (
            reviewEvents.length > 0 ? (
              <>
                <button type="button" className="btn" onClick={() => run("preview")} disabled={!!busy}>
                  {busy === "preview" ? "Extracting…" : "Retry extraction"}
                </button>
                <button type="button" className="btn btn--primary" onClick={confirmImage} disabled={!!busy}>
                  {busy === "import" ? "Saving…" : reviewEvents.length === 1 ? "Confirm / Add to Calendar" : "Confirm / Add events to Calendar"}
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => run("preview")}
                disabled={!!busy || (tab === "image" && !imageFile) || !!preview?.already_imported}
              >
                {busy === "preview" ? "Extracting…" : preview ? "Retry extraction" : "Extract & Review"}
              </button>
            )
          ) : (
            <>
              <button type="button" className="btn" onClick={() => run("preview")} disabled={!!busy}>{busy === "preview" ? "Reading…" : "Preview"}</button>
              <button type="button" className="btn btn--primary" onClick={() => run("import")} disabled={!!busy}>{busy === "import" ? "Importing…" : "Import"}</button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
