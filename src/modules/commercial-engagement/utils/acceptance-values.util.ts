import { bad, choice, object, requiredText, nullableText, idText } from '../../settings/utils/settings-input.util';
import { hash } from '../../commercial-documents/services/issued-documents.service';

export function records(value: unknown): string {
  if (Array.isArray(value)) return '[' + value.map(records).join(',') + ']';
  if (value && typeof value === 'object') {
    const row = value as Record<string, unknown>;
    return '{' + Object.keys(row).filter(key => row[key] !== undefined).sort()
      .map(key => JSON.stringify(key) + ':' + records(row[key])).join(',') + '}';
  }
  return JSON.stringify(value) ?? 'null';
}

export const channels = ['EMAIL', 'PHONE', 'IN_PERSON', 'SIGNED_DOCUMENT', 'OTHER'] as const;
export function confirmation(value: unknown, manual: boolean) {
  const input = object(value, ['token', 'optionalKeys', 'configurationHash', 'idempotencyKey', 'name',
    'designation', 'termsAgree', 'amountAgree', 'paymentAgree', ...(manual ? ['channel', 'confirmedAt', 'notes', 'evidenceIds'] : [])]);
  if (input.termsAgree !== true || input.amountAgree !== true || input.paymentAgree !== true) bad('explicit commercial confirmations');
  const configurationHash = requiredText(input.configurationHash, 'confirmed configuration hash', 64, /^[a-f0-9]{64}$/);
  const key = requiredText(input.idempotencyKey, 'idempotency key', 80, /^[A-Za-z0-9_-]{16,80}$/);
  const customerName = requiredText(input.name, 'customer name', 150);
  const designation = nullableText(input.designation, 'designation or relationship', 120) ?? null;
  const channel = manual ? choice(input.channel, channels, 'confirmation channel') : 'PUBLIC_LINK';
  const notes = manual ? requiredText(input.notes, 'supporting notes', 2000) : null;
  const timestamp = manual ? requiredText(input.confirmedAt, 'customer confirmation timestamp', 35,
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/) : null;
  if (manual && input.evidenceIds !== undefined) {
    if (!Array.isArray(input.evidenceIds) || input.evidenceIds.length > 6) bad('evidence attachments');
    input.evidenceIds.map(idText);
  }
  const confirmedAt = timestamp ? new Date(timestamp) : new Date();
  if (!Number.isFinite(confirmedAt.getTime()) || confirmedAt > new Date()) bad('customer confirmation timestamp');
  if (timestamp && confirmedAt.toISOString() !== (timestamp.includes('.') ? timestamp : timestamp.replace('Z', '.000Z')))
    bad('customer confirmation timestamp');
  return { input, keyHash: hash(key), configurationHash, customerName, designation, channel, notes, confirmedAt };
}
