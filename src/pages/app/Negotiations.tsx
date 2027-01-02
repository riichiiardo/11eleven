import { Link } from "react-router";
import { CycleBoard } from "@/components/eleven/CycleBoard";

export default function Negotiations() {
  return <main className="mx-auto max-w-5xl space-y-4">
    <h1 className="display text-2xl">Negociaciones</h1>
    <Link to="/dashboard/mercado" className="inline-flex min-h-11 items-center font-medium text-primary underline">Explorar mercado</Link>
    <CycleBoard mode="offers"/>
  </main>;
}
