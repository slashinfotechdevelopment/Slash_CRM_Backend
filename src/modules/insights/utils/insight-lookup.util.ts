import { BadRequestException } from '@nestjs/common';
import { object, requiredText } from '../../settings/utils/settings-input.util';
import type { LookupWindow } from '../repositories/filter-options.repository';

export function lookupQuery(input: unknown, dashboard = false) {
  const { search, page, selected, filter, ...query } = object(input, [
    'search', 'page', 'selected', 'filter', 'training', 'period', 'from', 'to', ...(dashboard ? ['department'] : []),
  ]);
  if (search !== undefined && (typeof search !== 'string' || search.length > 100))
    throw new BadRequestException('Invalid filter search.');
  const pageNumber = page === undefined ? 1 : Number(page);
  if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 125)
    throw new BadRequestException('Invalid filter page.');
  const window: LookupWindow = { search: typeof search === 'string' ? search.trim() || undefined : undefined,
    skip: (pageNumber - 1) * 80, take: 80 };
  return { selected: selected === undefined ? undefined : requiredText(selected, 'selected filter', 60, /^[._a-zA-Z0-9-]+$/), filter, query, window };
}
