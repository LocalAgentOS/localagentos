# Maintainer preparation notes

This file describes publication and intake gates. It does not announce a
public release, open contribution intake, or authorize registry publication.

## Before public launch

1. Keep branding and non-code artwork out of the public tree until separate
   rights and provenance review is complete. Do not add a README banner or
   social-preview image without that review.
2. After repository visibility changes to public, enable and verify GitHub
   private vulnerability reporting before announcing a public release or
   accepting vulnerability reports. The feature is not enabled by
   `SECURITY.md` or repository creation.
3. Designate and monitor a conduct-reporting and enforcement route, and
   document a fair review process before opening public contribution intake.
4. Confirm the repository's release checklist and review the complete staged
   tree for private data before every release.

## Candidate verification

1. Verify `MANIFEST.txt` against the exact publication tree.
2. Run `npm test`, `npm run check`, and `npm pack --dry-run` under Node.js 24.
   Confirm `package.json` remains `private: true` unless npm publication is
   separately authorized.
3. Review the software-license attribution, DCO sign-off, security-reporting
   status, and Code of Conduct enforcement route.
4. Record the exact file list and commit identity used for each publication.

Do not claim semantic result verification, broad provider support, or model
independence from request-format tests alone.
