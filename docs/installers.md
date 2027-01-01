# Native installers and stable updates

## Current availability

The public [0.14.1 Windows preview](https://github.com/PatilPranav13-coder/Engineering-studios/releases/tag/v0.14.1-preview.1) is an unsigned portable ZIP. Keep the extracted directory together. It has no automatic update service. A Windows MSIX and a macOS PKG require separate release signing identities. The packaging checks below do not publish a new release or install anything on the build machine.

Starting with 0.14.4, **Help → Software updates** shows the installed version. Development and portable builds offer a link to the project's GitHub Releases page. The link opens in the default browser only when selected. Automatic checks are off by default. The regular CAD, recovery and solver workflows work offline.

## Native packaging check

Use the normal setup steps in the [README](../README.md) on Windows x64 or the target Mac. Install the Windows SDK including the x64 MakeAppx tool, or the Apple command line tools on macOS. Have space for the packaged application, a temporary copy, an extracted copy and the installer. From the repository root run

```sh
npm run package
npm run installer:verify
```

Use `npm.cmd` in Windows PowerShell if necessary. The verification command builds an unsigned test installer in `.artifacts/<version>/installer-check/<platform>`. It unpacks it in a temporary directory and compares file contents, executable permissions and symlink destinations with the application payload. The Windows test package uses a separate identity. CI runs the native tools and the update dialog smoke test on both operating systems. This exercises packaging and extraction. OS installation, Gatekeeper, trust and upgrade testing require separate signed builds. Do not distribute the test files or change OS trust settings to run them.

## Creating a signed release

Work on a trusted native machine with the reviewed commit checked out. Start with a clean build and successful CI for that exact revision. Run `npm run installer:signed` on each target after `npm run package`. Keep credentials in the operating system's signing store. Do not put private keys, passwords or signing profiles in the repository. The signing command uses temporary copies and writes the release files to `release/<version>/signed/<platform>`. It refuses to replace a previously signed output directory.

### Windows x64

Set `STUDIO_WIN_CERT_SHA1` to the 40-character thumbprint of the code signing certificate in the current user's Personal store. The thumbprint selects the certificate. The Windows build uses the system .NET Framework compiler and Windows Runtime metadata to build a small deployment helper. SignTool signs the application executable, helper and MSIX with SHA-256 and a timestamp. The script obtains the publisher subject from the certificate and verifies signatures before generating the feed. Keep the publisher subject and package identity stable across releases. The Windows package version maps major.minor.patch to (major + 1).minor.patch.0, so application 0.14.4 maps to MSIX 1.14.4.0. The stable feed uses that same package version.

See [Microsoft's MSIX packaging guide](https://learn.microsoft.com/en-us/windows/msix/package/create-app-package-with-makeappx-tool), [version numbering](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/app-package-requirements) and [SignTool guidance](https://learn.microsoft.com/en-us/windows/msix/package/sign-app-package-using-signtool).

### macOS

Use Developer ID Application and Developer ID Installer certificates from the same Apple team. Set `STUDIO_MAC_APPLICATION` and `STUDIO_MAC_INSTALLER` to their full signing identity names, including the team ID. Set `STUDIO_NOTARY_PROFILE` to an existing notarytool keychain profile. Build on the intended CPU architecture. The packaging script signs the assembled app including its solver binaries, submits the app for notarization, staples the ticket, checks the app and creates the updater ZIP. It builds a signed PKG for /Applications, submits that package, staples it and checks the extracted app. Apple submissions require network access. See [Apple's notarization guidance](https://developer.apple.com/documentation/security/notarizing-macos-software-before-distribution).

## Release checks

1. Use clean test accounts to install the signed MSIX and PKG. Check the displayed publisher, start the app while offline, save and reopen a project, interrupt an unsaved test session and solve a drone arm using the bundled Python runtime. Confirm normal and software rendering. Check uninstall and user data retention independently.
2. Check file digests against the platform SHA256SUMS files. For each platform include the installer, JSON index, checksum list and on Mac the signed ZIP. The JSON points at versioned assets under a release tag of the form `v0.14.4`. Attach the entire set for every supported architecture before promoting a stable release. Keep the prior release available for rollback planning. The scripts do not create or promote GitHub Releases.
3. On a prior signed install, select **Help → Software updates → Check and download**. Verify the new version after a normal quit and relaunch. Repeat with **Enable automatic checks**, then with checks disabled and with the network unavailable. Test the upgrade with a pending unsaved project and verify that normal discard protection and recovery work. Confirm the user can keep working during download. Check that a damaged asset fails verification and the working copy remains available.

Both platforms use the feed under this repository's latest stable release. Mac uses the [Electron native updater](https://www.electronjs.org/docs/latest/api/auto-updater) with a [Squirrel static JSON feed](https://github.com/Squirrel/Squirrel.Mac#update-file-json-format).

GitHub can redirect downloads to temporary URLs without an MSIX extension. On Windows the app downloads the exact versioned asset through approved GitHub hosts to a temporary local file. It checks size and SHA-256. The helper rechecks the digest, package identity, publisher, architecture and newer version before submitting the file to [Windows package deployment](https://learn.microsoft.com/en-us/uwp/api/windows.management.deployment.packagemanager.addpackagebyuriasync) with deferred registration. Windows enforces package signature checks. The checksum detects download errors and cannot establish publisher trust by itself. The installer verification job uses a separate test identity and stops before deployment.

The setting is stored in the user's local profile. Turning it off stops future automatic checks. It does not cancel an update already in progress. The application does not call a forced restart or send project contents to the update service.
