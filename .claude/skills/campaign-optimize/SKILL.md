---
name: campaign-optimize
description: Orchestrates the installed marketing skills to review running app campaigns and decide what to do next - checks data, finds the funnel's weakest step, diagnoses the cause, drafts changes and tests, records learnings. Use for a weekly ad review, rising CPA or CPI, falling ROAS, creative fatigue, budget shifts, exported ad reports, or "проверь рекламу", "оптимизируй кампании", "почему дорого", "недельный отчёт по рекламе". For a new campaign or funnel, use campaign-launch.
---

# Campaign optimization

One run ends with one call per campaign, drafted changes and an updated log. The rules, files and
skill-loading method in [campaign-launch](../campaign-launch/SKILL.md) apply here too: read
its "Rules" and "Files" sections first. Above all, **never change a live campaign without a
yes to that exact change.**

## Steps

**1. Collect.** Read the context files, `marketing/log.md` and the campaign folder. Take data in
this order: a connected read-only source, then exports from the user. If neither exists, ask once
for the exports below and stop; do not diagnose from memory.

| Source | Export |
|---|---|
| Meta, TikTok | Campaign / ad set / ad by day: spend, impressions, reach, frequency, link clicks, results; attribution setting |
| Google Ads | Campaign by day, search terms, conversion actions, change history |
| Apple Ads | Campaign, keyword and search-term reports |
| Product | New users, activations, trials, purchases, refunds by day and campaign code |

Take the last 14 full days and the 14 before, or since launch if shorter. Exclude days whose
conversions can still arrive.

**2. Trust check.** Compare platform conversions with purchases in the product. Look for
missing days, duplicate events, changed attribution, mixed currencies or time zones. If the
data cannot support a decision, the call is `INVESTIGATE`: use `conversion-tracking` (web) or
`attribution-setup` (app), and do not optimise on it.

**3. Find the constraint.** Lay out spend → impressions → clicks → landing/store → install/start →
activation → trial → purchase → retention. Compare with the previous period and find the single
step that explains most of the change in cost per customer. Then load only its skill:

| Weakest step | Load |
|---|---|
| Delivery or CPM | ads; for Meta, meta-ads-analyzer |
| Click rate, fatigue | ad-creative, creator-ugc-marketing |
| Search terms, bids | apple-search-ads, or ads for Google |
| Landing page | cro, copywriting, offers |
| Store page | screenshot-optimization, metadata-optimization, ab-test-store-listing, custom-product-pages |
| Activation | onboarding-optimization |
| Trial or purchase | paywall-optimization, offers |
| Renewal, churn | subscription-lifecycle, retention-optimization, emails |
| Channel credit is disputed | attribution, app-analytics |

**4. Diagnose.** Give the leading cause, the evidence for it, one rival explanation and what would
tell them apart. Check change history, season, learning phase and sample size before blaming
creative. For Meta, do not cut a segment only because its average cost is higher.

**5. Decide.** Exactly one call per campaign:

- `HOLD` - normal variation, small sample, learning phase or conversion lag.
- `FIX` - a known fault with a known fix.
- `TEST` - a hypothesis worth money.
- `SCALE` - under target cost on product data, with enough conversions and room to spend.
- `STOP` - breaks the stopping rule written at launch, or has no plausible path to target.
- `INVESTIGATE` - data is not reliable; overrides the rest.

`HOLD` is a good result. Do not invent changes to look busy.

**6. Draft.** For each change: current state → new state → expected effect → risk → rollback →
review date. Change one major lever per campaign at a time. For each `TEST`, use `ab-testing` to
set metric, sample size and end date before it starts. Judge randomised tests with
`../campaign-launch/scripts/funnel_math.py compare`; ordinary ad reports are not randomised.

**7. Learn.** Append decisions to `marketing/log.md`. Check past entries whose review date has
come and record what happened, including wrong predictions. Add only supported findings to
Learnings in `.agents/product-marketing.md`.

**8. Report.** Under a page: result against target, what changed and why, the calls, what is
`MISSING`. End with one numbered list of changes needing approval, so the user can answer "1 and 3".

## Cadence

Daily: spend caps and broken tracking only. Weekly: the full run. Monthly: budget split between
funnels and whether the primary funnel is still the right one. Offer a scheduled weekly run
only once a data source is connected; without it there is nothing to read.
