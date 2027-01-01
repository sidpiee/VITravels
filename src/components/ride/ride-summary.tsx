import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { type RidePlace, type ride, rideLabel } from "@/types/ride";

export function shortPlace(place: RidePlace) {
  const label = rideLabel(place);
  return label.split(",")[0].trim() || label;
}

function clockText(time: string) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const hour = Number(match[1]);
  return `${hour % 12 || 12}:${match[2]} ${hour < 12 ? "AM" : "PM"}`;
}

export function RideSummary({ data }: { data: ride }) {
  const date = new Date(data.date).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    timeZone: "UTC",
  });
  return (
    <div className="hidden shrink-0 gap-4 lg:grid">
      <div className="relative grid gap-3 pl-6">
        <span className="absolute top-2 bottom-[calc(50%-1rem)] left-[5px] border-l border-dashed border-ride-accent/70" />
        {[data.from, data.destination].map((place, i) => {
          const full = rideLabel(place);
          return (
            <div
              key={i ? "destination" : "pickup"}
              className="relative min-w-0"
            >
              <span
                className={`absolute top-1 -left-6 size-[11px] rounded-full border-2 border-ride-accent ${i ? "bg-card" : "bg-ride-accent"}`}
              />
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                {i ? "Destination" : "Pickup"}
              </p>
              <Popover>
                <PopoverTrigger
                  className="block w-full truncate text-left font-medium hover:text-ride-accent"
                  title={full}
                >
                  {shortPlace(place)}
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  className="max-w-[80vw] text-sm wrap-anywhere"
                >
                  {full}
                </PopoverContent>
              </Popover>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-[1fr_auto] items-start gap-x-3 rounded-2xl bg-muted/65 px-4 py-3">
        <div>
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Departure
          </p>
          <p className="mt-1 font-medium">
            {date} · {clockText(data.time)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Per seat
          </p>
          <p className="font-heading2 text-2xl font-semibold">
            ₹{data.price.toLocaleString("en-IN")}
          </p>
        </div>
        {data.status === "active" && (
          <p className="col-span-2 mt-1 text-xs font-medium text-ride-accent">
            {data.availableSeats === 0
              ? "Fully booked"
              : `${data.availableSeats} seat${data.availableSeats === 1 ? "" : "s"} available`}
          </p>
        )}
      </div>
    </div>
  );
}
