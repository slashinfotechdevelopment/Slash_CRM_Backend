# Slash CRM — Migration Checksums Manifest

Target Database: `localhost:3306/slash_infotech_crm`  
Prisma Schema: `prisma/schema.prisma`  
Verified: 1 December 2026  
Status: **30 Successful, 0 Failed, 0 Pending, 1 Historical Rolled-Back Attempt**

---

## Applied Migration Ledger

| # | Migration Directory Name | Status | SHA-256 Checksum |
|---|---|---|---|
| 1 | `20261031063658_initial_crm_foundation` | SUCCESS | `072ad1f59595c2f68a32cc7bd593a587fdb268a6dee67a77acd31b6560c66a9e` |
| 2 | `20261104071500_add_attendance_subsystem` | SUCCESS | `c45364409fe26ef9abaeb1624086a17dbbf3ea0234f8e9ee379399850244f111` |
| 3 | `20261104122847_add_attendance_reconciliation_and_quarantine` | SUCCESS | `6baef761134c2e61615763220e673dd20600d45293a2bcab0bb7b911e2b15df7` |
| 4 | `20261104125000_add_attendance_anomaly_table_and_system_closure_audit` | SUCCESS | `80e1d158fefd9164e63aa86ad38f14ed980e8c9541f8e2f0df225090fb22362c` |
| 5 | `20261105095456_add_task_management_subsystem` | SUCCESS | `8e7354bc46edddb7dc2bf4cad2e47ff091ef033c10c5c9edf8230a8fe5fd974a` |
| 6 | `20261105104510_add_task_timer_subsystem` | SUCCESS | `dd34f9bde3d9d8572ef184d652765cb51eec4a45e385a96794b3b621f11b2843` |
| 7 | `20261105113000_enhance_task_timer_integrity` | SUCCESS | `5b2a12d3404d51ca8556f807bca9500a0a2cf82713939079c7207be29bf9c611` |
| 8 | `20261105120000_add_task_workflow_and_collaboration` | SUCCESS | `4160008a7895ecdee14d526c3cc29b326687561d1dd4127088cca6cf6ca4c814` |
| 9 | `20261105130000_add_task_status_change_pause_reason` | SUCCESS | `3322527bfef3c4ce6aaa956e087c4d17d6bc0526662bb99da328af744f6a9f72` |
| 10 | `20261106110000_add_media_scan_status_and_checksum` | SUCCESS | `3fe18ac9e1350596002eaa74613cd87c9877a339a625c45dd13085b6f3922567` |
| 11 | `20261110120000_add_lead_management_module` | ROLLED_BACK | `ebcc41524db5dab5c8a769424b369615f9f6eda91bb33381d5de0e3c847b5316` |
| 12 | `20261110120000_add_lead_management_module` | SUCCESS | `5e526b2404b8a620ace1696079e514cff00b229d9c8a259fb71f96ae1bab2779` |
| 13 | `20261114144500_add_admin_dashboard_indexes` | SUCCESS | `bd1516cb0bf316afd33ca8e9047fd95b7944e72ac8657d165ef90c23b45d2ad8` |
| 14 | `20261114164000_add_leave_management_subsystem` | SUCCESS | `372c07cfa38556508f20ab15f6fa0c72d2de4f702798440f03f1859628625f9f` |
| 15 | `20261125110000_add_service_catalog_foundation` | SUCCESS | `c9f0193637b3b4ed34e726a859ccf76c95a8800c21477190b103df4ed384e390` |
| 16 | `20261125150000_add_course_catalog_management` | SUCCESS | `1eb2787d4b0b6d50fef4c0a89f79d04e76673b19130357fd792596217c0e3012` |
| 17 | `20261125170000_restore_task_time_columns` | SUCCESS | `3410e711d725f61352aac1780bf07f23add24ee4e091dd327a7a4184f34bdf0d` |
| 18 | `20261125180000_add_internships_and_catalog_media` | SUCCESS | `d20ad7024aaa07b7e20f8b810053ba8e8333a2376fb86a711ab88a9b2932c9a0` |
| 19 | `20261126110000_add_offering_employee_assignments` | SUCCESS | `7b5956dbaf37a7c8c1dadf3a9657893ad6fdc709c3d0d7bb16dfc99092f1cbc7` |
| 20 | `20261127110000_add_client_management` | SUCCESS | `bfbb7a6a06f8e16fa86813788207d775e5bf90cc6ffd6d2b403848c6c6f8c4d4` |
| 21 | `20261127120000_add_lead_enquiry_classification` | SUCCESS | `7f9b054d4f9aed76deeed23786bf3f9b79ee69fcf467a66f2d30707a91462a3d` |
| 22 | `20261127130000_retire_legacy_lead_phone_unique` | SUCCESS | `f6ab1c7e54601176c43ee2be89744107f69f8c53072abdaf3cec1fea721bd92c` |
| 23 | `20261127140000_add_deal_management` | SUCCESS | `d6a7db5613f94f7e99d6005042a1415cd6cf791a582179dabd180a693215d868` |
| 24 | `20261128110000_repair_leave_policy_columns` | SUCCESS | `75de975844a6e526fcdbe0e226a41fd10caec540f37b0fba1da2d63e12a34ed8` |
| 25 | `20261128120000_add_organization_settings` | SUCCESS | `50a72e40bb07391ab547ab8e91d12cbff2f7c66750ae420c472f25ae1f550d61` |
| 26 | `20261128130000_add_document_settings` | SUCCESS | `7e1d9a77a523cc3c852c3c487e97096b7c08d7c790e485e4c22687ae5baf0a5b` |
| 27 | `20261128140000_expand_account_retirement` | SUCCESS | `a24a5e07efdee83fa55d329634b99618659335d9ec715800ec827694f7786ba8` |
| 28 | `20261128150000_contract_legacy_account_types` | SUCCESS | `dd679f63ed79e4d13c3ce6fe65047c8b6d6e7948b93d8d449148785a25e6f76c` |
| 29 | `20261128160000_add_quotation_core` | SUCCESS | `5cf9fafd38df953e06686bd0225123d8bc446b644848140cade02c2cb605031d` |
| 30 | `20261130120000_add_commercial_documents` | SUCCESS | `f57104b9c386a376219f6ea22eefa873c1567fc9133d5a5c5ffb572597442aa5` |
| 31 | `20261130160000_add_service_execution` | SUCCESS | `52d6b3cae3394a60a79a9f18b34a64115f068862786cce3ce88db70fa7485856` |

All 30 successful migrations in `prisma/migrations/` match the development database checksums byte for byte.
