-- Release only after all application and import writers use enquiry-scope uniqueness.
ALTER TABLE `leads` DROP INDEX `uq_active_lead_normalized_phone`;
