export function validRecordDateRange(from: string, to: string, today: string): boolean {
  const validDate = (value: string) => {
    if (!value) return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
    const parsed = new Date(`${value}T12:00:00Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value && value <= today;
  };
  return validDate(from) && validDate(to) && (!from || !to || from <= to);
}
