# General Overview

## Version tag conventions

Model URLs in `packages/react-native-executorch/src/models.ts` are built from
`BASE_URL` plus one of two tag constants defined in the same file:

- `NEXT_VERSION_TAG` — the **in-development** tag (`resolve/v${MAJOR}.${NEXT_MINOR}.0-dev`). Models
  whose files are new or re-exported for the upcoming release point here; only
  `main` and nightlies read it.
- `VERSION_TAG` — the **latest published stable** tag (`resolve/v${MAJOR}.${MINOR}.0`). Models
  whose files last changed in a shipped release stay here, so a release does not
  repoint URLs whose artifacts did not change.

Both are plain string literals, independent of `LIB_VERSION` in `src/fetcher/telemetry.ts`.

> [!CAUTION]
> These constants were renamed **and their meanings swapped** in v0.10. Before
> that they lived in `src/constants/modelUrls.ts` / `src/constants/versions.ts`,
> were derived from `LIB_VERSION`, and `VERSION_TAG` meant the _in-development_
> tag while `PREVIOUS_VERSION_TAG` meant the published one. Today `VERSION_TAG`
> is the **published** tag and `NEXT_VERSION_TAG` is the in-development one.
> Editing `VERSION_TAG` by analogy with the old docs repoints every already
> shipped model URL.

Anything that must stay pinned to a specific older HuggingFace tag (e.g.
deprecated aliases whose files were removed in a later release) should hardcode
`resolve/v{MAJOR}.{MINOR}.{N}` directly in `models.ts` rather than reusing
`VERSION_TAG`.

To verify every URL resolves, run
`node packages/react-native-executorch/scripts/check-model-urls.mjs`. CI runs it
on every push to a `release/**` branch.

## HuggingFace artifacts

The library resolves models from HuggingFace by **tag**, so publishing a `.pte`
to a model repo's `main` changes nothing for users until a tag points at the
commit holding it.

During a development cycle, every HuggingFace bump creates the repo's
`v{MAJOR}.{NEXT_MINOR}.0-dev` tag at the new commit, or moves it if it exists,
and the model's URL in `models.ts` points at `NEXT_VERSION_TAG`.

**Every minor/major release tags every model repo referenced from `models.ts`**,
not only the ones that changed. Step 13 of the release renames
`NEXT_VERSION_TAG` to `VERSION_TAG`, which points every URL at the new tag; a
repo without it would 404.

For every model repo:

1. If its files changed this cycle, tag the commit its `-dev` tag points at,
   after confirming the checksums match what was exported locally.
2. If they did not change, tag the commit its current `VERSION_TAG` tag points
   at (not `main`, which may hold unreleased files).
3. Create the `v{MAJOR}.{MINOR}.0` tag, e.g. `HfApi().create_tag(repo_id, tag=..., revision=...)`. Leave the `-dev` tag in place for older nightlies.
4. Read the tag back and confirm it resolves to the intended commit.

