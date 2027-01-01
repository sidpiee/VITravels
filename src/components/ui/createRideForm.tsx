"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { format, startOfDay } from "date-fns";
import {
  CalendarDays,
  Clock4,
  IndianRupee,
  MapPinHouse,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import * as z from "zod";
import { PlaceAutocomplete } from "@/components/ride/place-autocomplete";
import { RideMap } from "@/components/ride/ride-map";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import type { RidePlace, ride } from "@/types/ride";

import { Calendar } from "./calendar";

const timePattern = /^([01]\d|2[0-3]):([0-5]\d)$/;
const locationField = (message: string, original: RidePlace) =>
  z.custom<RidePlace>((value) => {
    if (typeof value === "string")
      return value.length > 0 && value === original;
    const place = value as Partial<Exclude<RidePlace, string>> | null;
    return Boolean(
      place?.placeId &&
        place.label &&
        (place.location?.coordinates.length === 2 ||
          (typeof original !== "string" &&
            original.placeId === place.placeId &&
            !original.location)),
    );
  }, message);

function changedPlace(next: RidePlace, previous: RidePlace) {
  return (
    placeKey(next) !== placeKey(previous) ||
    (typeof next !== "string" &&
      typeof previous !== "string" &&
      next.coordinatesExpireAt !== previous.coordinatesExpireAt)
  );
}

function placeKey(value: RidePlace) {
  return typeof value === "string" ? value : value.placeId;
}

const formSchema = (editing: boolean, from: RidePlace, to: RidePlace) =>
  z
    .object({
      from: locationField("Select a starting location from the list.", from),
      to: locationField("Select a destination from the list.", to),
      availableSeats: z
        .number({ error: "Enter the number of available seats." })
        .min(
          editing ? 0 : 1,
          editing
            ? "Seats cannot be negative."
            : "At least 1 seat is required.",
        )
        .max(8, "A maximum of 8 seats is allowed.")
        .refine(Number.isInteger, "Seats must be a whole number."),
      rideDate: z.date({ error: "Select a ride date." }),
      rideTime: z
        .string()
        .regex(timePattern, "Use 24-hour time in HH:mm format.")
        .refine(
          (value) =>
            !timePattern.test(value) || Number(value.slice(3)) % 15 === 0,
          "Choose a time in 15-minute intervals.",
        ),
      price: z
        .number({ error: "Enter a price." })
        .min(1, "Price cannot be negative.")
        .refine(Number.isInteger, "Price must be a whole number."),
    })
    .refine((values) => placeKey(values.from) !== placeKey(values.to), {
      path: ["to"],
      message: "Starting location and destination must be different.",
    });

type FormValues = z.infer<ReturnType<typeof formSchema>>;
type CreateRidePayload = {
  from: RidePlace;
  destination: RidePlace;
  date: string;
  time: string;
  availableSeats: number;
  price: number;
};

type RidePatch = Partial<CreateRidePayload> & {
  expectedAvailableSeats?: number;
};

function formatTimeInput(value: string) {
  const digits = value.replace(/\D/g, "").slice(0, 4);

  if (digits.length <= 2) {
    return digits;
  }

  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}
type CreateRideFormProps = {
  ride?: ride;
  onSuccess: () => void;
};
export function CreateRideForm({ ride, onSuccess }: CreateRideFormProps) {
  const queryClient = useQueryClient();
  const isEditing = Boolean(ride?._id);
  // Keep the original snapshot even when a background refetch updates the ride.
  const [initialValues] = useState(() => ({
    from: ride?.from ?? "",
    to: ride?.destination ?? "",
    availableSeats: ride?.availableSeats,
    rideDate: ride?.date ? new Date(ride.date) : undefined,
    rideTime: ride?.time ?? "",
    price: ride?.price,
  }));
  const [resetId, setResetId] = useState(0);
  const form = useForm<FormValues>({
    resolver: zodResolver(
      formSchema(isEditing, initialValues.from, initialValues.to),
    ),
    defaultValues: initialValues,
  });
  const [origin, destination] = useWatch({
    control: form.control,
    name: ["from", "to"],
  });
  const createRideMutation = useMutation({
    mutationFn: async (ride: CreateRidePayload) => {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_BACKEND_API}/api/rides/ride`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(ride),
        },
      );
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["my-rides"],
      });
      queryClient.invalidateQueries({ queryKey: ["all-rides"] });
      toast.message("ride created successfully!");
      onSuccess?.();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });
  const updateRideMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: string; payload: RidePatch }) => {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_BACKEND_API}/api/rides/rides/${id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          credentials: "include",
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const error = await res.json();
        throw new Error(error.message);
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["my-rides"],
      });
      queryClient.invalidateQueries({ queryKey: ["all-rides"] });
      toast.message("ride updated successfully!");
      onSuccess?.();
    },
    onError: (err) => {
      toast.error(err.message);
    },
  });
  function onSubmit(data: FormValues) {
    const payload: CreateRidePayload = {
      from: data.from,
      destination: data.to,
      date: format(data.rideDate, "yyyy-MM-dd"),
      time: data.rideTime,
      availableSeats: data.availableSeats,
      price: data.price,
    };

    if (isEditing && ride) {
      const patch: RidePatch = {};
      if (changedPlace(payload.from, initialValues.from))
        patch.from = payload.from;
      if (changedPlace(payload.destination, initialValues.to))
        patch.destination = payload.destination;
      if (payload.time !== initialValues.rideTime) patch.time = payload.time;
      if (
        !initialValues.rideDate ||
        payload.date !== format(initialValues.rideDate, "yyyy-MM-dd")
      ) {
        patch.date = payload.date;
      }
      if (payload.price !== initialValues.price) patch.price = payload.price;
      if (payload.availableSeats !== initialValues.availableSeats) {
        patch.availableSeats = payload.availableSeats;
        patch.expectedAvailableSeats = initialValues.availableSeats;
      }
      if (Object.keys(patch).length === 0) {
        onSuccess();
        return;
      }
      updateRideMutation.mutate({ id: ride._id, payload: patch });
      return;
    }

    createRideMutation.mutate(payload);
  }

  return (
    <Card className="w-full border-0 bg-transparent shadow-none ring-0">
      <CardContent className="p-0">
        <form
          id="create-ride-form"
          onSubmit={form.handleSubmit(onSubmit)}
          className="w-full"
        >
          <FieldGroup className="gap-5">
            <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
              <MapPinHouse className="size-8" aria-hidden="true" />
              <div className="grid min-w-0 gap-4 sm:grid-cols-2">
                {(["from", "to"] as const).map((name) => (
                  <Controller
                    key={name + resetId}
                    name={name}
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field
                        className="min-w-0"
                        data-invalid={fieldState.invalid}
                      >
                        <PlaceAutocomplete
                          label={name === "from" ? "Pickup" : "Destination"}
                          value={field.value}
                          onChange={field.onChange}
                        />
                        {fieldState.invalid && (
                          <FieldError errors={[fieldState.error]} />
                        )}
                      </Field>
                    )}
                  />
                ))}
              </div>
            </div>
            {origin &&
              destination &&
              typeof origin !== "string" &&
              typeof destination !== "string" &&
              origin.placeId !== destination.placeId && (
                <details className="space-y-2">
                  <summary className="cursor-pointer text-sm font-medium text-ride-accent">
                    Preview driving route
                  </summary>
                  <RideMap from={origin} destination={destination} />
                </details>
              )}
            <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
              <UserRound className="size-7" aria-hidden="true" />
              <Controller
                name="availableSeats"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    data-invalid={fieldState.invalid}
                    className="w-full max-w-sm"
                  >
                    <FieldLabel htmlFor="create-ride-seats">
                      Available seats
                    </FieldLabel>
                    <Input
                      id="create-ride-seats"
                      type="number"
                      min={isEditing ? 0 : 1}
                      max={8}
                      step={1}
                      inputMode="numeric"
                      value={field.value ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        field.onChange(
                          value === "" ? undefined : Number(value),
                        );
                      }}
                      onBlur={field.onBlur}
                      name={field.name}
                      ref={field.ref}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
            </div>

            <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
              <IndianRupee className="size-7" aria-hidden="true" />
              <Controller
                name="price"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    data-invalid={fieldState.invalid}
                    className="w-full max-w-sm"
                  >
                    <FieldLabel htmlFor="create-ride-price">
                      Price per seat
                    </FieldLabel>
                    <Input
                      id="create-ride-price"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={field.value ?? ""}
                      onChange={(event) => {
                        const value = event.target.value;
                        field.onChange(
                          value === "" ? undefined : Number(value),
                        );
                      }}
                      onBlur={field.onBlur}
                      name={field.name}
                      ref={field.ref}
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
            </div>
            <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
              <Clock4 className="size-7" aria-hidden="true" />
              <Controller
                name="rideTime"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    data-invalid={fieldState.invalid}
                    className="w-full max-w-sm"
                  >
                    <FieldLabel htmlFor="create-ride-time">
                      Ride time (24-hour)
                    </FieldLabel>
                    <Input
                      {...field}
                      id="create-ride-time"
                      type="text"
                      inputMode="numeric"
                      placeholder="HH:mm"
                      maxLength={5}
                      pattern="[0-9]{2}:[0-9]{2}"
                      autoComplete="off"
                      onChange={(event) =>
                        field.onChange(formatTimeInput(event.target.value))
                      }
                      aria-invalid={fieldState.invalid}
                    />
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
            </div>
            <div className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-4">
              <CalendarDays className="size-7" aria-hidden="true" />
              <Controller
                name="rideDate"
                control={form.control}
                render={({ field, fieldState }) => (
                  <Field
                    data-invalid={fieldState.invalid}
                    className="w-full max-w-sm"
                  >
                    <FieldLabel htmlFor="create-ride-date">
                      Ride date
                    </FieldLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <Button
                          id="create-ride-date"
                          type="button"
                          variant="outline"
                          aria-invalid={fieldState.invalid}
                          className="w-full justify-start text-left font-normal"
                        >
                          {field.value
                            ? field.value.toLocaleDateString()
                            : "Select a date"}
                        </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0" align="start">
                        <Calendar
                          mode="single"
                          selected={field.value}
                          onSelect={field.onChange}
                          disabled={{ before: startOfDay(new Date()) }}
                        />
                      </PopoverContent>
                    </Popover>
                    {fieldState.invalid && (
                      <FieldError errors={[fieldState.error]} />
                    )}
                  </Field>
                )}
              />
            </div>
          </FieldGroup>
        </form>
      </CardContent>
      <CardFooter className="justify-end gap-3 px-0 pt-6">
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            form.reset(initialValues);
            setResetId((id) => id + 1);
          }}
        >
          Reset
        </Button>
        <Button type="submit" form="create-ride-form">
          {isEditing ? "Update ride" : "Create ride"}
        </Button>
      </CardFooter>
    </Card>
  );
}
