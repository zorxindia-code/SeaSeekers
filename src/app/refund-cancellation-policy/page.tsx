import PolicyPage, { policyMetadata } from "@/components/sections/PolicyPage";

// Read whole, with nothing to stream in: the page is kept ready, and only an editor in preview waits for it
export const instant = false;

export const generateMetadata = () => policyMetadata("refund-cancellation-policy");

export default function Page() {
  return <PolicyPage path="refund-cancellation-policy" />;
}
