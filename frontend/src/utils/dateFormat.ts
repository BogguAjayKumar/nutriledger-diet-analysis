/**
 * Format an ISO date string (YYYY-MM-DD or YYYY-MM-DDTHH:mm:ss...) as DD/MM/YYYY.
 */
export function formatDateDMY(iso?: string | null): string {
  if (!iso) return '';
  const datePart = iso.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  const [yyyy, mm, dd] = parts;
  if (!yyyy || !mm || !dd) return iso;
  return `${dd}/${mm}/${yyyy}`;
}

/**
 * Format an ISO date string (YYYY-MM-DD) as DD/MM for compact chart axes.
 */
export function formatDateShortDM(iso?: string | null): string {
  if (!iso) return '';
  const datePart = iso.slice(0, 10);
  const parts = datePart.split('-');
  if (parts.length !== 3) return iso;
  const [, mm, dd] = parts;
  if (!mm || !dd) return iso;
  return `${dd}/${mm}`;
}