> [!CAUTION]
> Once `v{MAJOR}.{MINOR}.0` is published on npm, its HuggingFace tag is never
> moved: that would change the model for every `{MAJOR}.{MINOR}.*` user, and
> other apps may link to it too. A change that would break released apps gets
> the repo's next `v{MAJOR}.{MINOR}.{N}` tag (`.1`, `.2`, ...) instead; see
> [Patch release](#patch-release).

Model card `README.md` files are generated from the repo tree and its
`config.json` files; the standard and the generated/free section split are
documented in
[react-native-executorch-spec](https://huggingface.co/software-mansion/react-native-executorch-spec/blob/main/MODEL_CARD.md).

## Native libs release

`scripts/download-libs.js` downloads the prebuilt native libraries at install
time from the GitHub Release tagged `v${nativeLibsVersion}-libs`, with
`nativeLibsVersion` pinned in the core `package.json` and versioned
independently of npm. If that release or any of its assets is missing, every
consumer's `postinstall` fails.

A new libs release is needed whenever a prebuilt binary changes (ExecuTorch,
a backend, OpenCV). Whoever changes the native build creates it:

1. Pick a new version; a published `-libs` release is never re-uploaded.
2. Stage the built libraries in `third-party/`, set `nativeLibsVersion` to the
   new version, and run `./scripts/package-release-artifacts.sh` from the
   package root.
3. `gh release create v{LIBS_VERSION}-libs dist-artifacts/*`, not as a draft. A
   published release cannot be changed, so upload only a directory that
   `node scripts/check-release-artifacts.js <dir>` passes, assets copied from an
   earlier release included; the packaging script runs it on its own output.
4. Confirm a clean install of the package downloads every asset.
5. Only then merge the `nativeLibsVersion` bump to `main`, and to the release
   branch **before** it is tagged.

## Minor/major release

The release process of a new minor or major version consists of the following steps:

0. Decide the target version `{MAJOR}.{MINOR}.0`. After a minor release `main` is set to `{MAJOR}.{NEXT_MINOR}.0`, so for a major it will not match: set `version` in `packages/react-native-executorch/package.json`, `LIB_VERSION` in `packages/react-native-executorch/src/fetcher/telemetry.ts` and `NEXT_VERSION_TAG` in `models.ts` (with `-dev`) to the target in one PR on `main`, and give the changed repos the matching `-dev` tag.
1. On `main`, confirm every model URL in `packages/react-native-executorch/src/models.ts` that should ship in this release points at `NEXT_VERSION_TAG`. Tag **every** model repo `v{MAJOR}.{MINOR}.0`, see [HuggingFace artifacts](#huggingface-artifacts), then drop `-dev` from `NEXT_VERSION_TAG`.
2. Check these three together: `version` is `{MAJOR}.{MINOR}.0` (the core publish workflow reads it), `LIB_VERSION` is `{MAJOR}.{MINOR}.0`, and `NEXT_VERSION_TAG` is `resolve/v{MAJOR}.{MINOR}.0`.
3. If the release needs new native libs, create them now, see [Native libs release](#native-libs-release).
4. If any of the above required changes, commit them on `main` with the message 'Release v{MAJOR}.{MINOR}.0'.
5. Create a new release branch `release/{MAJOR}.{MINOR}` from `main` and push it to the remote.
6. Confirm the `v${nativeLibsVersion}-libs` GitHub Release exists and is not a draft.
7. Confirm `node packages/react-native-executorch/scripts/check-model-urls.mjs` passes on the release branch (the Model URLs workflow runs it on push).
8. Stability tests are performed on the release branch and all fixes to the new-found issues are pushed into the main branch and cherry-picked into the release branch. This allows for further development on the main branch without interfering with the release process.
9. Once all tests are passed, tag the release branch with proper version tag `v{MAJOR}.{MINOR}.0` and run the core publish workflow with `release-type: latest`. It takes a `dry-run` input; a dry run builds and packs without publishing, which is worth doing first since a failed publish cannot be taken back:
   - [npm publish (core)](https://github.com/software-mansion/react-native-executorch/actions/workflows/npm-publish.yml)
10. Move the `legacy` dist-tag on npm to the previous minor line, for the core package:

    ```
    npm dist-tag add react-native-executorch@{PREV_MAJOR}.{PREV_MINOR}.{HIGHEST_PATCH} legacy
    ```

    Use the previous line's **highest published patch**, not its `.0`. The
    workflow only publishes under one dist-tag and never moves `legacy` to the
    outgoing line, so skipping this step leaves it on whichever release last set it.

11. Create the release notes on GitHub: "Generate release notes" against the previous minor's tag, then edit.
12. Create versioned docs **before** anything with next-version docs lands on `main`: from repo root run `(cd docs && yarn docs:version {MAJOR}.{MINOR}.x)` (the 'x' part is intentional and is not to be substituted), set `lastVersion` in `docs/docusaurus.config.js` to `{MAJOR}.{MINOR}.x`, and confirm `(cd docs && yarn build)` passes (it fails on broken links). Create a PR with the updated docs.
13. Bump `main` to the next development cycle in a single PR:
    - Bump `version` in `packages/react-native-executorch/package.json` to `{MAJOR}.{NEXT_MINOR}.0`. Leave `nativeLibsVersion` alone; it names the GitHub artifacts release that exists today, and moving it ahead breaks every consumer's `postinstall`.
    - In `models.ts`, rename `NEXT_VERSION_TAG` to `VERSION_TAG`, keeping its value at `resolve/v{MAJOR}.{MINOR}.0` (the version just published). This repoints every model URL at the new tag, which is only safe because step 1 tagged every repo; confirm with `check-model-urls.mjs`.
    - Do **not** add `NEXT_VERSION_TAG` back yet. Exactly one of the two constants exists at a time: whichever has no reader fails `noUnusedLocals`. The first model re-exported for the next release declares `NEXT_VERSION_TAG = 'resolve/v{MAJOR}.{NEXT_MINOR}.0-dev'` and points its own URL at it; the rest stay on `VERSION_TAG`.
    - Bump `LIB_VERSION` in `packages/react-native-executorch/src/fetcher/telemetry.ts` to match. A unit test asserts it equals the package version, so a missed bump fails CI rather than mislabelling every download event for the release.
    - Commit with the message 'Bump version to v{MAJOR}.{NEXT_MINOR}.0'.
14. Update README.md with release video, if available.
15. Update README.md links to release branch.
16. Announce: blog, social, Discord, and the changelog on swmansion.com.

### Major release only

- Migration guide in the docs and a breaking-changes list in the release notes.
- Updated minimum React Native (`peerDependencies`) and Expo, and the compatibility table in the docs.
- Deprecated APIs removed.
- Docusaurus: version dropdown, and which older versions stay listed in `docs/versions.json`.

## Release candidates

Set `version` and `LIB_VERSION` to `{MAJOR}.{MINOR}.{REVISION}-rc.{N}`, tag `v{MAJOR}.{MINOR}.{REVISION}-rc.{N}`, and run the publish workflow with `release-type: latest` and `dist-tag: next`. The workflow refuses to publish a prerelease under `latest` or `legacy`.

## Patch release

After the release branch is created and the version is published to npm we only allow for bug fixes and other critical changes to be included into the release branch. For this purpose we use git `cherry-pick` command.

> [!CAUTION]
> Those changes should NOT include documentation changes, as they would be released automatically on the PR's merge and before the code changes are live. Instead create a separate PR with doc changes according to the [Docs update](#docs-update) section.

A patch never moves an existing HuggingFace tag. If it needs new model files, tag those repos with their next unused `v{MAJOR}.{MINOR}.{N}` (independent of the npm patch number) and hardcode it in the affected URLs.

1. Create a PR with the fix to the `main` branch.
2. Once the PR is merged, create a new branch off `release/{MAJOR}.{MINOR}`, cherry-pick the relevant commits from `main`, and open a PR targeting `release/{MAJOR}.{MINOR}`.
3. Once the PR is merged, bump `version` in the core `package.json` and `LIB_VERSION` in `src/fetcher/telemetry.ts` to `{MAJOR}.{MINOR}.{REVISION}` (no `v`).
   Commit with a message 'Release v{MAJOR}.{MINOR}.{REVISION}'.
4. Confirm the `v${nativeLibsVersion}-libs` GitHub Release exists and `check-model-urls.mjs` passes.
5. Tag release branch with proper version tag `v{MAJOR}.{MINOR}.{REVISION}` and run the publish workflow, dry run first:
   - [npm publish (core)](https://github.com/software-mansion/react-native-executorch/actions/workflows/npm-publish.yml)

   Use `release-type: latest` for the newest line and `legacy` for the previous one.
   An older maintenance line takes its own `dist-tag`, e.g. `v0-8`.

6. Create release notes on GitHub.

## Permissions and rollback

- The publish workflow uses npm trusted publishing (OIDC) from the `deployment` environment. Manual `npm dist-tag` and `npm deprecate` need a package maintainer (`npm owner ls react-native-executorch`) with 2FA.
- A broken release is never unpublished. Run `npm deprecate react-native-executorch@{VERSION} "<reason>"`, point `latest` back at the last good version with `npm dist-tag add` if needed, and ship a patch.

## Docs update

We are using docusaurus with docs versioning. By default when merging PRs with docs changes to the main branch, a GitHub workflow is started to publish the docs. For this reason those changes should be merged only once the related changes are released.
When updating docs the following steps should be considered.

1. Update the desired doc pages.
2. Check if the changes are applicable to past versions, if so make the same updates to the correct files in versioned docs inside `react-native-executorch/docs/versioned_docs/version-{MAJOR}.{MINOR}.x`.
3. Create a PR to the main branch.
