export const trainingPermissions = {
  view: 'execution_training.view',
  create: 'execution_training.create',
  manage: 'execution_training.manage',
  enroll: 'execution_training.enroll',
  schedule: 'execution_training.schedule',
  attendance: 'execution_training.attendance',
  learning: 'execution_training.learning',
  complete: 'execution_training.complete',
  override: 'execution_training.override',
  transfer: 'execution_training.transfer',
  commercial: 'execution_training.commercial',
  stipend_view: 'execution_training.stipend_view',
  stipend_manage: 'execution_training.stipend_manage',
  documents: 'execution_training.documents',
  work: 'execution_training.work',
} as const;

export const trainingKinds = ['COURSE', 'INTERNSHIP'] as const;
