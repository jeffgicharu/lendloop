import { Badge } from "@/components/ui/Badge";
import { formatDay } from "@/lib/format";
import type { Availability } from "./types";

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  if (availability.state === "on_loan") {
    return availability.overdue ? (
      <Badge tone="danger" icon={<Dot />}>
        On loan · was due {formatDay(availability.until)}
      </Badge>
    ) : (
      <Badge tone="amber" icon={<Dot />}>
        On loan until {formatDay(availability.until)}
      </Badge>
    );
  }
  return (
    <Badge tone="forest" icon={<Dot />}>
      {availability.nextBookedFrom ? `Available · booked from ${formatDay(availability.nextBookedFrom)}` : "Available now"}
    </Badge>
  );
}

function Dot() {
  return <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />;
}
