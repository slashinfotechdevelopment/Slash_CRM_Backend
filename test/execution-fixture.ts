import { randomUUID } from 'node:crypto';
import { executionPermissions } from '../src/modules/projects/constants/execution-permissions.constants';
import { previewDay } from '../src/modules/settings/documents/services/document-numbering.service';
import { commercialFixture, consent, publicDocs, tokenOf } from './commercial-document-fixture';
import { item } from './quotation-fixture';

export const projects = '/api/projects';
export const work = '/api/work-logs';
export const tasks = '/api/tasks';
export const changes = '/api/change-orders';

export async function executionFixture() {
  const f = await commercialFixture();
  try {
    for (const permission of Object.values(executionPermissions)) await f.grant(f.manager.id, permission);
    for (const permission of ['tasks.view', 'tasks.create', 'tasks.update', 'tasks.assign']) await f.grant(f.manager.id, permission);
    for (const permission of [executionPermissions.view, executionPermissions.workView,
      executionPermissions.workReview, executionPermissions.changeView, executionPermissions.changeDecide]) {
      await f.grant(f.scoped.id, permission, 'DEPARTMENT');
    }
    for (const [documentType, prefix] of [['PROJECT', 'P111'], ['CHANGE_ORDER', 'C111']] as const) {
      await f.prisma.organizationDocumentNumbering.upsert({ where: { documentType },
        create: { documentType, prefix, separator: '/', padding: 4, yearFormat: 'SHORT_RANGE', resetPolicy: 'FINANCIAL_YEAR' }, update: {} });
    }
    const source = () => ({ type: 'DIRECT', clientId: f.quoteClient.id,
      terms: { currency: 'INR', net: '250', tax: '0', scope: 'Implementation', terms: 'Isolated direct terms' } });
    const projectInput = (fields: Record<string, unknown> = {}) => ({ name: 'Project ' + randomUUID().slice(0, 8),
      departmentId: f.departmentId, managerId: f.manager.id, source: source(), ...fields });
    const project = async (fields?: Record<string, unknown>) =>
      (await f.api().post(projects).send(projectInput(fields)).expect(201)).body.data;
    const task = async (fields?: Record<string, unknown>) => (await f.api().post(tasks).send({
      title: 'Task ' + randomUUID().slice(0, 8), description: 'Isolated execution Task', startDate: previewDay(undefined), ...fields,
    }).expect(201)).body.data;
    const apply = (id: string, version: number, status: string, reason?: string) =>
      f.api().post(projects + '/' + id + '/lifecycle').send({ version, status, reason });
    const acceptance = async () => {
      const quote = await f.createQuote({ items: [item('base', { description: 'Development package' }), item('addon', { rate: '42' }),
        item('off', { rate: '12', optional: true, selected: false })] });
      const issued = await f.issue(quote);
      const token = tokenOf((await f.link(issued.document.id, ['view', 'accept'])).url);
      const selected = (await f.open.post(publicDocs + 'selection').send({ token, optionalKeys: [] }).expect(200)).body.data;
      await f.open.post(publicDocs + 'accept').send({ token, ...consent(selected.configurationHash) }).expect(200);
      return f.prisma.quotationAcceptance.findUniqueOrThrow({ where: { quotationId: quote.id } });
    };
    return { ...f, projectInput, project, task, apply, acceptance };
  } catch (error) { await f.app.close(); throw error; }
}
