"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ChevronDown,
  LayoutList,
  Map as MapIcon,
  MessageCircle,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import ChatConnectionStatus from "@/components/chat/chat-connection-status";
import { Button } from "@/components/ui/button";
import { CreateRideForm } from "@/components/ui/createRideForm";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useCurrentUser } from "@/hooks/use-current-user";
import { type ride, rideLabel } from "@/types/ride";
import { directionsUrl, RideMap } from "./ride-map";
import { RideRiders } from "./ride-riders";
import { RideSummary, shortPlace } from "./ride-summary";

const API = process.env.NEXT_PUBLIC_BACKEND_API;

async function request(path: string, method = "GET") {
  const res = await fetch(`${API}${path}`, { method, credentials: "include" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message ?? "Request failed");
  return body;
}

type Person = string | { _id: string; name?: string };
const idOf = (p: Person) => (typeof p === "string" ? p : p._id);

export default function RideDetails({ rideId }: { rideId: string }) {
  const user = useCurrentUser();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState("Overview");
  const [unread, setUnread] = useState(0);
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);

  const query = useQuery({
    queryKey: ["ride", rideId],
    queryFn: () => request(`/api/rides/rides/${rideId}`),
  });

  const cancelRide = useMutation({
    mutationFn: () => request(`/api/rides/rides/${rideId}/cancel`, "PATCH"),
    onSuccess: () => {
      toast.success("Ride cancelled!");
      queryClient.invalidateQueries({ queryKey: ["ride", rideId] });
      queryClient.invalidateQueries({ queryKey: ["my-rides"] });
    },
    onError: (error) => toast.error(error.message),
  });

  const router = useRouter();

  const bookings = useQuery({
    queryKey: ["my-bookings"],
    queryFn: () => request("/api/bookings/my-bookings"),
  });

  const booking = bookings.data?.bookings?.find(
    (b: { status: string; ride?: { _id: string } }) =>
      b.ride?._id === rideId && b.status !== "cancelled",
  );

  const cancelBooking = useMutation({
    mutationFn: (bookingId: string) =>
      request(`/api/bookings/${bookingId}/cancel`, "PATCH"),
    onSuccess: () => {
      toast.success("Booking cancelled!");
      router.replace("/bookings");
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["all-rides"] });
    },
    onError: (error) => toast.error(error.message),
  });

  if (query.isPending || user.isPending) return <Notice text="Loading ride…" />;
  if (query.isError) return <Notice text={query.error.message} />;

  const data: ride | undefined = query.data;
  if (!data) return <Notice text="Ride not found." />;

  const me = user.data?.user._id;
  const passengers = data.passengers as unknown as Person[];
  const isCreator = Boolean(me) && idOf(data.creator as Person) === me;
  const hasBooked = passengers.some((p) => idOf(p) === me);

  if (!isCreator && !hasBooked) {
    return <Notice text="Book this ride to see its details and chat." />;
  }

  const total = data.availableSeats + passengers.length;
  const creatorName = isCreator
    ? "You"
    : typeof data.creator === "string"
      ? "Ride creator"
      : data.creator.name;
  const riders = [
    { id: idOf(data.creator), name: creatorName, note: "Created the ride" },
    ...passengers.map((p, i) => ({
      id: idOf(p),
      name:
        idOf(p) === me
          ? "You"
          : typeof p === "string"
            ? `Rider ${i + 1}`
            : (p.name ?? `Rider ${i + 1}`),
      note: "Seat booked",
    })),
  ];

  return (
    <main className="relative z-10 flex h-dvh min-h-0 w-full flex-col gap-3 px-3 pt-22 pb-3 lg:grid lg:grid-cols-[minmax(0,40fr)_minmax(0,60fr)] lg:grid-rows-[minmax(0,1fr)] lg:gap-4 lg:px-6 lg:pt-24 lg:pb-5">
      <nav
        aria-label="Ride views"
        className="grid shrink-0 grid-cols-3 rounded-2xl border border-border bg-card p-1 lg:hidden"
      >
        {[
          { label: "Overview", Icon: LayoutList },
          { label: "Map", Icon: MapIcon },
          { label: "Chat", Icon: MessageCircle },
        ].map(({ label, Icon }) => (
          <button
            type="button"
            key={label}
            aria-pressed={tab === label}
            onClick={() => {
              setTab(label);
              if (label === "Chat") setUnread(0);
            }}
            className="flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-sm font-medium text-muted-foreground aria-pressed:bg-ride-accent/10 aria-pressed:text-ride-accent"
          >
            <Icon className="size-4" />
            {label}
            {label === "Chat" && unread > 0 && (
              <span className="rounded-full bg-ride-accent px-1.5 text-xs text-ride-accent-foreground">
                {unread}
              </span>
            )}
          </button>
        ))}
      </nav>
      <section
        className={`${tab === "Chat" ? "hidden" : "flex"} min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-3xl border border-border bg-card lg:flex`}
      >
        <header className="flex shrink-0 items-center gap-2 px-4 py-3">
          <Button
            size="icon"
            variant="ghost"
            aria-label="Go back"
            onClick={() => router.back()}
          >
            <ArrowLeft />
          </Button>
          <h1 className="font-heading2 text-xl font-semibold">Ride details</h1>
          <span
            className={`ml-auto rounded-full bg-ride-accent/10 px-3 py-1 text-xs font-medium text-ride-accent capitalize ${data.status === "active" ? "lg:bg-emerald-500/15 lg:text-emerald-700 lg:before:mr-1.5 lg:before:inline-block lg:before:size-1.5 lg:before:rounded-full lg:before:bg-emerald-500 dark:lg:text-emerald-300" : ""}`}
          >
            {data.status}
          </span>
        </header>
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pb-4 lg:px-5 lg:pb-3 lg:[scrollbar-width:thin]">
          <RideMap
            key={JSON.stringify([data.from, data.destination])}
            from={data.from}
            destination={data.destination}
            expanded={tab === "Map"}
            details
            passenger={!isCreator}
          />
          <RideSummary data={data} />
          <div className="relative grid shrink-0 gap-3 py-1 lg:hidden">
            <div className="absolute top-5 bottom-6 left-3 border-l border-dashed border-ride-accent/50" />
            {[data.from, data.destination].map((place, i) => (
              <div
                key={i ? "destination" : "pickup"}
                className="flex items-start gap-3"
              >
                <span className="relative mt-1 grid size-6 shrink-0 place-items-center rounded-full bg-linear-to-br from-ride-gradient-via to-ride-gradient-to text-xs font-semibold text-ride-accent-foreground">
                  {i ? "B" : "A"}
                </span>
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">
                    {i ? "Destination" : "Pickup"}
                  </p>
                  <p className="font-medium wrap-anywhere">
                    {rideLabel(place)}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <div
            className={`${tab === "Map" ? "hidden" : "grid"} shrink-0 gap-4 lg:hidden`}
          >
            <div className="grid grid-cols-2 gap-2">
              <Fact
                label="Date"
                value={new Date(data.date).toLocaleDateString("en-IN", {
                  weekday: "short",
                  day: "2-digit",
                  month: "short",
                  timeZone: "UTC",
                })}
              />
              <Fact label="Departure" value={data.time} />
              <Fact label="Price per seat" value={`₹${data.price}`} />
              <Fact label="Seats left" value={String(data.availableSeats)} />
            </div>

            <div>
              <p className="mb-2 text-xs text-muted-foreground">
                {passengers.length}/{total} filled
              </p>
              <Progress
                aria-label="Seats filled"
                value={total ? (passengers.length / total) * 100 : 0}
                className="h-1"
              />
            </div>

            <details open className="group">
              <summary className="mb-3 flex cursor-pointer list-none items-center justify-between font-semibold">
                Riders ({riders.length}){" "}
                <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
              </summary>
              <ul className="space-y-3">
                {riders.map((r, i) => (
                  <li
                    key={i === 0 ? "creator" : idOf(passengers[i - 1])}
                    className="flex items-center gap-3 text-sm"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-linear-to-br from-ride-gradient-from to-ride-gradient-to font-semibold text-ride-accent-foreground">
                      {r.name?.charAt(0)}
                    </span>
                    {r.name}
                    <span className="ml-auto text-xs text-muted-foreground">
                      {r.note}
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </div>
        </div>
        <div
          className={`${tab === "Map" ? "hidden" : "flex"} shrink-0 gap-3 border-t border-border p-4 lg:flex lg:flex-col lg:gap-1 lg:border-0 lg:px-5 lg:pt-0 lg:pb-3`}
        >
          {isCreator ? (
            <Dialog open={editing} onOpenChange={setEditing}>
              <DialogTrigger asChild>
                <Button
                  className="flex-1 lg:h-10 lg:flex-none lg:rounded-xl lg:bg-linear-to-r lg:from-ride-gradient-via lg:to-ride-gradient-to lg:text-ride-accent-foreground lg:hover:brightness-110"
                  disabled={data.status !== "active"}
                >
                  Edit ride
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                  <DialogTitle>Update your ride</DialogTitle>
                </DialogHeader>
                <CreateRideForm
                  ride={data}
                  onSuccess={() => {
                    setEditing(false);
                    queryClient.invalidateQueries({
                      queryKey: ["ride", rideId],
                    });
                  }}
                />
              </DialogContent>
            </Dialog>
          ) : (
            <Button
              asChild
              className="hidden lg:flex lg:h-10 lg:rounded-xl lg:bg-linear-to-r lg:from-ride-gradient-via lg:to-ride-gradient-to lg:text-ride-accent-foreground"
            >
              <a
                href={directionsUrl(data.from, data.destination)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Open in Google Maps ↗
              </a>
            </Button>
          )}
          <Button
            variant="destructive"
            className="flex-1 lg:h-8 lg:flex-none lg:bg-transparent lg:text-destructive lg:hover:bg-destructive/10 dark:lg:bg-transparent"
            disabled={
              data.status !== "active" ||
              (isCreator
                ? cancelRide.isPending
                : !booking || cancelBooking.isPending)
            }
            onClick={() => {
              if (window.matchMedia("(min-width:64rem)").matches)
                setConfirming(true);
              else if (isCreator) cancelRide.mutate();
              else if (booking) cancelBooking.mutate(booking._id);
            }}
          >
            {isCreator
              ? "Cancel ride"
              : cancelBooking.isPending
                ? "Cancelling..."
                : "Cancel booking"}
          </Button>
          <Dialog open={confirming} onOpenChange={setConfirming}>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>
                  {isCreator ? "Cancel this ride?" : "Cancel your booking?"}
                </DialogTitle>
                <DialogDescription>
                  {isCreator
                    ? "This will cancel the ride for everyone, including all confirmed bookings."
                    : "Your seat will become available to other passengers and you’ll leave the ride chat."}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">
                    {isCreator ? "Keep ride" : "Keep booking"}
                  </Button>
                </DialogClose>
                <Button
                  variant="destructive"
                  onClick={() => {
                    setConfirming(false);
                    if (isCreator) cancelRide.mutate();
                    else if (booking) cancelBooking.mutate(booking._id);
                  }}
                >
                  {isCreator ? "Cancel ride" : "Cancel booking"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </section>
      <div
        className={`${tab === "Chat" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 rounded-3xl border border-border bg-card overflow-hidden lg:flex`}
      >
        <RideRiders riders={riders} />
        <ChatConnectionStatus
          rideId={rideId}
          heading={`Group chat · ${riders.length}`}
          routeLabel={`${shortPlace(data.from)} → ${shortPlace(data.destination)}`}
          onIncoming={(senderId) => {
            if (senderId === me) return;
            if (tab !== "Chat" && window.matchMedia("(width < 64rem)").matches)
              setUnread((n) => n + 1);
          }}
        />
      </div>
    </main>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-border bg-muted/40 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium">{value}</p>
    </div>
  );
}

function Notice({ text }: { text: string }) {
  return <p className="px-6 pt-32 text-center text-muted-foreground">{text}</p>;
}
