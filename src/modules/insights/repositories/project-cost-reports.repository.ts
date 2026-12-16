import { Injectable } from '@nestjs/common';
import { ProjectCostingService } from '../../projects/services/project-costing.service';
import { D } from '../../quotations/utils/quotation-calculation.util';
import { points, type Point, type Report } from '../types/insight-contract.types';
import type { QueryContext, ReportContext } from '../utils/insight-query.util';
import { projects } from './execution-scope.repository';

export const costingCoverage = {
  COMPLETE_COSTING: 'Projects with complete recorded costing', INCOMPLETE_COSTING: 'Projects with incomplete recorded costing',
} as const;

export function coveragePoints(complete: number, incomplete: number): Point[] {
  return [
    { label: costingCoverage.COMPLETE_COSTING, value: complete, filter: { part: 'COMPLETE_COSTING' } },
    { label: costingCoverage.INCOMPLETE_COSTING, value: incomplete, filter: { part: 'INCOMPLETE_COSTING' } },
  ];
}

const money = (label: string, value: string | null | undefined, unit: string): Point => ({ label, value: value ?? null, unit });

@Injectable()
export class ProjectCostReportsRepository {
  constructor(private readonly costing: ProjectCostingService) {}

  async portfolio(c: QueryContext, profit: boolean) {
    return this.costing.portfolioCosts(c.tx, c.actor, await projects(c), profit);
  }

  summary(rows: Awaited<ReturnType<ProjectCostReportsRepository['portfolio']>>, profit: boolean): Point[] {
    const groups = new Map<string, { known: ReturnType<typeof D>; plan: ReturnType<typeof D>; net: ReturnType<typeof D>;
      margin: ReturnType<typeof D>; missingPlan: number; missingMargin: number }>();
    let unknown = 0, incomplete = 0;
    for (const { cost } of rows) {
      const row = groups.get(cost.currency) ?? { known: D(), plan: D(), net: D(), margin: D(), missingPlan: 0, missingMargin: 0 };
      row.known = row.known.plus(cost.knownCosts);
      row.plan = row.plan.plus(cost.plannedCost ?? 0);
      row.net = row.net.plus(cost.revenue ?? 0);
      row.margin = row.margin.plus(cost.profit ?? 0);
      row.missingPlan += cost.plannedCost === null ? 1 : 0;
      row.missingMargin += cost.profit === null ? 1 : 0;
      groups.set(cost.currency, row);
      unknown += cost.unknownCosts;
      if (cost.unknownCosts > 0) incomplete++;
    }
    return [...points({ Projects: rows.length, 'Approved Work Logs with incomplete costs': unknown }),
      ...coveragePoints(rows.length - incomplete, incomplete),
      ...[...groups].flatMap(([unit, row]) => [
        money('Known recorded costs', row.known.toFixed(2), unit),
        money('Planned cost', row.missingPlan ? null : row.plan.toFixed(2), unit),
        ...(profit ? [money('Recorded project margin', row.missingMargin ? null : row.margin.toFixed(2), unit),
          money('Commercial value', row.net.toFixed(2), unit)] : []),
      ])];
  }

  async report(c: ReportContext, profit: boolean): Promise<Report> {
    const portfolio = await this.portfolio(c, profit);
    const rows = portfolio.filter(row => !c.filters.part ||
      c.filters.part === (row.cost.unknownCosts > 0 ? 'INCOMPLETE_COSTING' : 'COMPLETE_COSTING'));
    return { total: rows.length, summary: this.summary(rows, profit).map(({ filter: _filter, ...point }) => point),
      rows: rows.slice(c.skip, c.skip + c.size).map(row => ({
      Project: row.number ?? row.draftReference, Name: row.name, Currency: row.cost.currency, 'Known recorded costs': row.cost.knownCosts, Coverage: row.cost.unknownCosts ? 'Incomplete' : 'Complete',
      'Planned cost': row.cost.plannedCost, 'Incomplete cost entries': row.cost.unknownCosts,
      ...(profit ? { 'Commercial value': row.cost.revenue ?? null, 'Recorded project margin': row.cost.profit } : {}),
    })) };
  }
}
