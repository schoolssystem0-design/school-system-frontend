import { Loader2 } from "lucide-react";

/** Inside a button that is saving; stays still for people who asked for less motion. */
export function Spinner() {
  return <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden />;
}
