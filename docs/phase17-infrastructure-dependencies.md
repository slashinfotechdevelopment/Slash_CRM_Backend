# Phase 17.4 dependency security disposition

The authorized public npm audit initially reported 23 backend development findings, with four low, 18 moderate and one high. The backend production dependency graph and both frontend audits reported zero. After the scoped changes, refreshed full and runtime backend audits both reported zero. These are npm audit results for the tested lockfiles and registry snapshot. [npm audit documentation](https://docs.npmjs.com/cli/commands/npm-audit/)

The remediation keeps Nest, Prisma and Jest versions. It updates glob only for the affected Jest and coverage parents, minimatch under the affected CLI and tooling paths, and tmp only beneath external-editor. glob 14.0.6 and minimatch 11.0.12 cross compatibility ranges of several development callers; clean install, CLI build and Jest/coverage checks verify the candidate tooling on the tested Node version. tmp 0.2.7 changes the pre-1.0 dependency range and retains the temporary-file APIs used by external-editor. Production runtime installation omits development and optional dependencies to exclude the optional Prisma CLI peer. The production staging check verifies that Nest CLI, Jest, Prisma CLI, ts-node and TypeScript are absent.

The practical surface is local or CI input. glob and minimatch process file patterns, worktree names and coverage include/exclude configuration. The tmp paths require interactive editor or local temporary-directory handling. Trusted CI configuration, review of custom matching patterns and private build directories limit access to those code paths. The application does not accept those inputs through its production API.

## Package-level npm findings

Inherited entries identify the affected advisory via their dependency chain. Every entry below was development-only. The installed versions are from the Phase 17.4 baseline lock. The fixes were verified by the follow-up npm audit.

| Dependency | Baseline version | Relationship | Severity | Advisory | Verified remediation |
| --- | --- | --- | --- | --- | --- |
| `@jest/core` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `@jest/expect` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `@jest/globals` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `@jest/reporters` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `@jest/transform` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `@nestjs/cli` | 12.0.14 | Direct | low | GHSA-3924-r96c-gp9w, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 | minimatch 11.0.12 |
| `@nestjs/mau` | 0.2.9 | Direct | low | GHSA-52f5-9888-hmc6, GHSA-ph9p-34f9-6g65 | tmp 0.2.7 |
| `babel-jest` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `babel-plugin-istanbul` | 8.0.0 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `external-editor` | 3.1.0 | Transitive | low | GHSA-52f5-9888-hmc6, GHSA-ph9p-34f9-6g65 | tmp 0.2.7 |
| `glob` | 10.5.0, 13.0.6 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `inquirer` | 8.2.6 | Transitive | low | GHSA-52f5-9888-hmc6, GHSA-ph9p-34f9-6g65 | tmp 0.2.7 |
| `jest` | 30.5.2 | Direct | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-circus` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-cli` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-config` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-resolve-dependencies` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-runner` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-runtime` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `jest-snapshot` | 30.5.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `minimatch` | 10.2.6, 11.0.9, 9.0.9 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 | minimatch 11.0.12 |
| `test-exclude` | 7.0.2 | Transitive | moderate | GHSA-3924-r96c-gp9w, GHSA-3g3m-2fjr-6pw4, GHSA-c6wh-w8c3-cv3g, GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249, GHSA-qxr8-q827-836c | glob 14.0.6, minimatch 11.0.12 |
| `tmp` | 0.0.33 | Transitive | high | GHSA-52f5-9888-hmc6, GHSA-ph9p-34f9-6g65 | tmp 0.2.7 |

## Advisory details

- **GHSA-3924-r96c-gp9w** minimatch >=11.0.6 <=11.0.9 in the baseline scan. Patched in the candidate with minimatch 11.0.12. [Registry advisory](https://github.com/advisories/GHSA-3924-r96c-gp9w)
- **GHSA-3g3m-2fjr-6pw4** glob >=9.0.0 <13.0.7 in the baseline scan. Patched in the candidate with glob 14.0.6. [Registry advisory](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)
- **GHSA-52f5-9888-hmc6** tmp <=0.2.3 in the baseline scan. Patched in the candidate with tmp 0.2.7. [Registry advisory](https://github.com/advisories/GHSA-52f5-9888-hmc6)
- **GHSA-c6wh-w8c3-cv3g** glob <=14.0.5 in the baseline scan. Patched in the candidate with glob 14.0.6. [Registry advisory](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g)
- **GHSA-c859-jr93-m5j4** minimatch >=7.4.0 <=11.0.7 in the baseline scan. Patched in the candidate with minimatch 11.0.12. [Registry advisory](https://github.com/advisories/GHSA-c859-jr93-m5j4)
- **GHSA-g3hv-75wg-m249** minimatch >=7.0.0 <11.0.1 in the baseline scan. Patched in the candidate with minimatch 11.0.12. [Registry advisory](https://github.com/advisories/GHSA-g3hv-75wg-m249)
- **GHSA-ph9p-34f9-6g65** tmp <0.2.6 in the baseline scan. Patched in the candidate with tmp 0.2.7. [Registry advisory](https://github.com/advisories/GHSA-ph9p-34f9-6g65)
- **GHSA-qxr8-q827-836c** glob >=13.0.5 <=14.0.5 in the baseline scan. Patched in the candidate with glob 14.0.6. [Registry advisory](https://github.com/advisories/GHSA-qxr8-q827-836c)
