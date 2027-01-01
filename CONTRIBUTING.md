# Contributing to Engineering Studio

The first workflow to try is an isolated drone arm. Open an example or import a solid, assign a material, fix the attachment, apply motor thrust, check stress and vibration, then export the part. You can help by reporting where the workflow becomes confusing or by reproducing a calculation.

## Report a problem

Use the [issue templates](https://github.com/PatilPranav13-coder/Engineering-studios/issues/new/choose). A short sequence that works from a new document is usually more useful than an entire assembly. Share only examples, images and measurements you have permission to publish. Remove personal paths, confidential design data and credentials. A synthetic part such as a plain beam is often sufficient.

For a numerical discrepancy, give the coordinate system, units, material, exact load and constraints. Identify the quantity and sample location. Include the mesh settings and all convergence rows. If available, give the reference calculation, the underlying assumptions and how to reproduce it. Keep simulated, analytical and measured evidence separate. If you ran a usability session, report anonymised observations from the [arm pilot](docs/pilot/README.md).

## Work from source

Follow the [setup instructions](README.md#launch-from-source). Use Node.js 26 and the checked-in npm lockfile. On Windows use `npm.cmd` if PowerShell blocks the npm script. Keep local signing credentials, private models and generated build directories out of Git.

Create a branch from main for a focused change. Include the problem, a way to reproduce it, your approach, remaining limitations and test results in the pull request. For a visible change include a screenshot from an example project. Mention the operating systems and graphics modes actually tested.

| Change | Checks |
| --- | --- |
| All code | `npm test` and `npm run build` |
| CAD and desktop UI | `npm run smoke` and `npm run smoke -- --software` |
| Static analysis and arm workflow | `npm run test:analysis` and `npm run smoke -- --arm` |
| Vibration, thermal and buckling | `npm run test:physics` |
| Flow | `npm run test:flow` and `npm run smoke -- --flow` |
| Motion history | `npm run smoke -- --trajectory` |
| Recovery and version checks | `node tests/recovery.mjs` and `node tests/updates.mjs` |
| Desktop packaging | `npm run package` then `npm run installer:verify` on the target OS |

Build before starting desktop tests. The desktop tests use disposable profiles. The recovery test deliberately interrupts its own process. See the [installer guide](docs/installers.md) before testing a package. Do not upload unsigned test installers as releases.

## Preserve project and result integrity

- Keep old projects readable. Add round-trip and invalid-input tests when changing saved data. Keep computed result fields separate from user-entered readings.
- Check that editing a part, material, mesh or boundary condition cannot present an old result as current.
- For solver changes, include a reproducible comparison, units and justified error tolerances. Keep the [independent solver comparison](tests/compare_ccx.py) independent. Document the limits of a benchmark.
- Keep manual modelling and the local solver usable without an account or network. Do not send project data to a new service implicitly.
- Record the origin and terms of any added dependency or asset. Review [third-party notices](NOTICES.md) before changing distribution.
