# Releasing

GitHub Actions builds releases ([.github/workflows/release.yml](../.github/workflows/release.yml)) on a Windows runner, using `scripts\build.ps1`.

1. Bump `version` in `server/Cargo.toml`, and run `cargo check` in `server/` so `Cargo.lock` picks it up. Commit as "Release v*version*".
2. Tag that commit with the same version and push both:

   ```powershell
   git tag -a v0.4.0 -m "v0.4.0"
   git push origin main v0.4.0
   ```

The workflow runs the tests, builds the installer, and creates the `v0.4.0` release with `MIESCVolunteerCheckIn-Setup-0.4.0.exe` attached. It takes about 10 minutes. The release notes list the commits since the last release, and you can edit them on GitHub afterwards.

If the tag doesn't match the version in `Cargo.toml`, the workflow stops before building and no release is created.

To test a build without releasing, run the **Release** workflow by hand from the Actions tab. The installer is attached to the run as an artifact.

Use a new minor version (0.4.0 to 0.5.0) for new features and a new patch version (0.4.0 to 0.4.1) for fixes only.
