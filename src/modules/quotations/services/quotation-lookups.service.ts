import { ForbiddenException, Injectable } from '@nestjs/common';
import { active, ClientAccessService, employeeFilter } from '../../clients/services/client-access.service';
import { choice, object, pageNumbers, requiredText } from '../../settings/utils/settings-input.util';
import { type Actor, QuotationAccessService } from './quotation-access.service';
import { id, optionalId } from '../utils/quotation-input.util';
import { quotationPermissions as p } from '../constants/quotation-permissions.constants';
import { QuotationTransactionsService } from './quotation-transactions.service';

const lookupKinds = ['departments', 'employees', 'contacts', 'addresses', 'tax-codes', 'payment-terms', 'defaults'] as const;

@Injectable()
export class QuotationLookupsService {
  constructor(private readonly tx: QuotationTransactionsService, private readonly access: QuotationAccessService,
    private readonly clients: ClientAccessService) {}

  get(actor: Actor, raw: unknown) {
    const body = object(raw, ['kind', 'quoteId', 'clientId', 'departmentId', 'search', 'page', 'limit']);
    const kind = choice(body.kind, lookupKinds, 'quotation lookup');
    const quoteId = optionalId(body.quoteId);
    const search = body.search == null || body.search === '' ? undefined : requiredText(body.search, 'search', 120);
    const { size, skip } = pageNumbers(body.page, body.limit);
    return this.tx.db.$transaction(async tx => {
      const grant = await this.access.grant(tx, actor, quoteId ? p.edit : p.create);
      const quote = quoteId ? await this.access.row(tx, actor, quoteId, p.edit) : null;
      const departments = grant.scopes.includes('ALL') ? active : { ...active, id: { in: grant.departmentIds } };
      switch (kind) {
        case 'defaults': {
          const [finance, document] = await Promise.all([
            tx.organizationFinanceSettings.findUnique({ where: { profileId: 1 }, select: {
              currency: true, advanceMode: true, advanceValue: true, defaultTermsId: true,
            } }),
            tx.organizationDocumentPreference.findUnique({ where: { kind: 'QUOTATION' }, select: {
              validityDays: true, advanceMode: true, advanceValue: true, paymentTermsId: true, terms: true,
            } }),
          ]);
          const documentAdvance = document?.advanceMode === 'INHERIT' ? null : document?.advanceMode;
          return { currency: finance?.currency ?? 'INR', validityDays: document?.validityDays ?? 30,
            advance: { mode: documentAdvance ?? finance?.advanceMode ?? 'NONE',
              value: (documentAdvance == null ? finance?.advanceValue : document?.advanceValue)?.toFixed(2) ?? null },
            defaultTermsId: document?.paymentTermsId ?? finance?.defaultTermsId ?? null, terms: document?.terms ?? null };
        }
        case 'departments': return tx.department.findMany({ where: { ...departments, name: { contains: search } },
          select: { id: true, name: true, code: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size });
        case 'employees': {
          const departmentId = id(body.departmentId ?? quote?.departmentId);
          const allowed = quote?.departmentId === departmentId || await tx.department.findFirst({
            where: { AND: [departments, { id: departmentId }] }, select: { id: true },
          });
          if (!allowed) throw new ForbiddenException('Department lookup is outside your scope.');
          return tx.user.findMany({ where: { ...employeeFilter(departmentId), name: { contains: search } },
            select: { id: true, name: true, userCode: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size });
        }
        case 'contacts':
        case 'addresses': {
          const clientId = id(body.clientId ?? quote?.clientId);
          await this.clients.parent(tx, actor, clientId);
          return kind === 'contacts' ? tx.clientContact.findMany({ where: { clientId, ...active, name: { contains: search } },
            select: { id: true, name: true, isPrimary: true }, orderBy: [{ isPrimary: 'desc' }, { id: 'asc' }], skip, take: size }) :
            tx.clientAddress.findMany({ where: { clientId, ...active, billing: true, label: { contains: search } },
              select: { id: true, label: true, city: true, state: true, defaultBilling: true },
              orderBy: [{ defaultBilling: 'desc' }, { id: 'asc' }], skip, take: size });
        }
        case 'tax-codes': return tx.organizationTaxCode.findMany({
          where: { name: { contains: search }, versions: { some: { status: { in: ['PUBLISHED', 'RETIRED'] } } } },
          select: { id: true, code: true, name: true, classification: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size,
        });
        case 'payment-terms': return tx.paymentTerms.findMany({ where: { status: 'ACTIVE', name: { contains: search } },
          select: { id: true, name: true, dueDays: true }, orderBy: [{ name: 'asc' }, { id: 'asc' }], skip, take: size });
      }
    }, { isolationLevel: 'RepeatableRead' });
  }
}
