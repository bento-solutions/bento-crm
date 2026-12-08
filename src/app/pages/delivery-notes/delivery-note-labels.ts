import type { DeliveryNoteStatus } from '../../services/domains/delivery-notes.service';

/** The status chip's tone, used as `<span class="chip" [class]="deliveryNoteBadge(n.status)">` (same cases as bento-crm's badge). */
export function deliveryNoteBadge(s: DeliveryNoteStatus | string | null | undefined): string {
  switch (s) {
    case 'DELIVERED': return 'chip-axis';
    case 'INVOICED': return 'chip-pos';
    case 'CANCELLED': return 'chip-neutral';
    default: return 'chip-neutral text-conf-mid';
  }
}

export function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Saves a blob under a file name. */
export function saveBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
