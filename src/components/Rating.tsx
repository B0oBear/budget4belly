import { useState } from "react";
import { type Rating, RATINGS } from "../lib/food";
import { setRating } from "../server/planner";
import { ErrorLine, useRun } from "./ui";

export const RATING_LABELS: Record<Rating, string> = { love: "Love it", like: "Like it", ok: "Just OK", no: "Not for me" };
const TURN: Record<Rating, number> = { love: 0, like: 0, ok: 270, no: 180 };

/** A heart, or a thumb up, sideways or down. */
export function RatingIcon({ rating }: { rating: Rating }) {
  return (
    <span className="rating-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" style={{ transform: `rotate(${TURN[rating]}deg)` }} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
        {rating === "love" ? <path d="M12 20.8 3.6 12.4a5.3 5.3 0 0 1 7.5-7.5l.9.9.9-.9a5.3 5.3 0 0 1 7.5 7.5z" /> : (
          <>
            <path d="M1.5 11h4v10.5h-4z" fill="currentColor" />
            <path d="M5.5 12 8.4 8.2C9.3 6.9 9 5.2 8.8 3.7 8.6 1.6 12 1.7 12.3 4.8V9.3H18.6a1.7 1.7 0 0 1 1.5 2.8 1.7 1.7 0 0 1 .2 3.1 1.7 1.7 0 0 1-.7 2.9 1.7 1.7 0 0 1-1.6 2.6H5.5" />
          </>
        )}
      </svg>
    </span>
  );
}

/** Saves as soon as one is picked. Picking the same one again takes the rating off. */
export function RatingButtons({ recipeId, name, rating }: { recipeId: string; name: string; rating?: Rating }) {
  const { run, busy, error } = useRun();
  const [picked, setPicked] = useState<Rating | null>(null);
  const shown = busy ? picked : rating;
  return (
    <div className="rating">
      <div role="group" aria-label={`Rate ${name}`}>
        {RATINGS.map((r) => (
          <button
            key={r} type="button" aria-label={RATING_LABELS[r]} title={RATING_LABELS[r]} aria-pressed={shown === r}
            onClick={() => {
              // not disabled while saving, because that would lose keyboard focus
              if (busy) return;
              const next = rating === r ? null : r;
              setPicked(next);
              void run(() => setRating({ data: { recipeId, rating: next } }));
            }}
          >
            <RatingIcon rating={r} />
          </button>
        ))}
      </div>
      <ErrorLine error={error} />
    </div>
  );
}
