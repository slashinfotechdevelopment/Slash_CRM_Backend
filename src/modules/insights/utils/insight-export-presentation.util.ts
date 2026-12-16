import { notificationEventLabel, notificationModuleLabel } from '../../notifications/utils/notification-wording.util';

const internalColumn = /^(?:id|(?:record|source|entity|user|recipient|permission|session|document)[ _.-]?id|storage path|raw json)$/i;
const internalReference = /^(?:c[a-z0-9]{20,30}|[0-9a-f]{24,64}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|\/?api\/\S+|[a-z]:[\\/].*)$/i;
const statusFields = /^(?:status|state|type|kind|outcome|source|channel|method|entry type)$/i;
export const visibleExportColumn = (field: string) => !internalColumn.test(field.trim());

export function insightExportValue(key: string, header: string, value: string, type: unknown) {
  if (!value) return value;
  if (header === 'Enrollment' || header === 'Payment' && key === 'payment-advances')
    return 'No business reference';
  if (header === 'Record' && (type === 'Work Log' || type === 'Stipend' || type === 'Disbursement' ||
      key === 'training-work' || key === 'project-risks' && internalReference.test(value))) return 'No business reference';
  if (/^(Record|Reference)$/i.test(header) && internalReference.test(value)) return 'Reference unavailable';
  if (key === 'notifications' && header === 'Event type') return notificationEventLabel(value);
  if (key === 'notifications' && header === 'Module') return notificationModuleLabel(value);
  if (statusFields.test(header) && /^[A-Z][A-Z_ ]+$/.test(value) && !['GST', 'PDF', 'CSV', 'INR', 'UPI'].includes(value)) {
    const label = value.toLowerCase().replaceAll('_', ' ');
    return label[0].toUpperCase() + label.slice(1);
  }
  return value;
}
