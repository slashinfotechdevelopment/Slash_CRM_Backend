---
name: crm-architecture
description: Apply the Slash CRM backend architecture rules when moving files, splitting responsibilities, changing DI or reviewing architecture debt.
---

# crm-architecture

Use the repository AGENTS.md and code-line checker. Choose a business job before changing a file. Preserve working Nest boundaries, separate structural work from cleanup, and record unresolved overages or naming conflicts. Use the relevant module README and the affected sections of the architecture inventory.

Place layer files in matching folders within the feature or its nested domain. Use `controllers/` for controller support classes and `routes/` for route and permission declarations. Keep module files and READMEs at their feature or domain roots. Preserve the established tests and create folders only as needed. Run `npm run check:architecture` and consult `docs/architecture-and-auth.md` for exact placement exceptions.
