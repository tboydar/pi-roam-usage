# Changelog

## Unreleased

- Ready to publish to npm as `pi-roam-usage` 0.1.0: the package is no longer private and ships only `plugin/`,
  `README.md`, `CHANGELOG.md` and `LICENSE`. Not published yet; README explains installing from npm once it is, and
  switching from the GitHub source.

## 0.1.0

First release on its own, split from [jan-bures/pi-roam-plugins](https://github.com/jan-bures/pi-roam-plugins)
(`usage`, at commit `b8b2aee`).

- Named `tboydar.usage`. It keeps its own settings and counts, starting when it is installed.
- Reads a usage dashboard of your own, when you enter its address: every subscription's limits, and reset vouchers with
  their expiry.
- A second tool for agents, `dashboard`, with its own switch.
- In Traditional Chinese (zh-TW) too.
