# Stand-In

Read [project rules](docs/RULES.md) and [architecture](docs/ARCHITECTURE.md) before changing this repository.
Document significant feature work and verification steps in the [handoff](docs/HANDOFF.md) before implementing them. Record the final outcomes in [status](docs/STATUS.md).

Use readable TypeScript, apply SOLID where it reduces coupling, and reuse the core across desktop and server. Run the tests that cover changed behavior during development. Before pushing, run the CI baseline and the affected Playwright specs for any user-facing changes. Keep live WhatsApp and provider verification distinct from mocked tests in [status](docs/STATUS.md).
