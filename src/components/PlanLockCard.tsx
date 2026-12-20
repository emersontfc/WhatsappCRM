import { Link } from "react-router-dom";
import { ArrowRight, Lock } from "lucide-react";

interface PlanLockCardProps {
  featureName: string;
  requiredPlanName: string;
  currentPlanName?: string;
  description?: string;
}

export default function PlanLockCard({
  featureName,
  requiredPlanName,
  currentPlanName = "Gratuito",
  description,
}: PlanLockCardProps) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center rounded-2xl border border-slate-200 bg-white px-6 py-10 text-center shadow-sm">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-600 ring-1 ring-amber-200">
        <Lock className="h-6 w-6" />
      </div>

      <span className="mt-4 inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
        Plano atual: {currentPlanName}
      </span>

      <h2 className="mt-3 text-xl font-bold text-slate-900">{featureName}</h2>

      <p className="mt-2 text-sm font-medium text-slate-800">
        Este recurso está disponível a partir do plano {requiredPlanName}.
      </p>

      {description && (
        <p className="mt-2 max-w-md text-sm text-slate-500">{description}</p>
      )}

      <Link
        to="/plans"
        className="mt-6 inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700"
      >
        <span>Ver planos e fazer upgrade</span>
        <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
