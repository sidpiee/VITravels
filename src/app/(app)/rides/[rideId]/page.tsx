import RideDetails from "@/components/ride/ride-details";

export default async function RidePage({
  params,
}: {
  params: Promise<{ rideId: string }>;
}) {
  const { rideId } = await params;
  return <RideDetails rideId={rideId} />;
}
