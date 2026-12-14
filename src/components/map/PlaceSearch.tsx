"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  getPlaceSearchDebounceMs,
  searchPlaces,
} from "@/lib/map/place-search";
import type { PlaceSearchResult } from "@/lib/map/types";

interface PlaceSearchProps {
  onSelect: (result: PlaceSearchResult) => void;
  onClearHighlight?: () => void;
}

export function PlaceSearch({ onSelect, onClearHighlight }: PlaceSearchProps) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      abortRef.current?.abort();
      setResults([]);
      setLoading(false);
      setError(null);
      setEmpty(false);
      return;
    }

    setLoading(true);
    setError(null);
    setEmpty(false);

    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      void searchPlaces(q, controller.signal)
        .then((res) => {
          if (controller.signal.aborted) return;
          setResults(res.results);
          setEmpty(res.results.length === 0 && !res.error);
          setError(res.error ?? null);
          setOpen(true);
          setLoading(false);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setResults([]);
          setError("검색에 실패했습니다.");
          setEmpty(false);
          setLoading(false);
          setOpen(true);
        });
    }, getPlaceSearchDebounceMs());

    return () => {
      window.clearTimeout(timer);
    };
  }, [query]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  function handleSelect(result: PlaceSearchResult) {
    setQuery(result.label);
    setOpen(false);
    onSelect(result);
  }

  function handleClear() {
    setQuery("");
    setResults([]);
    setEmpty(false);
    setError(null);
    setOpen(false);
    onClearHighlight?.();
  }

  const showPanel =
    open && (loading || error || empty || results.length > 0);

  return (
    <div className="place-search" ref={rootRef}>
      <div className="place-search__row">
        <label className="place-search__label" htmlFor={`${listId}-input`}>
          주소 · 장소
        </label>
        <input
          id={`${listId}-input`}
          type="search"
          className="place-search__input"
          placeholder="도로명 · 지번 · 건물 · 장소"
          value={query}
          autoComplete="off"
          enterKeyHint="search"
          aria-autocomplete="list"
          aria-controls={listId}
          aria-expanded={showPanel ? true : false}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            if (results.length || error || empty) setOpen(true);
          }}
        />
        {query ? (
          <button
            type="button"
            className="place-search__clear"
            onClick={handleClear}
            aria-label="검색 지우기"
          >
            ×
          </button>
        ) : null}
      </div>

      {showPanel ? (
        <div
          className="place-search__panel"
          id={listId}
          role="listbox"
          aria-label="검색 결과"
        >
          {loading ? (
            <p className="place-search__status" role="status">
              검색 중…
            </p>
          ) : null}
          {!loading && error ? (
            <p className="place-search__status place-search__status--error">
              {error}
            </p>
          ) : null}
          {!loading && !error && empty ? (
            <p className="place-search__status">검색 결과가 없습니다.</p>
          ) : null}
          {!loading && results.length > 0
            ? results.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  className="place-search__item"
                  onClick={() => handleSelect(item)}
                >
                  <strong>{item.label}</strong>
                  {item.sublabel ? <span>{item.sublabel}</span> : null}
                </button>
              ))
            : null}
        </div>
      ) : null}
    </div>
  );
}
