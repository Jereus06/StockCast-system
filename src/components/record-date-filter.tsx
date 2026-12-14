import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addDays } from "@/lib/dates";
import { validRecordDateRange } from "@/lib/record-filters";

export function RecordDateFilter({
  from,
  to,
  today,
  onChange,
}: {
  from: string;
  to: string;
  today: string;
  onChange: (from: string, to: string) => void;
}) {
  const id = useId();
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Choose record dates">
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(today, today)}>Today</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(addDays(today, -6), today)}>Last 7 days</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange(`${today.slice(0, 7)}-01`, today)}>This month</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange("", "")}>All dates</Button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-from`}>From date</Label>
          <Input id={`${id}-from`} type="date" min="0001-01-01" max={today} value={from} onChange={(event) => onChange(event.target.value, to)} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor={`${id}-to`}>To date</Label>
          <Input id={`${id}-to`} type="date" min="0001-01-01" max={today} value={to} onChange={(event) => onChange(from, event.target.value)} />
        </div>
      </div>
      <p className="text-xs text-muted">Both dates are included. Leave a date blank to keep that end of the range open.</p>
      {!validRecordDateRange(from, to, today) && (
        <p role="alert" className="text-sm text-danger">Choose valid dates on or before today. The start date must be on or before the end date.</p>
      )}
    </div>
  );
}
