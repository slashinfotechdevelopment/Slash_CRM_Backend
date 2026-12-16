import { randomUUID } from 'node:crypto';
import { JwtService } from '@nestjs/jwt';
import { createPhase83Fixture } from './phase83-fixture';
import { createFixtureSession } from './e2e/session-fixtures';

jest.setTimeout(240000);

const root = '/api/insights';

describe('Phase 16 P3 benchmark using the independent QA fixture design', () => {
  let f: Awaited<ReturnType<typeof createPhase83Fixture>>;
  let adminAuth: ReturnType<Awaited<ReturnType<typeof createPhase83Fixture>>['api']>;

  beforeAll(async () => {
    expect(process.env.DB_NAME).toMatch(/^slash_legacy_test_phase16_restore_[a-f0-9]{12}$/);
    f = await createPhase83Fixture();
    const admin = await f.prisma.user.findFirstOrThrow({
      where: { userType: { code: 'SUPER_ADMIN' }, status: 'ACTIVE', deletedAt: null },
    });
    const session = await createFixtureSession(f.prisma, f.app.get(JwtService), {
      sub: admin.id,
      email: admin.email,
      userType: 'SUPER_ADMIN',
    });
    adminAuth = f.api(session.token);
  });

  afterAll(async () => {
    await f?.app.close();
  });

  it('measures bounded high-volume performance, query counts, concurrency and cap behavior', async () => {
    const nonce = randomUUID().replaceAll('-', '').slice(0, 5);
    const dayStr = '2026-09-10';
    const dayDate = new Date(dayStr + 'T00:00:00Z');
    const client = await f.prisma.client.create({
      data: { code: 'HV-' + nonce, displayName: 'HV Client', type: 'COMPANY', departmentId: f.valid.departmentId, createdById: f.manager.id },
    });
    const cat = await f.prisma.serviceCategory.create({ data: { code: 'HVC-' + nonce, name: 'HV Cat', createdById: f.manager.id } });
    const off = await f.prisma.serviceOffering.create({
      data: { code: 'HVO-' + nonce, title: 'HV Offering', type: 'DEVELOPMENT', categoryId: cat.id, departmentId: f.valid.departmentId, createdById: f.manager.id },
    });

    // Bulk seed bounded high-volume isolated fixtures
    const phoneBase = 9100000000 + ((Date.now() % 80000) * 1000);
    const leadRows = Array.from({ length: 500 }, (_, i) => {
      const p = String(phoneBase + i);
      return {
        id: `hv_ld_${nonce}_${i}`, leadCode: `HVLD-${nonce}-${i}`, leadName: `HV Lead ${i}`,
        phone: p, normalizedPhone: p, leadDate: dayDate, departmentId: f.valid.departmentId,
        createdById: f.manager.id, assignedToId: f.manager.id, status: i % 5 === 0 ? 'CONVERTED' as const : 'NEW' as const,
        convertedAt: i % 5 === 0 ? dayDate : null,
      };
    });
    await f.prisma.lead.createMany({ data: leadRows });

    const dealRows = Array.from({ length: 300 }, (_, i) => ({
      id: `hv_dl_${nonce}_${i}`, code: `HVDL-${nonce}-${i}`, title: `HV Deal ${i}`,
      clientId: client.id, serviceCategoryId: cat.id, serviceOfferingId: off.id,
      departmentId: f.valid.departmentId, assignedToId: f.manager.id, createdById: f.manager.id,
      pricingKind: 'FIXED' as const, currency: 'INR', baseAmount: 1000, registrationFee: 0,
      discountAmount: 0, taxTreatment: 'EXCLUSIVE' as const, taxAmount: 180, customerPayable: 1180,
      catalogSnapshot: { offering: { title: 'HV Offering' } },
      confirmationSnapshot: { currency: 'INR', customerPayable: '1180.00', catalog: { offering: { title: 'HV Offering' } } },
      status: 'CONFIRMED' as const, confirmedAt: dayDate, confirmedById: f.manager.id,
    }));
    await f.prisma.deal.createMany({ data: dealRows });
    await f.prisma.auditLog.createMany({
      data: dealRows.map((d, i) => ({
        id: `hv_aud_${nonce}_${i}`, module: 'deals', entityType: 'DEAL', entityId: d.id,
        action: 'STATUS_CHANGE' as const, actorUserId: f.manager.id,
        newValues: { status: 'CONFIRMED', assignedToId: f.manager.id, departmentId: f.valid.departmentId },
      })),
    });

    const projRows = Array.from({ length: 150 }, (_, i) => ({
      id: `hv_prj_${nonce}_${i}`, draftReference: `HVPRJ-${nonce}-${i}`, name: `HV Project ${i}`,
      source: 'DIRECT' as const, agreement: {}, currency: 'INR', clientId: client.id,
      departmentId: f.valid.departmentId, managerId: f.manager.id, createdById: f.manager.id,
      status: 'IN_PROGRESS' as const, estimatedHours: 100, plannedEnd: dayDate,
    }));
    await f.prisma.project.createMany({ data: projRows });

    const taskRows = Array.from({ length: 500 }, (_, i) => ({
      id: `hv_tsk_${nonce}_${i}`, taskCode: `HVTSK-${nonce}-${i}`, title: `HV Task ${i}`, description: 'HV Task',
      startDate: dayDate, departmentId: f.valid.departmentId, workType: 'DEVELOPMENT' as const, projectId: projRows[i % 150].id,
      createdById: f.manager.id, assigneeId: f.manager.id, status: i % 3 === 0 ? 'COMPLETED' as const : 'IN_PROGRESS' as const,
    }));
    await f.prisma.task.createMany({ data: taskRows });

    const workRows = Array.from({ length: 600 }, (_, i) => ({
      id: `hv_wl_${nonce}_${i}`, employeeId: f.manager.id, departmentId: f.valid.departmentId,
      projectId: projRows[i % 150].id, taskId: taskRows[i % 500].id,
      workType: 'DEVELOPMENT' as const, description: `HV WorkLog ${i}`, workDate: dayDate, recordedSeconds: 3600,
      status: i % 2 === 0 ? 'APPROVED' as const : 'SUBMITTED' as const,
    }));
    await f.prisma.workLog.createMany({ data: workRows });

    const invRows = Array.from({ length: 300 }, (_, i) => ({
      id: `hv_inv_${nonce}_${i}`, operationKey: randomUUID().replaceAll('-', '').padEnd(64, String(i % 10)),
      requestHash: randomUUID().replaceAll('-', '').padEnd(64, '1'),
      clientId: client.id, creatorId: f.manager.id, kind: 'INVOICE' as const, status: 'ISSUED' as const,
      method: 'FULL' as const, number: `HVINV-${nonce}-${i}`, issuedAt: dayDate, dueOn: dayDate,
      financial: { total: '1180.00', tax: '180.00', dueOn: dayStr, lines: [{ description: 'HV Service', total: '1000.00', gst: [{ kind: 'IGST', amount: '180.00' }] }] },
      financialHash: randomUUID().replaceAll('-', '').padEnd(64, '2'),
    }));
    await f.prisma.billingInvoice.createMany({ data: invRows });

    const method = await f.prisma.paymentMethod.upsert({
      where: { code: 'QA_CASH' },
      update: {},
      create: { code: 'QA_CASH', name: 'QA Cash', kind: 'CASH', status: 'ACTIVE' },
    });
    const payRows = Array.from({ length: 300 }, (_, i) => ({
      id: `hv_pay_${nonce}_${i}`,
      operationKey: randomUUID().replaceAll('-', '').padEnd(64, '3'),
      requestHash: randomUUID().replaceAll('-', '').padEnd(64, '3'),
      clientId: client.id, creatorId: f.manager.id, kind: 'INVOICE_PAYMENT' as const, status: 'CONFIRMED' as const,
      amount: 500, unallocatedAmount: 500, currency: 'INR', methodKind: method.kind, paymentMethodId: method.id,
      effectiveDate: dayDate, confirmedAt: dayDate, payerDetails: {}, snapshot: {},
      snapshotHash: randomUUID().replaceAll('-', '').padEnd(64, '3'), isSimulated: false,
    }));
    await f.prisma.paymentRecord.createMany({ data: payRows });

    const sCat = (await f.prisma.supportCategory.findFirst({ where: { active: true } }))
      ?? await f.prisma.supportCategory.create({ data: { name: 'HV Support Cat ' + nonce, active: true } });
    const sPri = (await f.prisma.supportPriority.findFirst({ where: { active: true } }))
      ?? await f.prisma.supportPriority.create({ data: { name: 'HV High ' + nonce, position: 1, active: true } });
    const tktRows = Array.from({ length: 300 }, (_, i) => ({
      id: `hv_tkt_${nonce}_${i}`, number: `HVTKT-${nonce}-${i}`,
      requestKey: randomUUID().replaceAll('-', '').padEnd(64, '5'),
      requestHash: randomUUID().replaceAll('-', '').padEnd(64, '5'),
      type: 'CUSTOMER_SUPPORT' as const, source: 'MANUAL' as const,
      subject: `HV Ticket ${i}`, description: 'HV Support', requesterName: 'HV Requester', status: 'OPEN' as const,
      categoryId: sCat.id, priorityId: sPri.id, clientId: client.id, departmentId: f.valid.departmentId,
      createdById: f.manager.id, assigneeId: f.manager.id, createdAt: dayDate,
    }));
    await f.prisma.supportTicket.createMany({ data: tktRows });

    const rule = await f.prisma.notificationRule.create({
      data: { name: 'HV Rule ' + nonce, eventType: 'leads.created', active: true, channels: ['IN_APP'], recipients: ['ASSIGNEE'], conditions: {}, templateIds: {} },
    });
    const evRows = Array.from({ length: 550 }, (_, i) => ({
      id: `hv_ev_${nonce}_${i}`, kind: 'leads.created', module: 'leads',
      recordId: leadRows[i % 500].id, occurredAt: dayDate,
    }));
    await f.prisma.notificationEvent.createMany({ data: evRows });
    await f.prisma.notificationDelivery.createMany({
      data: evRows.map((ev, i) => ({
        id: `hv_del_${nonce}_${i}`, dedupKey: randomUUID().replaceAll('-', '').padEnd(64, '4'),
        eventId: ev.id, eventType: 'leads.created', module: 'leads', recordId: ev.recordId,
        eventAt: dayDate, ruleId: rule.id, ruleVersion: 1, recipientId: f.manager.id, recipientKind: 'USER' as const,
        channel: 'IN_APP' as const, mandatory: false, state: 'IN_APP_AVAILABLE' as const, dueAt: dayDate, attempts: 1,
      })),
    });

    const queryCount = async () => {
      const r = await f.prisma.$queryRawUnsafe<{ Variable_name: string; Value: string }[]>("SHOW GLOBAL STATUS LIKE 'Questions'");
      return Number(r[0].Value);
    };

    const sections = ['my-work', 'management', 'sales', 'development', 'training', 'hr', 'finance', 'support', 'notifications'];
    const perfResults: Record<string, { ms: number; queries: number; heapDeltaMB: number }> = {};
    const qParams = { period: 'custom', from: dayStr, to: dayStr };

    for (const s of sections) {
      const qBefore = await queryCount();
      const memBefore = process.memoryUsage().heapUsed;
      const t0 = performance.now();
      await adminAuth.get(`${root}/dashboard/${s}`).query(qParams).expect(200);
      const ms = Math.round(performance.now() - t0);
      const qAfter = await queryCount();
      const memAfter = process.memoryUsage().heapUsed;
      perfResults[s] = {
        ms,
        queries: qAfter - qBefore - 1, // subtract queryCount() itself
        heapDeltaMB: Number(((memAfter - memBefore) / 1048576).toFixed(2)),
      };
    }

    // Concurrent 10-request test across connectionLimit=10 pool
    const tConc = performance.now();
    const conc = await Promise.all(sections.concat(['sales']).map(s => adminAuth.get(`${root}/dashboard/${s}`).query(qParams)));
    const concMs = Math.round(performance.now() - tConc);
    expect(conc.every(r => r.status === 200)).toBe(true);

    // Report + Export timings on 500 leads / 300 invoices
    const tRep = performance.now();
    const salesRep = await adminAuth.get(`${root}/reports/sales`).query({ ...qParams, limit: 100 }).expect(200);
    const repMs = Math.round(performance.now() - tRep);
    const tCsv = performance.now();
    const csvRes = await adminAuth.get(`${root}/reports/sales/export/csv`).query(qParams);
    if (csvRes.status !== 200) throw new Error('CSV export failed: ' + csvRes.status);
    const csvMs = Math.round(performance.now() - tCsv);
    const tXlsx = performance.now();
    await adminAuth.get(`${root}/reports/sales/export/xlsx`).query(qParams).expect(200);
    const xlsxMs = Math.round(performance.now() - tXlsx);
    const tPdf = performance.now();
    await adminAuth.get(`${root}/reports/sales/export/pdf`).query({ period: 'custom', from: dayStr, to: dayStr, status: 'CONVERTED' }).expect(200);
    const pdfMs = Math.round(performance.now() - tPdf);
    const pdfOverCap = await adminAuth.get(`${root}/reports/sales/export/pdf`).query(qParams); // 500 > 300 PDF limit

    // Exercise the history projection above the legacy event limit.
    await f.prisma.notificationEvent.createMany({
      data: Array.from({ length: 60 }, (_, i) => ({
        id: `hv_ev2_${nonce}_${i}`, kind: 'leads.created', module: 'leads', recordId: leadRows[0].id, occurredAt: dayDate,
      })),
    });
    const overCapNotif = await adminAuth.get(`${root}/dashboard/notifications`).query(qParams).expect(200);
    const eventsWidget = overCapNotif.body.data.items.find((i: { key: string }) => i.key === 'notifications.recorded-events');

    expect(eventsWidget.error).toBeUndefined();
    expect(eventsWidget.metric.points[0].value).toBeGreaterThanOrEqual(610);
    expect(pdfOverCap.status).toBe(400);
    console.log('P3_QA_COMPARISON:', JSON.stringify({
      sections: perfResults,
      concurrent10Ms: concMs,
      salesReport100Ms: repMs,
      salesTotal: salesRep.body.data.total,
      csv500Ms: csvMs,
      xlsx500Ms: xlsxMs,
      pdf100Ms: pdfMs,
      pdfOverCap500Status: pdfOverCap.status,
      over600NotifEventsError: eventsWidget?.error,
    }));
  });
});
