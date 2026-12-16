export const commercialPermissions = {
  templateView: 'document_templates.view', templateEdit: 'document_templates.update',
  templatePublish: 'document_templates.publish', templateArchive: 'document_templates.archive',
  proposalView: 'proposals.view', proposalCreate: 'proposals.create', proposalEdit: 'proposals.update',
  proposalIssue: 'proposals.issue', proposalRevise: 'proposals.revise', proposalCancel: 'proposals.cancel',
  preview: 'commercial_documents.preview', download: 'commercial_documents.download',
  share: 'commercial_documents.share', links: 'commercial_documents.manage_links',
  accept: 'quotations.record_acceptance', acceptance: 'quotations.view_acceptance',
  responses: 'quotations.review_responses',
} as const;
