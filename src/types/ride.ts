export type RidePlace =
  | string
  | {
      placeId: string;
      label: string;
      coordinatesExpireAt?: string;
      location?: { type: "Point"; coordinates: [number, number] };
    };

export function rideLabel(place: RidePlace) {
  return typeof place === "string" ? place : place.label;
}

export type ride = {
  startKm?: number;
  endKm?: number;
  _id: string;
  availableSeats: number;
  from: RidePlace;
  destination: RidePlace;
  price: number;
  status: "active" | "completed" | "cancelled";
  creator:
    | string
    | {
        _id: string;
        name: string;
      };
  time: string;
  date: string;
  passengers: string[];
};
