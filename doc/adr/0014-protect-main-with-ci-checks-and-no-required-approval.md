# 14. Protect main with CI checks and no required approval

Date: 2026-12-21

## Status

Accepted

## Context

The platform team's Production Readiness Checklist requires a secure repository setup. Its guide "How to Set Up a GitHub Repository Securely" asks for a pull request with at least one approval, required status checks, Code Owner review, and no bypass for admins.

Until now `main` in this repository needed a pull request, but no approval and no passing checks. The infra repository `a2j-justiz-termin-service-infra` had no branch protection. In both, admins and the A2J team could bypass the rule against force pushes.

GitHub does not let the author of a pull request approve it. Required approvals would therefore stop committers from merging their own pull requests.

## Decision

Committers can approve their own pull requests: `main` requires **no approval**. Everything else from the guide applies.

- Changes reach `main` only through a pull request.
- The pull request must pass the required checks and be up to date with `main`:
  - this repository: `checks`, `build-image` and the four `e2e (…)` shards of `.github/workflows/pipeline.yml`
  - infra repository: `check-format`, `kube-score (staging)`, `kube-score (production)` and `secrets-check`
- Review comments must be resolved before merging.
- The rules apply to admins as well. Nobody can force-push to `main` or delete it.
- In the infra repository the rules are a ruleset that the GitOps app `digitalservice-gitops-a2j` may bypass, because the pipeline's deploy jobs push image bumps directly to `main`.
- Only workflow runs on `main` can use the GitHub environment `production` and its secrets.
- `.github/CODEOWNERS` names the team `@digitalservicebund/a2j-justiz-termin-service`, so reviews are requested from the team.

## Consequences

- A change can reach production without a second person looking at it. Asking for a review stays the author's call.
- This deviates from a MUST of the Production Readiness Checklist. The deviation has to be stated when the checklist is reviewed for go-live, and revisited if the team grows or the customer asks for the four-eyes principle.
- The required check names follow the job names. Renaming a job or changing the e2e shards needs the branch protection updated as well, or pull requests wait for a check that never runs.
