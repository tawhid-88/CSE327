import { monthLabel, weekLabel } from "./dateUtils";

export default function CalendarToolbar({ view, anchor, onViewChange, onPrev, onNext, onToday }) {
  return (
    <div className="toolbar">
      <div className="toolbar__title">
        <h2 aria-live="polite">{view === "week" ? weekLabel(anchor) : monthLabel(anchor)}</h2>
        <div className="toolbar__nav">
          <button type="button" className="icon-btn" onClick={onPrev} aria-label={`Previous ${view}`}>‹</button>
          <button type="button" className="today-btn" onClick={onToday}>Today</button>
          <button type="button" className="icon-btn" onClick={onNext} aria-label={`Next ${view}`}>›</button>
        </div>
      </div>
      <div className="segmented" role="group" aria-label="Calendar view">
        {["month", "week"].map((v) => (
          <button
            key={v}
            type="button"
            className={`segmented__btn${view === v ? " segmented__btn--active" : ""}`}
            aria-pressed={view === v}
            onClick={() => onViewChange(v)}
          >
            {v === "month" ? "Month" : "Week"}
          </button>
        ))}
      </div>
    </div>
  );
}
