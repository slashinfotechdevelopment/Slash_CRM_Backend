import { Injectable, NotFoundException } from '@nestjs/common';
import { SettingsStoreService } from '../../settings/services/settings-store.service';
import { bad, checkVersion, choice, decimal, integer, nullableText, object, optionalBool, requiredText } from '../../settings/utils/settings-input.util';
import type { Actor } from './quotation-access.service';
import { amountLimit } from '../utils/quotation-calculation.util';
import { businessTypes, currencyCode, id } from '../utils/quotation-input.util';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationApprovalPolicyService, snapshotRule } from './quotation-approval-policy.service';

const array = <T>(value: unknown, parse: (item: unknown) => T) => {
  if (!Array.isArray(value) || value.length > 100) bad('rule applicability list');
  const values = value.map(parse);
  if (new Set(values).size !== values.length) bad('duplicate rule applicability');
  return values;
};

@Injectable()
export class QuotationRulesService {
  constructor(private readonly store: SettingsStoreService, private readonly policy: QuotationApprovalPolicyService) {}

  list(actor: Actor) {
    return this.store.read(actor, p.rules, tx => tx.quotationApprovalRule.findMany({ orderBy: { priority: 'asc' } }));
  }

  lookups(actor: Actor) {
    return this.store.read(actor, p.rules, async tx => ({
      roles: await tx.role.findMany({ where: { deletedAt: null, status: 'ACTIVE' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
      departments: await tx.department.findMany({ where: { deletedAt: null, status: 'ACTIVE' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    }));
  }

  save(actor: Actor, raw: unknown, ruleId?: string) {
    const input = object(raw, ['version', 'name', 'description', 'active', 'priority', 'amount', 'currency', 'discount',
      'matchMode', 'departmentIds', 'businessTypes', 'roleIds']);
    return this.store.write(actor, p.rules, async tx => {
      const prior = ruleId ? await tx.quotationApprovalRule.findUnique({ where: { id: ruleId } }) : null;
      if (ruleId && !prior) throw new NotFoundException('Approval rule not found.');
      checkVersion(input.version ?? 0, prior?.version ?? 0);
      const name = requiredText(input.name, 'rule name', 120);
      const active = optionalBool(input.active), priority = integer(input.priority, 'unique priority', 1, 100000);
      const amount = input.amount == null || input.amount === '' ? null : decimal(input.amount, 'amount threshold', 2, amountLimit);
      const discount = input.discount == null || input.discount === '' ? null : decimal(input.discount, 'discount threshold', 4, '100');
      const currency = amount ? currencyCode(input.currency) : null;
      const departmentIds = array(input.departmentIds ?? [], id);
      const types = array(input.businessTypes ?? [], value => choice(value, businessTypes, 'business type'));
      const roleIds = array(input.roleIds ?? [], id);
      if (!roleIds.length) bad('eligible approver roles');
      if (await tx.department.count({ where: { id: { in: departmentIds }, deletedAt: null } }) !== departmentIds.length)
        bad('available rule departments');
      if (await tx.role.count({ where: { id: { in: roleIds }, deletedAt: null } }) !== roleIds.length)
        bad('available approver roles');
      const data = { name, active, priority, amount, discount, currency,
        description: nullableText(input.description, 'rule description', 500) ?? null,
        matchMode: choice(input.matchMode ?? 'AND', ['AND', 'OR'], 'rule matching'),
        departmentIds, businessTypes: types, roleIds, updatedById: actor.sub, version: (prior?.version ?? 0) + 1 };
      const saved = prior ? await tx.quotationApprovalRule.update({ where: { id: prior.id }, data }) :
        await tx.quotationApprovalRule.create({ data });
      await this.store.audit(tx, actor, 'QUOTATION_APPROVAL_RULE', saved.id, prior ? 'UPDATE' : 'CREATE',
        { version: saved.version, priority: saved.priority, active: saved.active });
      return saved;
    });
  }

  preview(actor: Actor, raw: unknown) {
    const input = object(raw, ['currency', 'departmentId', 'businessTypes', 'grandTotal', 'effectiveDiscount']);
    return this.store.read(actor, p.rules, async tx => {
      const rule = await this.policy.evaluate(tx, {
        currency: currencyCode(input.currency), departmentId: id(input.departmentId),
        businessTypes: array(input.businessTypes, value => choice(value, businessTypes, 'business type')),
        grandTotal: decimal(input.grandTotal, 'grand total', 2, amountLimit).toFixed(2),
        effectiveDiscount: decimal(input.effectiveDiscount, 'effective discount', 4, '100').toString(),
      });
      return { rule: rule ? snapshotRule(rule) : null, amountBasis: 'SELECTED_TOTAL_INCLUDING_OUTPUT_TAX' };
    });
  }
}
