import { randomInt } from 'node:crypto';
import { dealPermissions } from '../src/modules/deals/constants/deal-permissions.constants';
import { clientPermissions } from '../src/modules/clients/constants/client-permissions.constants';
import { createPhase83Fixture, freePlan } from './phase83-fixture';

export const deals = '/api/deals';
export const leads = '/api/leads';
export const clients = '/api/clients';
export const phone = () => String(randomInt(9100000000, 9699999999));

export async function dealFixture() {
  const f = await createPhase83Fixture();
  try {
    for (const code of [...Object.values(dealPermissions), ...Object.values(clientPermissions),
      'leads.view', 'leads.create', 'leads.update', 'leads.delete', 'leads.restore']) {
      await f.grant(f.manager.id, code);
    }
    const { departmentId, categoryId, title } = f.valid;
    for (const user of [f.manager, f.scoped, f.stranger]) {
      await f.prisma.employeeProfile.create({ data: { userId: user.id } });
    }
    const development = '/api/catalog/offerings';
    const makeDevelopment = async (pricingModel: 'FIXED' | 'HOURLY' | 'CUSTOM_QUOTE', startingPrice?: string) => {
      const result = (await f.api().post(development).send({
        title: title + ' ' + pricingModel, departmentId, categoryId, pricingModel,
        priceCurrency: 'INR', startingPrice,
      }).expect(201)).body.data;
      await f.api().patch(development + '/' + result.id + '/status').send({ status: 'ACTIVE' }).expect(200);
      return result as { id: string; code: string; title: string };
    };
    const fixed = await makeDevelopment('FIXED', '350.50');
    const hourly = await makeDevelopment('HOURLY', '19.99');
    const custom = await makeDevelopment('CUSTOM_QUOTE');
    const coursePath = '/api/catalog/courses';
    const course = (await f.api().post(coursePath).send({
      title: title + ' course', departmentId, categoryId, courseMode: 'HYBRID',
    }).expect(201)).body.data;
    await f.api().patch(coursePath + '/' + course.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    const coursePlans = coursePath + '/' + course.id + '/plans';
    const coursePlan = (await f.api().post(coursePlans).send({
      title: 'Course Deal plan', mode: 'HYBRID', durationValue: 3, durationUnit: 'WEEK', fee: '100.00',
      currency: 'INR', registrationFee: '10', discountType: 'PERCENT', discountValue: '10',
      taxTreatment: 'EXCLUSIVE', taxRate: '18',
    }).expect(201)).body.data;
    await f.api().patch(coursePlans + '/' + coursePlan.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    const internship = await f.create();
    await f.api().patch(f.root + '/' + internship.id + '/status').send({ status: 'ACTIVE' }).expect(200);
    const internshipPlans = f.root + '/' + internship.id + '/plans';
    const plan = async (fields: Record<string, unknown>) => {
      const item = (await f.api().post(internshipPlans).send({ ...freePlan, ...fields }).expect(201)).body.data;
      await f.api().patch(internshipPlans + '/' + item.id + '/status').send({ status: 'ACTIVE' }).expect(200);
      return item as { id: string; code: string; title: string };
    };
    const free = await plan({ title: 'Free Deal plan' });
    const fee = await plan({ title: 'Fee Deal plan', financialType: 'FEE_BASED', fee: '149.95' });
    const stipend = await plan({ title: 'Stipend Deal plan', financialType: 'STIPEND_BASED',
      stipendAmount: '1000.25', stipendFrequency: 'MONTHLY' });
    const clientInput = (displayName: string, fields = {}) => ({
      displayName, individualName: displayName, type: 'INDIVIDUAL', departmentId, ...fields,
    });
    const client = async (title: string, fields = {}) =>
      (await f.api().post(clients).send(clientInput(title, fields)).expect(201)).body.data;
    const lead = async (fields = {}) => (await f.api().post(leads).send({
      leadName: 'Qualified Deal enquiry', phone: phone(), departmentId, status: 'QUALIFIED',
      qualificationStatus: 'QUALIFIED', ...fields,
    }).expect(201)).body.data;
    const draft = (offeringId = fixed.id, fields = {}) => ({ title: 'Deal test', departmentId, serviceOfferingId: offeringId, ...fields });
    const addDeal = async (clientId: string, offeringId = fixed.id, fields = {}) =>
      (await f.api().post(deals).send({ clientId, ...draft(offeringId, fields) }).expect(201)).body.data;
    return { ...f, fixed, hourly, custom, course, coursePlan, coursePlans, internship, internshipPlans,
      free, fee, stipend, client, clientInput, lead, departmentId, draft, addDeal };
  } catch (error) {
    await f.app.close();
    throw error;
  }
}
