# Phase 17.2 dependency correction and upgrade decisions

Audits ran against both correction lockfiles on 10 December 2026. The backend now reports 23 entries in the full graph and zero in the runtime-only graph. The frontend reports four in the full graph and two in the runtime-only graph. Both reports contain zero critical entries.

## Applied

The backend pins `undici` 6.29.1 only below `@nestjs/mau` 0.2.9, replacing the exact 6.20.1 pin within the same major version. It retains the existing Node 18.17+ compatibility floor for this dependency path. This is development tooling. The change removes the remaining undici entries from the npm audit and leaves the Prisma Effect correction in place.

## DEP-03 React Router runtime

`react-router` and `react-router-dom` are 6.30.6. The four advisory identifiers and minimum versions addressing the cited findings are below. There is no patched 6.x version in these ranges.

| Advisory | Minimum listed on the 7.x branch | Applicability |
| --- | --- | --- |
| [GHSA-wrjc-x8rr-h8h6](https://github.com/advisories/GHSA-wrjc-x8rr-h8h6) | 7.18.0 | Treat browser links and client navigation that accept external input as reachable until reviewed. |
| [GHSA-337j-9hxr-rhxg](https://github.com/advisories/GHSA-337j-9hxr-rhxg) | 7.18.0 | SSR hydration is outside the present static SPA deployment. |
| [GHSA-7m2v-44vx-v55w](https://github.com/advisories/GHSA-7m2v-44vx-v55w) | 7.18.3 | Router data redirect handling is outside the current declarative `BrowserRouter` path. |
| [GHSA-x8j4-g9rr-8j87](https://github.com/advisories/GHSA-x8j4-g9rr-8j87) | 7.18.3 | Route matching runs in the browser. Treat externally supplied paths as reachable and verify bounded processing at the application delivery boundary. |

Select an approved React Router 7 release at or above 7.18.3 that passes a fresh audit. Published peer requirements are React 18+, React DOM 18+ and Node 20+. Exercise redirects, relative links, lazy-loaded routes, guarded route boundaries, deep links and browser back behavior. Production acceptance requires an approved patched version or an explicit risk decision after the reachable paths are verified. Keep customer navigation confined to validated internal destinations and retain server-side authorization during the upgrade.

## DEP-04 Vite, esbuild and backend development tooling

`vite` 5.4.21 and `esbuild` 0.21.5 remain installed. Vite 6.4.4 addresses the cited Vite 6.x ranges and uses esbuild 0.25 or later, the first patched esbuild series for the recorded development-server advisory. Vite 6.4.4 lists Node 18, 20 and 22+ support. The project’s Vite React plugin, Tailwind/PostCSS pipeline, static output, environment loading and E2E staging need compatibility verification. Select a supported and freshly audited version at or above this floor after the approved major upgrade.

- Vite advisories [GHSA-4w7w-66w2-5vf9](https://github.com/advisories/GHSA-4w7w-66w2-5vf9), [GHSA-v6wh-96g9-6wx3](https://github.com/advisories/GHSA-v6wh-96g9-6wx3), [GHSA-698v-4r3x-3vcv](https://github.com/advisories/GHSA-698v-4r3x-3vcv), [GHSA-r825-w8mm-5pxw](https://github.com/advisories/GHSA-r825-w8mm-5pxw), [GHSA-587h-7wmj-h5pm](https://github.com/advisories/GHSA-587h-7wmj-h5pm), [GHSA-9jrq-w75r-8gcw](https://github.com/advisories/GHSA-9jrq-w75r-8gcw), [GHSA-rq7h-c2jc-7f22](https://github.com/advisories/GHSA-rq7h-c2jc-7f22), [GHSA-fx2h-pf6j-xcff](https://github.com/advisories/GHSA-fx2h-pf6j-xcff). These affect reachable development servers and editor or filesystem integrations. Serve compiled static output in production. During the deferral, restrict developer listeners to approved machines and interfaces and restrict editor integrations.
- esbuild [GHSA-67mh-4wv8-2f99](https://github.com/advisories/GHSA-67mh-4wv8-2f99) covers its development server. Credentials stay outside dev root and assets. A patched application build alone cannot remediate a separately exposed development server.
- Backend `glob` 13.0.6 and 10.5.0, `minimatch` 10.2.6 and 9.0.9, and `tmp` 0.0.33 are used by developer tooling. Full coverage of the recorded ranges needs glob 14.0.6+, minimatch 11.0.8+ and tmp 0.2.6+. These cross current major or pre-1.0 compatibility bounds and require targeted tooling validation. The cited findings are [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c), [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4), [GHSA-52f5-9888-hmc6](https://github.com/advisories/GHSA-52f5-9888-hmc6), [GHSA-ph9p-34f9-6g65](https://github.com/advisories/GHSA-ph9p-34f9-6g65). Use trusted build and test inputs and keep development dependencies off runtime hosts.

After approval, compare the lockfile diff, run lint and TypeScript, both frontend builds, the full frontend unit suite and focused authenticated, anonymous, protected navigation, cross-tab refresh and mixed-scope browser flows. Verify that release output contains no development server or editor integration before accepting production exposure.
