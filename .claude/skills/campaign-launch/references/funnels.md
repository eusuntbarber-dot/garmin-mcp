# Funnel catalogue

Pick by where the user already is and where payment happens. Skills are in load order.

| # | Funnel | Path | Choose when | Skills |
|---|---|---|---|---|
| 1 | Apple search intent | Apple Ads → custom product page → install → paywall | iOS app is live and people search for the category | keyword-research, custom-product-pages, screenshot-optimization, apple-search-ads, attribution-setup, paywall-optimization |
| 2 | Google app campaigns | Google / Play ad → listing → install → key action | Android app is live and in-app events are sent to Google | android-aso, screenshot-optimization, ua-campaign, attribution-setup, onboarding-optimization |
| 3 | Social to store | Meta or TikTok ad → store → install → trial | The value is visible in a few seconds of video | ad-creative, ads, ua-campaign, attribution-setup, onboarding-optimization, paywall-optimization |
| 4 | Web-to-app | Ad → landing page → pay or sign up on web → app | Subscription, and account sign-in works across web and app | web-to-app-funnel, offers, copywriting, cro, conversion-tracking, emails |
| 5 | Quiz | Ad → quiz → personal result → email → offer | The buyer needs a diagnosis or plan before paying | web-to-app-funnel, offers, copywriting, cro, conversion-tracking, emails |
| 6 | Telegram bot | Ad or creator → `t.me/<bot>?start=<code>` → first value → subscription | The product lives in Telegram | offers, copywriting, onboarding-optimization, analytics, subscription-lifecycle |
| 7 | Creator / founder-led | Reels, creators, clubs → personal link or code → any destination | There is a relevant audience and little budget | influencer-marketing, creator-ugc-marketing, ad-creative, attribution |
| 8 | Search to web | Google Search → landing page → sign-up | People search for the problem, not only for apps | ads, copywriting, cro, conversion-tracking |
| 9 | Retargeting | Visitor or trial → objection, proof or different offer → purchase | Existing traffic is large enough for the platform to deliver | ads, ad-creative, offers, conversion-tracking |
| 10 | Win-back | Lapsed or cancelled → message → offer | There are lapsed users with consent to be contacted | subscription-lifecycle, retention-optimization, emails |
| 11 | Referral | Happy user → invite → friend's first value | Retention is already healthy | referral-program, attribution |
| 12 | Launch burst | Waitlist → launch day → reviews → always-on funnel | New app or major release | launch, metadata-optimization, screenshot-optimization, emails |

## Default order

- Not live yet: 12, with a waitlist fed by 7.
- Live, small budget: 7 plus the one intent funnel that fits (1, 2, 6 or 8).
- Proven payback on one funnel: add 3, 4 or 5. Then 9, 10 and 11.
- Weak activation or retention: fix that first; more traffic only buys more churn.

## Telegram bot specifics (no specialist skill covers these)

- Put a short campaign code in the `start` parameter (max 64 characters: A-Z, a-z, 0-9, `_`, `-`).
  Save the first code per user with a timestamp; report later codes separately.
- Count `start`, `first_value`, `paywall_viewed`, `trial_started`, `purchase`, `cancelled`. A `start`
  is not an activation.
- An ad pixel cannot see inside a bot. Join spend to purchases by code, or put a landing page
  in front if the platform needs a conversion signal.
- A click on a bot link can be lost when Telegram is not installed: compare clicks with starts.
- Check current Telegram ad and digital-goods payment rules before choosing a payment method.

## Measurement

Report each step's count and rate, by campaign code. Name the largest loss against your own
earlier period first; use an outside benchmark only with a source. Never add up conversions
claimed by several platforms: compare total spend with total new paying users.
