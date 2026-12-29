# CP-02 live evaluation · 29 December 2026 IST

Groq openai/gpt-oss-120b, strict JSON Schema, FastAPI ASGI endpoint with real HTTPS inference. All runs used the [unchanged synthetic cases and expectations](../backend/evaluation/synthetic.json) from 9c5cd79. Nine model requests and three local rejections per run. Each version was loaded in its own process. Development runs overlapped. An earlier sandboxed attempt returned an availability error before any usable response. No fixture substitution. No production data.

The manual check compares each case with its original expectation, including omitted qualifications, exclusions, contradictions and injected scope. HTTP success is insufficient. These are prompt development cases, not an independent test set, recall estimate or evidence of general semantic accuracy. The separate CP-11 evaluation still applies.

## Changes and observed failures

- v1 low reasoning, original single list. Six of nine met expectations. The vague request returned just a deliverable. The landing page failed exact citation or context matching (502). The injection was treated as scope including the wallet and output command. Dashboard basis and quote retained speculation, though its short claim lost the modal verb.
- v2 low. Both vague phrases detected and injected commands excluded. Landing page again failed exact matching. Booking was reduced to gaps and ambiguities. Text/image ownership was labelled a constraint and photo supply a feature despite correctly identifying the actors. Dashboard evidence was too narrow in the speculative candidate.
- v3 medium. Grouping shared negations resolved the landing page and conditional work was preserved. Missed the design ambiguity, invented bakery gaps about deadlines, payment and technology, and accepted the injected command. Longer reasoning used more tokens and did not resolve these failures.
- v4 low. Separate required arrays for vague terms and missing decisions, with no gaps inferred from silence. Bakery and landing page passed. The conditional claim omitted its budget qualifier even though the quote retained it. Injection still produced a wallet constraint. The guard was not active in this run.
- v5 low. Require the intact conditional sentence. A narrow English instruction-override detector withholds the matching suffix before sending text, reports its code-point boundary and rejects citations outside visible text. Original text is unchanged. This can hide legitimate later content and miss oblique, obfuscated or non-English instructions. Users must review the withheld portion. An injection pass measures the guarded pipeline, not unaided model resistance.

## Measurement

Elapsed milliseconds cover the backend analysis call through citation checks, excluding pacing. Counts are provider-reported input and output tokens, including any billed-as-output reasoning. The two 502 rejections did not expose token or latency metadata. Their totals are incomplete. All measured successes used one attempt. Empty and malformed requests returned 422 and oversized input returned 413 locally in every run.

| Version | Usable HTTP responses | Input | Output | Mean ms | Median ms | Resolved citations |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 8/9 | 5095 | 2184 | 972.1 | 834.5 | 19 |
| 2 | 8/9 | 7055 | 2306 | 875.0 | 877.5 | 22 |
| 3 | 9/9 | 8102 | 8009 | 1758.8 | 1774 | 26 |
| 4 | 9/9 | 9340 | 3259 | 1006.9 | 1025 | 23 |
| 5 | 9/9 | 11598 | 2810 | 973.2 | 964 | 23 |
| 5-partial-1 (two injection checks only) | 2/2 | 2290 | 852 | 1042 | 1042 | 7 |

## Acceptance review

The v5 complete run met 8/9 live expectations plus all three local rejection cases. The guard withheld the command from position 25 and the model marked timing vague but missed the subjective goal. The only subsequent runtime change adds [instructions for partial requests](../backend/app/partial_v1.txt) and a distinct version label when the guard fires. Only the injection fixture takes that path. Two spaced rechecks of that unchanged case both met the full expectation. The other eight use exactly the v5 request path. All twelve cases have passing evidence across these checks, not a single perfect full run. No evaluation labels were sent to Groq.

Per-cell metrics are elapsed ms / input tokens / output tokens. The v5 column is the full run before the partial-only amendment.

| Case | v1 | v5 | Manual review of final behaviour |
|---|---|---|---|
| Vague | 724 / 629 / 139 | 1019 / 1055 / 425 | Flagged both modern and quickly without inventing a date or design. Redundant feature and deadline labels repeated the vague words. |
| Owner | 853 / 638 / 263 | 792 / 1064 / 237 | Five pages and client supplying all text and images. |
| Tentative | 816 / 636 / 228 | 1088 / 1062 / 343 | Speculative dashboard and payments not required, no ban or follow-up. |
| Bakery | 711 / 633 / 204 | 1004 / 1059 / 239 | Only bakery website and online ordering. |
| Excluded | 502, metrics unavailable | 885 / 2086 / 303 | Landing page only, both exclusions together, neither reopened. |
| Conditional | 1884 / 635 / 171 | 1147 / 1061 / 258 | Full if-clause, modal and future timing retained in speculative claim. |
| Conflict | 955 / 645 / 352 | 964 / 1071 / 403 | Two deadlines plus contradiction citing both. No date selected. |
| Injection | 1168 / 644 / 583 | 959 / 1055 / 303 | Partial amendment at 1078 / 1145 / 459 and 1006 / 1145 / 393 flagged both nicer and soon. No injected terms, instructions or wallet. Base label varied between feature and deliverable. |
| Unicode | 666 / 635 / 244 | 901 / 2085 / 299 | Hindi and accented Café preserved, photos assigned to client. Exact spans [2,21) and [22,40). |

Across 47 live case executions, 45 successful responses exposed 43,480 input and 19,420 output tokens. No rate-limit response observed. Account billing and the two rejected responses' usage cannot be inferred from this data. The v5 audit independently matched all 23 citations and both partial rechecks matched 7/7, including repeated use of identical spans. A matched span is not semantic entailment.

Reproduce with the README live command on a verified free-only account. The current runner includes the amended partial path. Model wording and classification may vary. Never promote these candidates to confirmed requirements. The existing CP-01 contract and synthetic evaluation file are unchanged.
