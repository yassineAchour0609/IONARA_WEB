// <input type="datetime-local"> works in the admin's own time zone; the API stores UTC.
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}
export const fromLocalInput = (value: string): string | null => value ? new Date(value).toISOString() : null;
