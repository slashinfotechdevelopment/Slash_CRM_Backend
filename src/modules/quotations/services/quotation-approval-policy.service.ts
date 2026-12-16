import { ConflictException, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { QuotationApprovalRule, QuotationItem, QuotationRevision } from '../../../generated/prisma/client';
import type { Tx } from '../../settings/services/settings-store.service';
import { type Actor, type Ownership, QuotationAccessService } from './quotation-access.service';
import { D, quotationTotals, type Discount } from '../utils/quotation-calculation.util';
import { type BusinessType } from '../utils/quotation-input.util';
import { sourceType, storedLine } from './quotation-items.service';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';

const list = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];

export interface ApprovalInput {
  currency: string;
  departmentId: string;
  businessTypes: BusinessType[];
  grandTotal: string;
  effectiveDiscount: string;
}

export function ruleMatches(rule: QuotationApprovalRule, input: ApprovalInput) {
  const departments = list(rule.departmentIds), types = list(rule.businessTypes);
  if (!rule.active || (departments.length && !departments.includes(input.departmentId)) ||
      (types.length && !input.businessTypes.some(type => types.includes(type)))) return false;
  const thresholds = [
    ...(rule.amount ? [rule.currency === input.currency && D(input.grandTotal).gte(rule.amount)] : []),
    ...(rule.discount ? [D(input.effectiveDiscount).gte(rule.discount)] : []),
  ];
  return thresholds.length === 0 || (rule.matchMode === 'AND' ? thresholds.every(Boolean) : thresholds.some(Boolean));
}

export function snapshotRule(rule: QuotationApprovalRule) {
  return { id: rule.id, name: rule.name, version: rule.version, priority: rule.priority,
    amount: rule.amount?.toFixed(2) ?? null, currency: rule.currency,
    discount: rule.discount?.toFixed(4) ?? null, mode: rule.matchMode,
    departmentIds: list(rule.departmentIds), businessTypes: list(rule.businessTypes), roleIds: list(rule.roleIds) };
}

@Injectable()
export class QuotationApprovalPolicyService {
  constructor(private readonly access: QuotationAccessService) {}

  async evaluate(tx: Tx, input: ApprovalInput) {
    const rules = await tx.quotationApprovalRule.findMany({ where: { active: true }, orderBy: { priority: 'asc' } });
    return rules.find(rule => ruleMatches(rule, input)) ?? null;
  }

  async coverage(tx: Tx, owner: Ownership, revision: QuotationRevision, items: QuotationItem[],
    overall: Discount | null, selectedOptionalKeys?: readonly string[]) {
    const totals = quotationTotals(items.map(storedLine), overall, selectedOptionalKeys);
    const used = new Set(totals.selected.items.map(item => item.key));
    const input: ApprovalInput = { currency: revision.currency, departmentId: owner.departmentId,
      businessTypes: [...new Set(items.filter(item => used.has(item.key)).map(sourceType))].sort(),
      grandTotal: totals.selected.grandTotal, effectiveDiscount: totals.selected.effectiveDiscount };
    const rule = await this.evaluate(tx, input);
    const metadata = { input: { ...input }, selection: totals.selectedOptionalKeys, totals: totals.selected, rule: rule ? snapshotRule(rule) : null };
    const coverageKey = createHash('sha256').update(JSON.stringify({ revisionId: revision.id,
      commercialVersion: revision.commercialVersion, ...metadata })).digest('hex');
    return { rule, metadata, coverageKey, totals };
  }

  async eligible(tx: Tx, owner: Ownership, rule: QuotationApprovalRule, excluded: string[]) {
    const roleIds = list(rule.roleIds);
    if (!roleIds.length) return [];
    const candidates = await tx.user.findMany({
      where: { id: { notIn: excluded }, status: 'ACTIVE', deletedAt: null, authenticationRetiredAt: null,
        emailVerifiedAt: { not: null }, userType: { code: 'EMPLOYEE', status: 'ACTIVE' },
        employeeProfile: { isNot: null },
        userRoles: { some: { roleId: { in: roleIds }, role: { status: 'ACTIVE', deletedAt: null } } } },
      select: { id: true },
    });
    const eligibility = await Promise.all(candidates.map(async ({ id }) => {
      const actor: Actor = { sub: id, userType: 'EMPLOYEE' };
      return await this.access.allowed(tx, actor, p.decide, owner) && await this.access.allowed(tx, actor, p.view, owner) ? id : null;
    }));
    return eligibility.filter((id): id is string => id !== null);
  }

  async requireEligible(tx: Tx, owner: Ownership, rule: QuotationApprovalRule, excluded: string[]) {
    const eligible = await this.eligible(tx, owner, rule, excluded);
    if (!eligible.length) throw new ConflictException('The matching quotation rule has no eligible independent approver.');
    return eligible;
  }
}
