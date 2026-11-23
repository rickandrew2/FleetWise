# Claude Compatibility Instructions

@AGENTS.md

The canonical FleetWise engineering contract is [`AGENTS.md`](AGENTS.md). Read and
follow it before working in this repository.

Claude may load the relevant modules in `.claude/rules/`, specialist definitions
in `.claude/agents/`, and skills in `.github/skills/` when their triggers match the
task. These supporting files may add execution guidance but cannot override
`AGENTS.md`, weaken security or testing requirements, or expand the requested
scope.

Do not create milestone documents, `.github/prompts/` records, or `memory.md`
entries unless the user explicitly requests a justified persistent artifact.
