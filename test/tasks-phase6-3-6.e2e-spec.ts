import { registerCases1 } from './tasks-phase6-3-6/cases-1';
import { registerMultipartBinaryUploadLocalFilesystemStorage } from './tasks-phase6-3-6/multipart-binary-upload-local-filesystem-storage';
import { registerSecurityFiltersMagicBytesPathTraversalSize } from './tasks-phase6-3-6/security-filters-magic-bytes-path-traversal-size';
import { registerHardenedArchiveMacroValidationZeroDiskExtraction } from './tasks-phase6-3-6/hardened-archive-macro-validation-zero-disk-extraction';
import { registerMalwareDetectionSecureQuarantineLifecycle } from './tasks-phase6-3-6/malware-detection-secure-quarantine-lifecycle';
import { registerConcurrencyProtectionRescanStateMachine } from './tasks-phase6-3-6/concurrency-protection-rescan-state-machine';
import { registerAccessScopesClientIsolation } from './tasks-phase6-3-6/access-scopes-client-isolation';
import { registerSoftDeletionCrashRecoveryReconciliation } from './tasks-phase6-3-6/soft-deletion-crash-recovery-reconciliation';
import { Fixture } from './tasks-phase6-3-6/fixture';

describe('Phase 6.3.6: Security, Storage & Attachment Subsystem (E2E & MySQL)', () => {
  const fixture = new Fixture();
  registerCases1(fixture);
  registerMultipartBinaryUploadLocalFilesystemStorage(fixture);
  registerSecurityFiltersMagicBytesPathTraversalSize(fixture);
  registerHardenedArchiveMacroValidationZeroDiskExtraction(fixture);
  registerMalwareDetectionSecureQuarantineLifecycle(fixture);
  registerConcurrencyProtectionRescanStateMachine(fixture);
  registerAccessScopesClientIsolation(fixture);
  registerSoftDeletionCrashRecoveryReconciliation(fixture);
});
