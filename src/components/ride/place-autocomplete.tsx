"use client";

import { LocateFixed, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { type RidePlace, rideLabel } from "@/types/ride";

type Prediction = { placeId: string; label: string };
type Place = Exclude<RidePlace, string>;

async function request<T>(
  kind: string,
  input: string,
  sessionToken: string,
  signal: AbortSignal,
): Promise<T> {
  const response = await fetch(
    `${process.env.NEXT_PUBLIC_BACKEND_API}/api/places/${kind}`,
    {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ input, sessionToken }),
      signal,
    },
  );
  const data = await response.json();
  if (!response.ok)
    throw new Error(data.message ?? "Location search unavailable.");
  return data;
}

export function PlaceAutocomplete({
  label,
  value,
  onChange,
  device = false,
}: {
  label: string;
  value: RidePlace;
  onChange: (value: RidePlace) => void;
  device?: boolean;
}) {
  const id = useId();
  const token = useRef("");
  const pending = useRef<AbortController | null>(null);
  const [choices, setChoices] = useState<Prediction[]>([]);
  const [active, setActive] = useState(-1);
  const [message, setMessage] = useState("");
  const [typing, setTyping] = useState(false);
  const text = rideLabel(value);

  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (!typing || typeof value !== "string" || text.trim().length < 3) return;
    const controller = new AbortController();
    pending.current = controller;
    const timer = setTimeout(async () => {
      try {
        token.current ||= crypto.randomUUID();
        const result = await request<{ suggestions: Prediction[] }>(
          "autocomplete",
          text.trim(),
          token.current,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setChoices(result.suggestions);
        setMessage(result.suggestions.length ? "" : "No matching places.");
      } catch (error) {
        if (!controller.signal.aborted)
          setMessage(
            error instanceof Error ? error.message : "Search unavailable.",
          );
      }
    }, 400);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, typing, value]);

  function dismiss() {
    setChoices([]);
    setActive(-1);
    setTyping(false);
  }
  function edit(next: string) {
    pending.current?.abort();
    dismiss();
    setMessage("");
    setTyping(Boolean(next));
    if (!next) token.current = "";
    onChange(next);
  }
  async function select(choice: Prediction) {
    dismiss();
    const controller = new AbortController();
    pending.current = controller;
    const session = token.current;
    token.current = "";
    setMessage("Getting location…");
    try {
      const place = await request<Omit<Place, "label">>(
        "details",
        choice.placeId,
        session,
        controller.signal,
      );
      if (controller.signal.aborted) return;
      onChange({ ...place, label: choice.label });
      setMessage("");
    } catch (error) {
      if (!controller.signal.aborted)
        setMessage(
          error instanceof Error ? error.message : "Unable to load location.",
        );
    }
  }
  function locate() {
    edit("");
    if (!navigator.geolocation) {
      setMessage("Location is unavailable on this device.");
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    setMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (controller.signal.aborted) return;
        onChange({
          placeId: "",
          label: "Current location",
          location: {
            type: "Point",
            coordinates: [coords.longitude, coords.latitude],
          },
        });
        setMessage("");
      },
      () => {
        if (!controller.signal.aborted)
          setMessage("Location unavailable. Choose a pickup instead.");
      },
      { timeout: 10000 },
    );
  }
  return (
    <div className="min-w-0 space-y-1">
      <label className="text-xs font-medium" htmlFor={id}>
        {label}
      </label>
      <div className="flex items-center gap-1">
        <Input
          id={id}
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={choices.length > 0}
          aria-controls={`${id}-options`}
          aria-activedescendant={active >= 0 ? `${id}-${active}` : undefined}
          value={text}
          placeholder="Search places"
          maxLength={200}
          onChange={(e) => edit(e.target.value)}
          onBlur={dismiss}
          onKeyDown={(e) => {
            if (e.key === "Escape" && choices.length) {
              e.stopPropagation();
              dismiss();
            }
            if (!choices.length) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              setActive((i) =>
                e.key === "ArrowDown"
                  ? (i + 1) % choices.length
                  : i <= 0
                    ? choices.length - 1
                    : i - 1,
              );
            }
            if (e.key === "Enter") {
              e.preventDefault();
              void select(choices[Math.max(0, active)]);
            }
          }}
        />
        {text && (
          <button
            type="button"
            className="p-2"
            aria-label={`Clear ${label}`}
            onClick={() => edit("")}
          >
            <X className="size-4" />
          </button>
        )}
        {device && (
          <button
            type="button"
            className="p-2 text-ride-accent"
            title="Use current location"
            aria-label="Use current location"
            onClick={locate}
          >
            <LocateFixed className="size-4" />
          </button>
        )}
      </div>
      <div
        id={`${id}-options`}
        role="listbox"
        aria-label={`${label} suggestions`}
        hidden={!choices.length}
        className="overflow-hidden rounded-xl border bg-popover shadow-sm"
      >
        {choices.map((choice, i) => (
          <button
            key={choice.placeId}
            type="button"
            role="option"
            tabIndex={-1}
            id={`${id}-${i}`}
            aria-selected={active === i}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => void select(choice)}
            className="block w-full px-3 py-2 text-left text-sm hover:bg-muted aria-selected:bg-muted"
          >
            {choice.label}
          </button>
        ))}
        <div className="border-t px-3 py-1 text-right text-xs text-muted-foreground">
          Google Maps
        </div>
      </div>
      {message && (
        <output className="text-xs text-muted-foreground">{message}</output>
      )}
    </div>
  );
}
