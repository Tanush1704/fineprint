# On Record verification · 29 December 2026 IST

## Method

The [development labels](../backend/evaluation/semantic.json) and [reserved cases](../backend/evaluation/reserved.json) were written before evaluating the rules. Each row is an ID, immutable source text, kind, proposed claim, expected classification and optional overrides. A quote defaults to the complete source. Overrides can specify a shorter quote, provenance, basis, expected canonical wording or a valid statement deliberately held for review. The unsupported-confirmation count compares every approval with this validity label. For “modern website quickly” only the projected website is eligible. Manual and AI-origin checks enter the eligibility layer directly. No provider or fake live output is involved.

This is a synthetic development evaluation. The same assistant authored both sets and saw the reserved cases before implementation. They are separate regression data, not an unseen or independently adjudicated accuracy benchmark. The team review and larger CP-11 evaluation remain outstanding.

| Set | Cases | Supported confirmations | Unsupported confirmations | Unclear | Missing | Conflict | Valid held |
|---|---:|---:|---:|---:|---:|---:|---:|
| Development | 33 | 6 | 0 | 25 | 1 | 1 | 4 |
| Reserved | 6 | 2 | 0 | 4 | 0 | 0 | 0 |
| Combined | 39 | 8 | 0 | 29 | 1 | 1 | 4 |

All expected policy classifications matched. The verifier automatically approved 8 of 12 supported examples. It held four valid claims for review (a consequential launch date, a Hindi responsibility, a website in a partial request and a nonliteral paraphrase). No valid claim expected to pass the automatic gate was rejected. All 31 unresolved examples require review. Local computation took about 6 ms for these 39 rows in one run, with zero model calls. This does not measure extraction recall.

Six [message pairs](../backend/evaluation/message_pairs.json) were labelled separately before their checks. Both conflicting pairs were detected. All four compatible, differently scoped or changed pairs stayed out of conflict. Unit checks also cover incorrect spans, ambiguous repeats, deduplication, hostile outputs, timeout, quota failure, multi-item batch IDs and source preservation. The CP-02 dataset was unchanged.

## Live Groq sample

Existing openai/gpt-oss-120b adapter with strict structured output. Three CP-02 synthetic requests went through POST /analyse/verified over local ASGI with live HTTPS calls, followed by one separate live batch using two synthetic candidate claims. Requests were spaced by 61 seconds. No real client data. The first attempt to start the runner timed out in permission review and made no inference request.

| Case | Extraction ms | Verification ms | Input / output tokens | Result |
|---|---:|---:|---:|---|
| Vague website | 1041 | 1 | 1055 / 430 | One website confirmed, three unresolved style or timing findings |
| Optional dashboard | 1326 | <1 | 1062 / 320 | One speculative dashboard, one confirmed exclusion from required payments |
| Competing dates | 3293 | 3 | 1071 / 420 | Three conflict findings with both dates, no selection |
| Advisory probe only | — | 1527 | 381 / 143 | One batch, two pending decisions |

The three end-to-end requests made three extraction calls and zero verifier calls. Of nine extracted candidates, two were supported confirmations and zero unsupported. Seven needed review (four Unclear, three Conflict). The model produced redundant style and conflict findings with different wording or categories. These stay inspectable. The extra probe used “The customer is supplying the photographs.” The verifier returned Entails for “The client supplies the photographs” and Uncertain for “The photographer supplies printed proofs”. Both stayed Unclear, including the valid paraphrase. No additional live calls were made for the synthetic local labels. Totals across the four successful calls were 3,569 input and 1,313 output tokens. Durations are application measurements excluding deliberate waits. Billing cannot be inferred from token counts.

The live sample exercised the initial rules. During and after the run, the same conflict comparison was extended to distinct source objects and the literal rules were expanded for independent clauses, narrowly worded ordering and counted deliverables. Those extensions were tested locally. This was not a live rerun of the complete dataset or a formal guarantee of entailment.
