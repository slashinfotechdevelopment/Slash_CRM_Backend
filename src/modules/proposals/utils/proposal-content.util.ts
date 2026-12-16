import { bad, choice, object, requiredText } from '../../settings/utils/settings-input.util';

export const outlines = {
  software: ['Introduction', 'Project objectives', 'Scope', 'Deliverables', 'Technical approach', 'Technology stack', 'Timeline', 'Milestones', 'Assumptions', 'Exclusions', 'Terms', 'Conclusion'],
  website: ['Introduction', 'Objectives', 'Site structure', 'Content responsibilities', 'Accessibility', 'Launch milestones', 'Exclusions', 'Terms', 'Conclusion'],
  mobile: ['Introduction', 'Objectives', 'Supported platforms', 'App scope', 'Technical approach', 'Store submission', 'Milestones', 'Terms', 'Conclusion'],
  erp: ['Introduction', 'Business objectives', 'Modules', 'Integration', 'Data migration', 'Training', 'Milestones', 'Assumptions', 'Terms', 'Conclusion'],
  maintenance: ['Introduction', 'Supported systems', 'Maintenance scope', 'Service windows', 'Escalation', 'Exclusions', 'Terms', 'Conclusion'],
  training: ['Introduction', 'Learning objectives', 'Audience', 'Curriculum', 'Delivery approach', 'Schedule', 'Assumptions', 'Terms', 'Conclusion'],
} as const;

export function proposalContent(input: unknown, preset?: unknown) {
  if (input === undefined) {
    const key = choice(preset ?? 'software', Object.keys(outlines) as (keyof typeof outlines)[], 'content template');
    return outlines[key].map(text => ({ type: 'heading', text }));
  }
  if (!Array.isArray(input) || input.length < 1 || input.length > 80 || JSON.stringify(input).length > 100000)
    bad('proposal sections');
  return input.map(value => {
    const row = object(value, ['type', 'text', 'values', 'rows']);
    const type = choice(row.type, ['heading', 'paragraph', 'list', 'table'], 'section type');
    if (type === 'list') {
      if (!Array.isArray(row.values) || !row.values.length || row.values.length > 25) bad('list entries');
      return { type, values: row.values.map(line => requiredText(line, 'list entry', 1000)) };
    }
    if (type === 'table') {
      if (!Array.isArray(row.rows) || row.rows.length < 2 || row.rows.length > 26) bad('table rows');
      const columns = Array.isArray(row.rows[0]) ? row.rows[0].length : 0;
      if (columns < 2 || columns > 8) bad('table columns');
      return { type, rows: row.rows.map(cells => {
        if (!Array.isArray(cells) || cells.length !== columns) bad('table columns');
        return cells.map(cell => requiredText(cell, 'table cell', 500));
      }) };
    }
    return { type, text: requiredText(row.text, 'section text', type === 'heading' ? 180 : 8000) };
  });
}
