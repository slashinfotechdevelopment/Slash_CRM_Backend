export const proposalAttachmentsRoutes = {
  prefix: "proposals/:id",
  uploadPath: "attachments",
  downloadPath: "attachments/:attachment",
} as const;
