# Frontend refactor factory

The factory delivers one web journey per branch. Node and Git run the scope checker without packages. Use the repository frontend toolchain for the application. The checkout includes the role definitions and both demonstration briefs.

## Demo

1. Check out `demo/frontend-agent-factory` and run `node factory/run.mjs list`.
2. Compare `origin/main...origin/factory/01-foundation` to show the reusable roles, workflow and contract. Compare `origin/factory/01-foundation...origin/factory/02-customer-home` for the customer pilot and `origin/factory/02-customer-home...origin/factory/03-outbound-queue` for reuse on a different role.
3. Run `node factory/run.mjs show customer-home`. At the customer branch tip run `node factory/run.mjs check customer-home origin/factory/01-foundation`; at the queue tip run `node factory/run.mjs check outbound-queue origin/factory/02-customer-home`. Each check compares the working tree to the supplied slice base, including staged and untracked files.
4. Start the normal dev web application. Use a seeded customer on /customer, then an outbound agent on /outbound. Compare 375 px and laptop widths. Review the acceptance items printed by show. See docs/testing/test-plan.md for the seeded environment.

## Run the next slice

In Claude Code ask the frontend-orchestrator to run a named slice. With another agent host, assign the same role files explicitly. The Node CLI inspects briefs and enforces file scope; the agent host drives delegation. Create a brief in slices.json on a design branch before cutting its implementation branch. Use a unique id, one journey, a requirements reference, exact permitted frontend files, observable acceptance items and check commands. Keep the brief fixed through implementation; review scope changes separately.

| Stage | Owner | Evidence sent to next stage |
|---|---|---|
| Intake | ba-planner | BRD ids, actor, route, current behavior and boundary |
| Design | frontend-designer | Interaction order, responsive states, acceptance criteria and decision record |
| Build | frontend-builder | Patch on a slice branch, base commit, changed paths |
| Verify | test-engineer | Scope result, focused tests, build and browser evidence, including missing checks |
| Review | reviewer | Independent findings mapped to acceptance items; return defects to builder |
| Publish | merge-steward | Branch comparisons, validation results, known limitations and PR for human review |

Retain the brief, base/head, outcomes and limitations in the PR. Limit context to one slice; use seeded data. Keep backend changes, dependency drift, secrets and production customer records outside the patch. For rollback revert the affected slice commit, checking dependent slices first.

## Next journeys

Apply the same workflow to request confirmation, inbound verification expiry with a dirty form, outbound case transitions, report loading and audit export, then assistant unavailable/streaming states once its contract is ready. Validate each against the matching approved slice design and role. Measure escaped regressions, revision cycles and elapsed time per slice. Compare the customer pilot with the outbound run before expanding automation.
