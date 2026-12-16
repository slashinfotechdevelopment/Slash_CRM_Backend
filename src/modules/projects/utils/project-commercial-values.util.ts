import { record, string } from '../../commercial-documents/utils/document-projection.util';

export function changeNet(snapshot: unknown) {
  return string(record(record(snapshot).totals).net) || '0';
}
