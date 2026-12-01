import { Injectable, signal } from '@angular/core';

export interface RecordDetailsField {
  label: string;
  value: string;
  isAmount?: boolean;
  isStatus?: boolean;
}

export interface RecordDetailsPayload {
  title: string;
  subtitle?: string;
  recordTitle: string;
  badgeText?: string;
  refCode?: string;
  moduleTag?: string;
  fields: RecordDetailsField[];
  headers: string[];
  values: string[];
  openedAt: string;
}

@Injectable({
  providedIn: 'root'
})
export class RecordDetailsService {
  readonly modalState = signal<RecordDetailsPayload | null>(null);

  openRecordDetails(input: {
    title: string;
    subtitle?: string;
    recordTitle?: string;
    badgeText?: string;
    refCode?: string;
    moduleTag?: string;
    headers: string[];
    values: string[];
  }): void {
    const cleanHeaders = input.headers.map((h, i) => (h || '').trim() || `Field ${i + 1}`);
    const cleanValues = cleanHeaders.map((_, i) => String(input.values[i] ?? '').trim() || '—');

    const fields: RecordDetailsField[] = cleanHeaders.map((label, idx) => {
      const value = cleanValues[idx];
      const lowerLabel = label.toLowerCase();
      const isStatus =
        value !== '—' &&
        /\b(status|state|result|attendance|verification|health|lock|audit|tier|stage|priority)\b/i.test(lowerLabel);
      const isAmount =
        value !== '—' &&
        !isStatus &&
        (/\b(amount|price|cost|total|fee|salary|tuition|bakaya|balance|due|rate|charge|billed|paid|margin|revenue|budget|target|donation|share|credit|debit|value|pk?r|usd)\b/i.test(lowerLabel) ||
          /^(pkr|rs\.?|usd|\$|€|£|aed|sar)\s*[-+]?[\d,.]+$/i.test(value) ||
          /^[-+]?[\d,.]+\s*(pkr|rs|usd)$/i.test(value));

      return {
        label,
        value,
        isAmount,
        isStatus
      };
    });

    const firstNonEmpty = cleanValues.find((v) => v && v !== '—') || 'Record Details';
    const secondNonEmpty = cleanValues.find((v, i) => i > 0 && v && v !== '—' && v !== firstNonEmpty);
    const statusField = fields.find((f) => f.isStatus && f.value !== '—');
    const refField = fields.find((f) => /\b(id|code|ref|sku|no|number|mr|rx|folio|emp|roll)\b/i.test(f.label) && f.value !== '—');

    const recordTitle = (input.recordTitle || secondNonEmpty || firstNonEmpty || input.title || 'Record Details').trim();
    const rawRef = (input.refCode || refField?.value || firstNonEmpty || 'REC')
      .replace(/\s+/g, '-')
      .replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 18)
      .toUpperCase();

    this.modalState.set({
      title: (input.title || 'Full Record Details').trim(),
      subtitle: input.subtitle?.trim() || 'Official Record Overview',
      recordTitle,
      badgeText: (input.badgeText || statusField?.value || 'VERIFIED RECORD').trim(),
      refCode: rawRef || `REC-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
      moduleTag: (input.moduleTag || input.title || 'SoftCodeSolution').trim(),
      fields,
      headers: cleanHeaders,
      values: cleanValues,
      openedAt: new Date().toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    });
  }

  close(): void {
    if (this.modalState()) {
      this.modalState.set(null);
    }
  }
}
