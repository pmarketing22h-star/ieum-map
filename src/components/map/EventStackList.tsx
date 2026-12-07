"use client";

import type { IeumEventView } from "@/lib/events/types";
import { eventSubLabel } from "./eventMarkerMarkup";

interface EventStackListProps {
  title: string;
  events: IeumEventView[];
  onSelect: (event: IeumEventView) => void;
  onClose: () => void;
}

export function EventStackList({
  title,
  events,
  onSelect,
  onClose,
}: EventStackListProps) {
  return (
    <aside className="event-stack-list" aria-label={title}>
      <header className="event-stack-list__head">
        <div>
          <p className="event-stack-list__eyebrow">행사 목록</p>
          <h2 className="event-stack-list__title">{title}</h2>
        </div>
        <button
          type="button"
          className="event-stack-list__close"
          onClick={onClose}
          aria-label="닫기"
        >
          ×
        </button>
      </header>
      <ul className="event-stack-list__list">
        {events.map((event) => (
          <li key={event.id}>
            <button
              type="button"
              className="event-stack-list__item"
              onClick={() => onSelect(event)}
            >
              <span className="event-stack-list__name">{event.title}</span>
              <span className="event-stack-list__meta">{eventSubLabel(event)}</span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
