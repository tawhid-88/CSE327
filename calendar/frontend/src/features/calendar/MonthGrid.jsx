import { WEEKDAYS, buildMonthWeeks, groupEventsByDay } from "./dateUtils";
import EventChip from "./EventChip";

const MAX_CHIPS = 2;

export default function MonthGrid({ anchor, today, events, selectedId, onSelect, onCreate }) {
  const byDay = groupEventsByDay(events);
  const weeks = buildMonthWeeks(anchor);
  return (
    <div className="grid" role="grid" aria-label="Month calendar">
      <div className="grid__head" role="row">
        {WEEKDAYS.map((d) => (
          <div key={d} role="columnheader" className="grid__weekday">{d}</div>
        ))}
      </div>
      {weeks.map((week, i) => (
        <div className="grid__week" role="row" key={i}>
          {week.map((day, j) =>
            day === null ? (
              <div className="cell cell--blank" role="gridcell" key={j} aria-hidden="true" />
            ) : (
              <div
                key={day}
                role="gridcell"
                data-date={day}
                className={`cell${day === today ? " cell--today" : ""}`}
                aria-label={`${day === today ? `${day} (today)` : day}. Add event`}
                tabIndex={0}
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
                <span className="cell__num">{Number(day.slice(8))}</span>
                {(byDay[day] || []).slice(0, MAX_CHIPS).map((ev) => (
                  <EventChip key={ev.id} event={ev} selected={ev.id === selectedId} onSelect={onSelect} />
                ))}
                {(byDay[day] || []).length > MAX_CHIPS && (
                  <span className="cell__more">+{byDay[day].length - MAX_CHIPS} more</span>
                )}
              </div>
            )
          )}
        </div>
      ))}
    </div>
  );
}
