export const dealPermissions = {
  view: 'deals.view',
  create: 'deals.create',
  update: 'deals.update',
  approve: 'deals.approve',
  status: 'deals.change_status',
  assign: 'deals.assign',
  convert: 'deals.convert_lead',
  reconcile: 'deals.reconcile_conversion',
  pricing: 'deals.manage_pricing',
  archive: 'deals.archive',
  restore: 'deals.restore',
  archived: 'deals.view_archived',
} as const;
