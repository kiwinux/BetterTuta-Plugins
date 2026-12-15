# Contributing a plugin

This repository holds the [plugin catalog](README.md#plugin-gallery), package source and documentation. For desktop or runtime changes, see [BetterTuta’s contribution guide](https://github.com/kiwinux/BetterTuta/blob/main/CONTRIBUTING.md). Send sensitive findings through [private reporting](SECURITY.md).

## Prepare a package

1. Read the [review guidelines](docs/review-guidelines.md). Pick a stable lowercase plugin ID and create `plugins/<id>/`. For an update, keep the existing ID.
2. Add the [manifest and entry files](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-development.md#plugin-packages). Keep all required source and assets inside the package. Include a short single-line summary, version and tested Tuta versions.
3. Explain installation, activation, settings, required software, access and limitations in the package’s `README.md`. Use sample content in screenshots. Follow the [media layout](docs/catalog.md#repository-layout).
4. Describe each permission and external destination. Mention data that can leave the device, the trigger, and how users control it. List changes to access in the release notes.
5. Increment `version` when publishing changed code or metadata. Keep setting keys stable where possible. Explain any migration or change to stored data.

## Test locally

Use [a separate desktop profile](https://github.com/kiwinux/BetterTuta/blob/main/docs/build.md#run-an-isolated-profile) with a local catalog. From the root of this repository run the generator with Node.js.

```sh
node scripts/build-catalog.mjs
git diff -- catalog.json
```

- Check the name, icon, summary, compatibility and detail view. Install from **Browse plugins** and confirm the new plugin starts disabled.
- Enable, use, disable, re-enable and remove the plugin. Check for duplicate controls, handlers and errors in the console.
- For updates, install the prior version first. Check settings, the enabled state and any required reload or restart. Exercise the behavior on each Tuta version you claim.
- Test missing dependencies and declined access where applicable. For UI changes check keyboard access, themes, long translations and reduced motion.
- For documentation-only changes, check the links and previews. Leave package versions and the generated catalog unchanged.

## Submit for review

Open a pull request with the package, any documentation and the generated index changes together. Describe the user benefit, version, tested platforms and Tuta versions, dependencies, data access and remaining limits. Include instructions to reproduce the checks. Use sample messages when illustrating mail features.

Maintainers follow the [publication procedure](docs/catalog.md#publishing-a-plugin). A plugin release does not require a desktop rebuild.

[Plugin gallery](README.md) · [API reference](https://github.com/kiwinux/BetterTuta/blob/main/docs/plugin-api.md)
