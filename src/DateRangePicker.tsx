import { useLayoutEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

type DateField = "start-date" | "end-date";
type RangeErrors = Partial<Record<DateField, string>>;

const monthLabel = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" });
const fullDate = new Intl.DateTimeFormat("en-US", { dateStyle: "full" });
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const weekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function dateKey(date: Date) {
  const part = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${part(date.getMonth() + 1)}-${part(date.getDate())}`;
}

function asDate(key: string) {
  return new Date(`${key}T12:00:00`);
}

function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, 12);
}

function monthStart(date: Date, offset = 0) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1, 12);
}

export function availableDates(now = new Date()) {
  return { first: dateKey(addDays(now, -6)), last: dateKey(now) };
}

export default function DateRangePicker({
  start,
  end,
  errors,
  onChange,
}: {
  start: string;
  end: string;
  errors: RangeErrors;
  onChange: (start: string, end: string) => void;
}) {
  const [field, setField] = useState<DateField | null>(null);
  const [active, setActive] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusedDay = useRef<HTMLButtonElement>(null);
  const pressedBackdrop = useRef(false);
  const { first, last } = availableDates();
  const minimum = field === "end-date" && start > first ? start : first;
  const visible = asDate(active || last);
  const visibleMonth = monthStart(visible);
  const nextMonth = monthStart(visible, 1);
  const daysInMonth = addDays(nextMonth, -1).getDate();
  const weekdayOffset = (visibleMonth.getDay() + 6) % 7;
  const weeks = Math.ceil((weekdayOffset + daysInMonth) / 7);

  useLayoutEffect(() => {
    if (!field) return;
    if (!dialog.current?.open) dialog.current?.showModal();
    focusedDay.current?.focus();
  }, [field, active]);

  useLayoutEffect(() => {
    const modal = dialog.current;
    const viewport = window.visualViewport;
    if (!field || !modal || !viewport) return;

    function center() {
      if (!viewport || !modal) return;
      modal.style.setProperty("--calendar-x", `${viewport.offsetLeft + viewport.width / 2}px`);
      modal.style.setProperty("--calendar-y", `${viewport.offsetTop + viewport.height / 2}px`);
      modal.style.setProperty("--visible-width", `${viewport.width}px`);
      modal.style.setProperty("--visible-height", `${viewport.height}px`);
    }

    center();
    viewport.addEventListener("resize", center);
    viewport.addEventListener("scroll", center);
    return () => {
      viewport.removeEventListener("resize", center);
      viewport.removeEventListener("scroll", center);
    };
  }, [field]);

  function open(nextField: DateField, element: HTMLButtonElement) {
    trigger.current = element;
    const value = nextField === "start-date" ? start : end || start;
    const min = nextField === "end-date" && start > first ? start : first;
    setActive(value && value >= min && value <= last ? value : last);
    setField(nextField);
  }

  function close() {
    setField(null);
    trigger.current?.focus({ preventScroll: true });
  }

  function moveTo(date: Date) {
    const key = dateKey(date);
    setActive(key < minimum ? minimum : key > last ? last : key);
  }

  function moveMonth(offset: number) {
    const target = monthStart(visible, offset);
    const lastDay = addDays(monthStart(target, 1), -1).getDate();
    moveTo(addDays(target, Math.min(visible.getDate(), lastDay) - 1));
  }

  function handleGridKey(event: KeyboardEvent<HTMLButtonElement>) {
    const days: Record<string, number> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -7,
      ArrowDown: 7,
      Home: -((visible.getDay() + 6) % 7),
      End: 6 - ((visible.getDay() + 6) % 7),
    };
    const delta = days[event.key];
    if (delta !== undefined) {
      event.preventDefault();
      moveTo(addDays(visible, delta));
    } else if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      moveMonth(event.key === "PageUp" ? -1 : 1);
    }
  }

  function select(key: string) {
    if (!field || key < minimum || key > last) return;
    if (field === "start-date") onChange(key, end >= key ? end : "");
    else onChange(start, key);
    setActive(key);
  }

  return (
    <div className="dates">
      {(["start-date", "end-date"] as const).map((id) => {
        const isStart = id === "start-date";
        const value = isStart ? start : end;
        const label = isStart ? "Start date" : "End date";
        return (
          <div className="field" key={id}>
            <label className="visually-hidden" id={`${id}-label`} htmlFor={id}>
              {label}{!isStart && <span className="optional"> (optional)</span>}
            </label>
            <button
              type="button"
              className="control date-trigger"
              id={id}
              aria-labelledby={`${id}-label ${id}-value`}
              aria-haspopup="dialog"
              aria-expanded={field === id}
              aria-invalid={Boolean(errors[id])}
              aria-describedby={errors[id] ? `${id}-error` : undefined}
              disabled={!isStart && !start}
              onClick={(event) => open(id, event.currentTarget)}
            >
              <span id={`${id}-value`}>{value ? `${isStart ? "Start" : "End"}: ${shortDate.format(asDate(value))}` : label}</span>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M7 3v4m10-4v4M3 10h18" />
              </svg>
            </button>
            {errors[id] && <p id={`${id}-error`} className="field-error" role="alert">{errors[id]}</p>}
          </div>
        );
      })}

      <dialog
        className="calendar"
        ref={dialog}
        onClose={close}
        onPointerDown={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          pressedBackdrop.current = event.target === event.currentTarget &&
            (event.clientX < box.left || event.clientX > box.right ||
              event.clientY < box.top || event.clientY > box.bottom);
        }}
        onClick={(event) => {
          if (pressedBackdrop.current && event.target === event.currentTarget) {
            event.currentTarget.close();
          }
          pressedBackdrop.current = false;
        }}
        aria-labelledby="calendar-title"
        aria-describedby="calendar-help"
      >
        <h2 id="calendar-title">{field === "end-date" ? "Choose end date" : "Choose start date"}</h2>
        <p id="calendar-help">Available dates are within the last 7 days.</p>
        <div className="calendar-header">
          <button type="button" className="secondary-button" aria-label="Previous month" disabled={dateKey(visibleMonth) <= minimum} onClick={() => moveMonth(-1)}>‹</button>
          <strong id="calendar-month" aria-live="polite">{monthLabel.format(visible)}</strong>
          <button type="button" className="secondary-button" aria-label="Next month" disabled={dateKey(nextMonth) > last} onClick={() => moveMonth(1)}>›</button>
        </div>
        <table className="calendar-grid" role="grid" aria-labelledby="calendar-month" aria-multiselectable="true">
          <thead>
            <tr>{weekdays.map((day) => <th scope="col" key={day} aria-label={day}>{day.slice(0, 2)}</th>)}</tr>
          </thead>
          <tbody>
            {Array.from({ length: weeks }, (_, row) => (
              <tr key={row}>
                {Array.from({ length: 7 }, (_, column) => {
                  const day = row * 7 + column - weekdayOffset + 1;
                  if (day < 1 || day > daysInMonth) return <td key={column} />;
                  const date = addDays(visibleMonth, day - 1);
                  const key = dateKey(date);
                  const isStart = key === start;
                  const isEnd = key === end;
                  const inRange = Boolean(end && start && key > start && key < end);
                  const rangeLabel = isStart && isEnd ? ", start and end date"
                    : isStart ? ", start date" : isEnd ? ", end date" : inRange ? ", in selected range" : "";
                  return (
                    <td key={column} aria-selected={isStart || isEnd || inRange}>
                      <button
                        type="button"
                        className="calendar-day"
                        aria-label={fullDate.format(date) + rangeLabel}
                        aria-current={key === last ? "date" : undefined}
                        data-edge={isStart || isEnd}
                        data-range={inRange}
                        disabled={key < minimum || key > last}
                        tabIndex={key === active ? 0 : -1}
                        ref={key === active ? focusedDay : undefined}
                        onKeyDown={handleGridKey}
                        onClick={() => select(key)}
                      >
                        {day}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="calendar-actions">
          <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>Done</button>
          {field === "end-date" && end && (
            <button type="button" className="text-button" onClick={() => {
              onChange(start, "");
              focusedDay.current?.focus();
            }}>
              Clear end date
            </button>
          )}
        </div>
      </dialog>
    </div>
  );
}
