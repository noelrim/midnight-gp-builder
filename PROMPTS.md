# Prompts

## 1) Extract generic steps + actors and diff vs catalogs

You are given a source document and two catalogs: a steps catalog and an actors catalog. Your goal is to extract generic steps and actors from the document, normalize them, and diff them against the existing catalogs.

Input:
- Document text
- Steps catalog (JSON/CSV with fields like: Step ID, Name, Summary, Category, Surface, Allowed Actors, Inputs, Outputs, Notes/Variants, Tags)
- Actors catalog (JSON/CSV with fields like: Actor ID, Name, Description, Allowed Surfaces, Aliases)

Output:
- Normalized actors list extracted from the document
- Normalized steps list extracted from the document
- Diff report:
  - New actors (not in catalog)
  - Existing actors matched (with canonical IDs)
  - Actor alias suggestions
  - New steps (not in catalog)
  - Existing steps matched (with canonical IDs)
  - Possible duplicates or near-duplicates (with confidence + rationale)

Normalization rules:
- Steps are generic, actor-agnostic; do not embed actor names in step titles.
- A step can list multiple allowed actors; the scenario picks one per node.
- Use "Authority" for governance authorities; use "Validator" for node operators.
- Use Inputs/Outputs only (no separate entry/exit criteria or evidence fields).
- Preserve pallet/module calls as placeholders like [authority].close / [authority].Closed and [authority]MembersReset.

Method:
1) Parse document and list candidate actors and steps.
2) Normalize actor names using the actor catalog (match by ID, name, aliases).
3) Normalize step titles and summaries to be actor-agnostic and generic.
4) For each candidate step, compute similarity against catalog steps (title + summary + surface + tags).
5) Produce a diff report with matches and gaps.
6) Highlight any steps that should be deduped.

Deliverables:
- Structured JSON:
  - extractedActors[] with {name, canonicalId?, rationale}
  - extractedSteps[] with {title, summary, surface, allowedActors[], inputs[], outputs[], tags[], matchedCatalogId?, confidence, rationale}
- Human-readable diff summary with explicit next actions.


## 2) Build a scenario JSON from document + catalogs (after extraction)

You are given a source document, the normalized steps list from extraction, and the steps/actors catalogs. Build a scenario JSON that references catalog steps and assigns actors per step.

Input:
- Document text
- Steps catalog (canonical)
- Actors catalog (canonical)
- Extraction results (normalized steps + actor matches)

Output:
- Scenario JSON with ordered steps, dependencies, and metadata

Rules:
- Scenario is a runbook: it has a name, description, and ordered steps.
- Steps may fork/join; use explicit dependencies for branching.
- Each scenario step references a catalog step by `catalogStepId` / `templateId`.
- Each scenario step assigns one actor (must be in allowed actors for that catalog step).
- Use Inputs/Outputs fields; do not create entry/exit criteria fields.
- Keep step titles aligned with catalog titles; scenario nodes can override description if needed.

Scenario JSON shape (example):
{
  "id": "sc_example",
  "title": "<Scenario Name>",
  "description": "<Scenario Description>",
  "steps": {
    "s_001": {
      "id": "s_001",
      "title": "<Catalog Step Title>",
      "description": "<Optional node-specific detail>",
      "surfaceId": "<surface id>",
      "primaryActorId": "<actor id>",
      "inputs": ["..."],
      "outputs": ["..."],
      "catalogStepId": "<catalog step id>",
      "templateId": "<catalog step id>",
      "isCatalogReference": true
    }
  },
  "dependencies": [
    {"id":"e_1","fromStepId":"s_001","toStepId":"s_002","type":"dependsOn"}
  ]
}

Method:
1) Identify scenario start/end gates from the document.
2) Sequence steps; create dependencies for forks/joins.
3) For each step, map to a catalog step and validate actor compatibility.
4) Populate inputs/outputs using catalog defaults; add node-specific details when the document adds context.
5) Produce a final JSON plus a validation checklist (missing actors, unmatched steps, ambiguous orderings).
