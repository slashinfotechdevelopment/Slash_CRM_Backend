---
name: crm-database-safety
description: Verify Slash CRM database isolation, migration preservation and recovery before write-capable tests or approved migrations.
---

# crm-database-safety

Use the guarded test/e2e/database.cjs verifier before writing. Supply an explicit dedicated database URL, verify identity and ledger, and keep development credentials out of the candidate. Follow docs/recovery-runbook.md for separately approved migration or restoration. Preserve applied SQL and official numbering.
