export const clientPermissions = {
  view: 'clients.view',
  create: 'clients.create',
  update: 'clients.update',
  archive: 'clients.delete',
  restore: 'clients.restore',
  assign: 'clients.assign',
  status: 'clients.change_status',
  contacts: 'clients.manage_contacts',
  addresses: 'clients.manage_addresses',
  activities: 'clients.view_activities',
  recordActivity: 'clients.manage_activities',
  archived: 'clients.view_archived',
} as const;
