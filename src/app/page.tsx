import PortYieldApp from "@/components/PortYieldApp";
import { getStore } from "@/lib/portyield-engine";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialStore = getStore();
  return <PortYieldApp initialStore={initialStore} />;
}
