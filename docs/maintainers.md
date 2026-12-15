# Maintainer preparation notes

This file describes publication and intake gates. It does not announce a
public release, open contribution intake, or authorize registry publication.

## Publication and maintenance

1. The approved standalone LA vector is authorized for project display. Review provenance and wording before adding other artwork.
2. GitHub private vulnerability reporting is enabled. Verify maintainer notification delivery and monitor incoming reports.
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
