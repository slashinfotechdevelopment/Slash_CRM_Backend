import { BadRequestException } from '@nestjs/common';
import type { FilterKey, Filters, Section, WidgetDefinition } from '../types/insight-contract.types';

const filterNames: Record<FilterKey, string> = {
  employee: 'Employee', department: 'Department', client: 'Client', serviceType: 'Service Type',
  serviceCategory: 'Service Category', offering: 'Service or Training', plan: 'Plan', project: 'Project',
  batch: 'Training Batch', leadSource: 'Lead Source', status: 'Status', module: 'Module', channel: 'Notification Method',
  eventType: 'Event Type', method: 'Payment Method', supportCategory: 'Ticket Category', priority: 'Priority',
  agingBucket: 'Overdue Range', part: 'Contributing Records',
};

export const personalFilter = (key: FilterKey) => key === 'employee' || key === 'department';
export function dashboardFilterKeys(section: Section, source: string, keys: FilterKey[]) {
  return keys.filter(key => (section !== 'my-work' || !personalFilter(key)) &&
    (key !== 'part' || !['attendance', 'deals'].includes(source)));
}

export function dashboardWidgets(widgets: (WidgetDefinition & { visible: boolean })[], section: Section, training?: 'courses' | 'internships') {
  return widgets.filter(widget => widget.visible && widget.section === section &&
    (training !== 'courses' || widget.measure !== 'internship') && (training !== 'internships' || widget.measure !== 'course'));
}

export function unsupportedDashboardFilter(key: FilterKey, section: Section) {
  if (section === 'my-work' && personalFilter(key))
    return new BadRequestException('My Work shows your own records. Use a team dashboard to filter by employee or department.');
  return new BadRequestException('The ' + filterNames[key] + ' filter does not apply to this dashboard section.');
}

export const unavailableDashboardFilter = (key: FilterKey) =>
  new BadRequestException('The selected ' + filterNames[key] + ' is unavailable. Choose another option or clear the filter.');

export function unusedFilterNote(selected: Filters, applied: Filters) {
  const unused = Object.keys(selected).filter(key => !(key in applied)).map(key => filterNames[key as FilterKey]);
  return unused.length ? unused.join(', ') + (unused.length === 1 ? ' does' : ' do') + ' not apply to this widget.' : undefined;
}
