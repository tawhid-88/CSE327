import { categoryStyle, getCategory } from "./categoryConfig";

/** The small coloured label inside a calendar cell. */
export default function EventChip({ event, selected, onSelect }) {
  const label = getCategory(event.category).label;
  return (
    <button
      type="button"
      className={`chip${selected ? " chip--selected" : ""}${event.needs_review ? " chip--review" : ""}`}
      style={categoryStyle(event.category)}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(event);
      }}
      title={`${event.title} (${label}${event.needs_review ? ", needs review" : ""})`}
      aria-label={`${event.title}, ${label}${event.needs_review ? ", needs review" : ""}`}
    >
      <span className="chip__text">{event.title}</span>
    </button>
  );
}
