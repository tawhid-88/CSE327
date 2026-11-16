import { CATEGORIES } from "./categoryConfig";

/** Legend (as in the design) that doubles as the category filter. Click again to clear. */
export default function CategoryLegend({ selected, onChange }) {
  return (
    <div className="legend" role="group" aria-label="Filter by category">
      {CATEGORIES.map((c) => (
        <button
          key={c.value}
          type="button"
          className={`legend__item${selected === c.value ? " legend__item--active" : ""}`}
          aria-pressed={selected === c.value}
          onClick={() => onChange(selected === c.value ? "" : c.value)}
        >
          <span className="legend__dot" style={{ background: c.color }} aria-hidden="true" />
          {c.label}
        </button>
      ))}
      {selected && (
        <button type="button" className="legend__clear" onClick={() => onChange("")}>Show all</button>
      )}
    </div>
  );
}
