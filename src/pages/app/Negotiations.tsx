import { CycleBoard } from "@/components/eleven/CycleBoard";

export default function Negotiations() {
  return <main className="mx-auto max-w-5xl space-y-4">
    <h1 className="display text-2xl">Negociaciones</h1>
    <CycleBoard mode="offers"/>
  </main>;
}
