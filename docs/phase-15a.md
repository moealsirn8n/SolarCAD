# SolarCAD source and build verification

## Release baseline

The branch `codex/release-15a` starts from `fceb267`. Commit `a01c95a` preserves the panel capacity preview, model changes, array rearrangement and rectangular roof fitting. Use the full commit ID from `git rev-parse HEAD` to identify the revision under review. A branch can advance after a test.

## Protect a checkout

Install Git, tar, Node 22.22.0 and npm 10.9.4. The local hook requires only Git and Node. Before enabling it, check for an existing hook path or custom pre-commit hook and integrate the command there if needed.

```sh
git config --local core.hooksPath .githooks
npm run source:check
node --test tests/source.test.mjs
```

The hook reads the Git index, including partial changes. It rejects local configuration, common backup and upload paths, generated output, unexpected links, credential patterns and missing npm dependency digests. It compares files with long credential values in the local environment file when available. Errors identify files without printing matched values. Review staged changes for confidential data the patterns cannot identify, including customer names, drawings and media. A local hook can be bypassed. CI repeats the check on a checkout.

Keep credentials, project data, customer files, local database dumps, generated reference sheets and test artifacts out of source. The root and exporter Docker builds have separate ignore files. Use the [release and recovery guide](phase-14.md) for database and asset recovery.

## Verify a revision

```sh
git status --short
git rev-parse HEAD
npm run release:reproduce
```

The command reads committed HEAD even when a local edit is present. It extracts a Git archive into two empty temporary directories, runs independent locked installs, generates fresh local settings and builds the workspaces. The first copy runs the unit and release suites and regenerates the OpenAPI specification and web client types. If those files drift, run `npm run api:generate` in the development checkout and review both diffs.

The command compares file paths and SHA-256 digests for every emitted API, web and admin file. On success it writes `.local/reproduce-<commit>.json` with the toolchain, platform, revision and file digests. Only compare runs on the same platform and toolchain. This check covers application outputs. Container timestamps, provenance, database contents and production settings are outside that comparison.

Docker base images and dependent services use digest pins. The exporter uses hashed Linux wheels for Python 3.12. When changing a dependency, update its lock data, review the source and rerun all checks. For staging, use the [Phase 14 commands](phase-14.md) with a distinct candidate image name. The candidate API reports the Git revision unless a build ID is explicitly supplied. Build from a clean checkout before relying on that label.

GitHub runs the source checks, clean builds, service checks, browser tests and benchmarks on pushes and pull requests. Check the Actions run for the exact commit and its build summary. The separate upgrade and rollback exercise requires a manual dispatch with a compatible prior revision.

## Recover source

Create a new backup filename for each checkpoint. In PowerShell, from the SolarCAD root, use a directory outside the tracked source tree or the ignored local directory.

```powershell
New-Item -ItemType Directory -Force .local/backups | Out-Null
$bundle = ".local/backups/solarcad-$(git rev-parse HEAD).bundle"
git bundle create $bundle --branches --tags
git bundle verify $bundle
git bundle list-heads $bundle
```

To recover, clone the bundle into an empty location with `git clone -b codex/release-15a <bundle> <new-folder>`. Compare the recovered commit with the recorded ID and run the build check there. A same-disk backup helps with accidental edits. Keep a separate authorized copy for disk failure. Bundles contain committed history and exclude uncommitted files, credentials in ignored files, databases and uploaded assets.
