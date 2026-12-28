import type { BudgetView } from "@/domain/appTypes";
import { formatMoney } from "@/domain/rulesEngine";

export function BudgetDetails({ budget }: { budget: BudgetView }) {
  return (
    <details className="min-w-0 rounded-lg border bg-card px-3 text-sm">
      <summary className="cursor-pointer py-3 font-semibold">
        Cómo se calcula mi saldo · {formatMoney(budget.available)} disponibles
      </summary>
      <dl className="grid grid-cols-[1fr_auto] gap-2 pb-2 tabular-nums">
        <dt>Saldo antes de compromisos</dt><dd>{formatMoney(budget.available + budget.committed)}</dd>
        <dt>Dinero comprometido</dt><dd>{formatMoney(budget.committed)}</dd>
        <dt>Disponible para negociar</dt><dd>{formatMoney(budget.available)}</dd>
      </dl>
      <p className="pb-3 text-xs leading-relaxed">
        El disponible ya descuenta el dinero de ofertas enviadas, en negociación, aceptadas y reservadas.
        Al cancelar o rechazar una oferta se libera su importe. Al ejecutarla, el club paga lo acordado.
      </p>
    </details>
  );
}
