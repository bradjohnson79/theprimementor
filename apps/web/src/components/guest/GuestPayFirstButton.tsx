import { useState } from "react";
import { useAuth } from "@clerk/react";
import GuestCheckoutModal from "./GuestCheckoutModal";

function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/**
 * "Continue as guest" for pay-first products (sessions, Divin8 reports, Manifestation Monthly).
 * Collects email + optional name, sends the shopper to Stripe, then the guest thank-you page
 * offers the intake form. Hidden for signed-in visitors, who keep their existing flow.
 */
export default function GuestPayFirstButton({
  endpoint,
  extraBody,
  choices,
  choiceLabel,
  itemLabel,
  className,
  label = "Continue as guest",
  manifestationAddOn,
  visibleWhenSignedIn = false,
  defaultOpen = false,
}: {
  endpoint: string;
  extraBody?: Record<string, unknown>;
  choices?: Array<{ label: string; extraBody: Record<string, unknown> }>;
  choiceLabel?: string;
  itemLabel?: string;
  className?: string;
  label?: string;
  /** Manifestation Monthly only: show the optional $29 first-month add-on choice. */
  manifestationAddOn?: boolean;
  /** Premium sessions use guest checkout as the only purchase path, including for signed-in visitors. */
  visibleWhenSignedIn?: boolean;
  /** Open the guest form immediately, for example after a return link. */
  defaultOpen?: boolean;
}) {
  const { isSignedIn } = useAuth();
  const [open, setOpen] = useState(defaultOpen);
  if (isSignedIn && !visibleWhenSignedIn) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className ?? "inline-flex min-h-11 items-center justify-center rounded-xl border border-white/20 bg-white/5 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"}
      >
        {label}
      </button>
      <GuestCheckoutModal
        open={open}
        onClose={() => setOpen(false)}
        endpoint={endpoint}
        extraBody={{
          timezone: browserTimezone(),
          returnPath: typeof window !== "undefined" ? window.location.pathname : undefined,
          ...extraBody,
        }}
        choices={choices}
        choiceLabel={choiceLabel}
        title="Continue as guest"
        itemLabel={itemLabel}
        manifestationAddOn={manifestationAddOn}
      />
    </>
  );
}
