"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import ChatConnectionStatus from "@/components/chat/chat-connection-status"; // fix path
import { Button } from "@/components/ui/button";
import { CreateRideForm } from "@/components/ui/createRideForm";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { useCurrentUser } from "@/hooks/use-current-user";
import type { ride } from "@/types/ride";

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
  const [editing, setEditing] = useState(false);

  const query = useQuery({
    queryKey: ["ride", rideId],
    // ASSUMED endpoint: change to match your backend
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
    // check this path against your My bookings request URL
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
      router.replace("/my-bookings");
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
    { name: creatorName, note: "Created the ride" },
    ...passengers.map((p, i) => ({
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
    <main className="relative z-10 grid w-full gap-5 px-5 pt-24 pb-5 lg:h-dvh lg:grid-cols-[minmax(0,500px)_1fr]">
      <section className="flex min-h-0 flex-col gap-4 overflow-y-auto rounded-3xl border border-border bg-card p-4">
        <div className="rounded-3xl bg-linear-to-br from-ride-gradient-from via-ride-gradient-via to-ride-gradient-to p-6 text-ride-accent-foreground">
          <p className="text-right text-xs capitalize">{data.status} ride</p>
          <div className="mt-10 flex items-center justify-between gap-3 font-heading2 text-2xl font-semibold">
            <h1>{data.from}</h1>
            <ArrowRight className="size-6 shrink-0" />
            <h1 className="text-right">{data.destination}</h1>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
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
          <Progress value={(passengers.length / total) * 100} className="h-1" />
        </div>

        <h2 className="font-semibold">Riders</h2>
        <ul className="space-y-3">
          {riders.map((r, i) => (
            <li key={i} className="flex items-center gap-3 text-sm">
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

        <div className="mt-auto flex gap-3 pt-3">
          {isCreator ? (
            <>
              <Dialog open={editing} onOpenChange={setEditing}>
                <DialogTrigger asChild>
                  <Button className="flex-1" disabled={data.status !== "active"}>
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
              <Button
                variant="destructive"
                className="flex-1"
                disabled={cancelRide.isPending || data.status !== "active"}
                onClick={() => cancelRide.mutate()}
              >
                Cancel ride
              </Button>
            </>
          ) : (
            <Button
              variant="destructive"
              className="flex-1"
              disabled={!booking || cancelBooking.isPending}
              onClick={() => booking && cancelBooking.mutate(booking._id)}
            >
              {cancelBooking.isPending ? "Cancelling..." : "Cancel booking"}
            </Button>
          )}
        </div>
      </section>

      <div className="flex h-[70dvh] min-h-0 rounded-3xl border border-border bg-card p-4 lg:h-auto">
        <ChatConnectionStatus rideId={rideId} />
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
