import { HIGHER_SELF_INTENSIVE_EVENT_ID, HIGHER_SELF_INTENSIVE_TITLE } from "@wisdom/utils";
import GuestPayFirstButton from "../guest/GuestPayFirstButton";

export const HIGHER_SELF_GUEST_NOTE = "No account needed. We'll email your confirmation and Zoom link.";

export default function HigherSelfIntensiveRegisterButton({
  className,
  label,
  priceLabel,
  defaultOpen = false,
}: {
  className: string;
  label: string;
  priceLabel: string;
  defaultOpen?: boolean;
}) {
  return (
    <GuestPayFirstButton
      visibleWhenSignedIn
      defaultOpen={defaultOpen}
      label={label}
      className={className}
      endpoint="/guest/webinar-checkout"
      extraBody={{ eventId: HIGHER_SELF_INTENSIVE_EVENT_ID }}
      itemLabel={`${HIGHER_SELF_INTENSIVE_TITLE} · ${priceLabel}`}
    />
  );
}
