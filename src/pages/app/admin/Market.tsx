import { MarketTools } from "@/components/eleven/CycleBoard";
import type { AdminOverviewView } from "@/domain/appTypes";

export function MarketPanel(_props: { overview: AdminOverviewView; isPrincipal: boolean }) {
 return <section aria-label={"Mercado · "+_props.overview.tournament?.name}><MarketTools /></section>;
}
