export const documentSettingsRoutes = {
  prefix: "settings/documents",
  listPath: "numbering",
  saveNumberingPath: "numbering/:type",
  preferencePath: "preferences/:kind",
  savePreferencePath: "preferences/:kind",
  optionsPath: "options",
  previewPath: "preview",
} as const;
