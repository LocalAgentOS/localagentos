# Contributing

These contribution requirements apply to LocalAgentOS contributions. Public
contribution intake is not yet open.

## Before proposing a change

1. Keep changes focused and describe user-visible behavior, authorization effects,
   and data handling.
2. Do not include personal data, credentials, conversation transcripts, private
   paths, model files, or private configuration in patches or public issues.
3. Preserve Core orchestration, Sentinel authorization, Nexus execution-time
   checks, and Pulse verification boundaries. Do not add an unrestricted shell
   or generic write capability.
4. Add synthetic tests for success and denial paths where behavior changes.
   Run `npm test` and `npm run check`.
5. Identify copied code, binaries, models, fixtures, or other third-party
   material and provide its source and license before proposing its inclusion.

## Developer Certificate of Origin

Each commit in a contribution must include a `Signed-off-by` line certifying
the Developer Certificate of Origin (DCO) version 1.1. Add it with
`git commit -s`; use a contributor identity and email address they are willing
to make part of the public Git history. Do not sign off for another person.
The DCO text is available at
[developercertificate.org](https://developercertificate.org/).

The DCO is a contribution certification; it does not identify the project
copyright holder. The project has not named a legal entity or individual
copyright owner. DCO sign-off is not yet enforced by repository settings or
automation.

## Review

Pull requests should explain the change, test evidence, privacy impact, and
any licensing or attribution changes. Reviewers may request revisions or
decline changes that exceed the preview's scope. See [SECURITY.md](SECURITY.md)
for the current security-reporting status and [third-party notices](docs/third-party-notices.md)
for material and attribution boundaries.
