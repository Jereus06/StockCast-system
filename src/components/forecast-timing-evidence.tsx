import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatForecastDuration } from "@/lib/forecast-timing";
import type { ForecastTiming } from "@/lib/types";

export function ForecastTimingEvidence({ timing }: { timing?: ForecastTiming }) {
  const phases = [
    ["Preparing sales records", timing?.preparationMs],
    ["Learning from past sales", timing?.trainingMs],
    ["Checking forecast results", timing?.validationEvaluationMs],
    ["Saving results", timing?.persistenceMs],
    ["Total working time", timing?.totalProcessingMs],
    ["Waiting to start", timing?.queueWaitMs],
  ] as const;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Time taken to create this forecast</CardTitle>
        <CardDescription>
          {timing?.timingVersion === "disjoint_phases_v1"
            ? "Shows how long each step took. Learning time includes every training attempt. Total working time ends when the results are saved. Waiting to start and saving these timing details are counted separately."
            : "The method used to measure these times was not saved."}{" "}
          A missing time means it was not recorded; it does not mean the step took no time.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          {phases.map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="mt-1 font-mono tabular">{formatForecastDuration(value)}</dd>
            </div>
          ))}
        </dl>
      </CardContent>
    </Card>
  );
}
