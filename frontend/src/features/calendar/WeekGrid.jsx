import { WEEKDAYS, eachDay, endOfWeek, groupEventsByDay, startOfWeek, dayOfMonth, monthShort, describeWhen } from "./dateUtils";
import EventChip from "./EventChip";

/** Week view: seven taller day columns (stacked on phones), same chips and colours as the month. */
export default function WeekGrid({ anchor, today, events, selectedId, onSelect, onCreate }) {
  const byDay = groupEventsByDay(events);
  const days = eachDay(startOfWeek(anchor), endOfWeek(anchor));
  return (
    <div className="weekgrid" role="grid" aria-label="Week calendar">
      {days.map((day, i) => (
        <div
          key={day}
          role="gridcell"
          data-date={day}
          className={`daycol${day === today ? " daycol--today" : ""}`}
          tabIndex={0}
          aria-label={`${day}. Add event`}
          onClick={() => onCreate(day)}
          onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return;
            if (event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              onCreate(day);
            }
          }}
          title="Click to add an event"
        >
          <div className="daycol__head">
            <span className="daycol__dow">{WEEKDAYS[i]}</span>
            <span className="daycol__num">{dayOfMonth(day)} <small>{monthShort(day)}</small></span>
          </div>
          {(byDay[day] || []).length === 0 && <p className="daycol__empty">No events</p>}
          {(byDay[day] || []).map((ev) => (
            <div className="daycol__item" key={ev.id}>
              <EventChip event={ev} selected={ev.id === selectedId} onSelect={onSelect} />
              <span className="daycol__when">{describeWhen(ev).split(" · ").slice(1).join(" · ") || ""}</span>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
