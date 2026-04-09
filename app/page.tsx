// The root page simply mounts the main client component.
// Keeping the page server-side and delegating interactivity to a
// client component is idiomatic Next.js App Router style.

import TripApp from "@/components/TripApp";

export default function Home() {
  return <TripApp />;
}
