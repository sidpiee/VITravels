import { ExternalLink, MapPinned } from "lucide-react";
import { type RidePlace, rideLabel } from "@/types/ride";

const embedKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_EMBED_KEY;

function endpoint(place: RidePlace) {
  return typeof place === "string" ? place : `place_id:${place.placeId}`;
}

export function directionsUrl(from: RidePlace, destination: RidePlace) {
  const params = new URLSearchParams({
    api: "1",
    origin: rideLabel(from),
    destination: rideLabel(destination),
    travelmode: "driving",
    dir_action: "navigate",
  });
  if (typeof from !== "string") params.set("origin_place_id", from.placeId);
  if (typeof destination !== "string")
    params.set("destination_place_id", destination.placeId);
  return `https://www.google.com/maps/dir/?${params}`;
}

export function RideMap({
  from,
  destination,
  expanded = false,
  details = false,
  passenger = false,
}: {
  from: RidePlace;
  destination: RidePlace;
  expanded?: boolean;
  details?: boolean;
  passenger?: boolean;
}) {
  const directions = directionsUrl(from, destination);
  const embed =
    embedKey &&
    new URLSearchParams({
      key: embedKey,
      origin: endpoint(from),
      destination: endpoint(destination),
      mode: "driving",
      units: "metric",
    });
  return (
    <>
      <div
        className={`relative overflow-hidden rounded-2xl bg-muted ${details ? "lg:min-h-[200px] lg:basis-0 lg:grow" : ""} ${expanded ? "min-h-52 flex-1 " : "h-[clamp(210px,30dvh,300px)] shrink-0"}`}
      >
        {embed ? (
          <iframe
            className="absolute inset-0 size-full border-0"
            title={`Route from ${rideLabel(from)} to ${rideLabel(destination)}`}
            loading="lazy"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            src={`https://www.google.com/maps/embed/v1/directions?${embed}`}
          />
        ) : (
          <a
            href={directions}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-linear-to-br from-ride-gradient-from via-ride-gradient-via to-ride-gradient-to px-4 text-center text-ride-accent-foreground"
          >
            <MapPinned className="size-10" />
            <p className="font-heading2 text-xl font-semibold">
              View route in Google Maps
            </p>
          </a>
        )}
      </div>
      <div
        className={`flex shrink-0 flex-wrap items-center justify-between gap-2 text-xs font-medium ${passenger ? "lg:hidden" : ""}`}
      >
        <span className="text-muted-foreground">Driving directions</span>
        <a
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-ride-accent hover:underline"
        >
          Open in Google Maps <ExternalLink className="size-3.5" />
        </a>
      </div>
    </>
  );
}
