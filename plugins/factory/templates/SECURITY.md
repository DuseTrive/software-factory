# Security

## Report a vulnerability

Tell the owner privately (not in a public issue). Include what you found, how to reproduce it, and what it could expose. Expect an answer within a few days.

## What is protected

- Secrets stay out of the repository and out of agent sessions (`.gitignore`, the settings deny list, a secret scan on every commit and in CI).
- Locked decisions and the guard change only with the owner's written approval.
- Third-party tools are installed only after a scan, at a pinned commit.

## Not yet

List what is known to be missing. Keep it honest: a short true list beats a long claim.

## Dependencies

Dependabot checks them daily; a high-severity alert is fixed before the next merge.
