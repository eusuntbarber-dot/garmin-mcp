#!/usr/bin/env python3
"""Funnel economics and A/B comparison. Standard library only, no network.

plan:    can this funnel pay back, and is the test budget big enough?
compare: is variant B's conversion rate different from A's?

Rates are fractions: 0.03 means 3%. Use one currency throughout.
"""
import argparse
import math
from statistics import NormalDist


def plan(a):
    if a.net_revenue <= 0 or a.cpc <= 0 or a.budget <= 0:
        raise SystemExit("net revenue, cpc and budget must be above 0")
    rate = 1.0
    for r in a.rates:
        if not 0 < r <= 1:
            raise SystemExit(f"rate {r} must be above 0 and at most 1")
        rate *= r
    if not 0 < a.cac_share <= 1:
        raise SystemExit("--cac-share must be above 0 and at most 1")
    max_cac = a.net_revenue * a.cac_share
    cac = a.cpc / rate
    customers = a.budget / cac
    print(f"click to customer      {rate:.3%}")
    print(f"expected cost/customer {cac:.2f}")
    print(f"allowed cost/customer  {max_cac:.2f}")
    print(f"max cost/click         {max_cac * rate:.2f}")
    print(f"expected customers     {customers:.1f}")
    print(f"expected result        {customers * a.net_revenue - a.budget:+.2f}")
    print(f"budget for {a.min_conversions} customers {cac * a.min_conversions:.2f}")
    print("ECONOMICS:", "OK" if cac <= max_cac else "FAIL - fix price, offer or funnel first")
    print("SAMPLE:", "OK" if customers >= a.min_conversions else
          "TOO SMALL - judge on an earlier step, or raise the test budget")


def compare(a):
    for x, n in ((a.a_conv, a.a_n), (a.b_conv, a.b_n)):
        if n <= 0 or not 0 <= x <= n:
            raise SystemExit("need 0 <= conversions <= visitors and visitors > 0")
    pa, pb = a.a_conv / a.a_n, a.b_conv / a.b_n
    pool = (a.a_conv + a.b_conv) / (a.a_n + a.b_n)
    se = math.sqrt(pool * (1 - pool) * (1 / a.a_n + 1 / a.b_n))
    print(f"A {pa:.3%}   B {pb:.3%}   difference {pb - pa:+.3%}")
    small = min(a.a_conv, a.b_conv, a.a_n - a.a_conv, a.b_n - a.b_conv) < 10
    if small or se == 0:
        print("RESULT: NOT ENOUGH DATA (under 10 conversions or non-conversions in a variant)")
        return
    p = 2 * (1 - NormalDist().cdf(abs(pb - pa) / se))
    d = 1.96 * math.sqrt(pa * (1 - pa) / a.a_n + pb * (1 - pb) / a.b_n)
    print(f"95% interval for the difference {pb - pa - d:+.3%} to {pb - pa + d:+.3%}   p={p:.4f}")
    print("RESULT:", "DIFFERENT" if p < 0.05 else "NO CLEAR DIFFERENCE")
    print("Valid only for randomised variants read once, at the planned end of the test.")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("plan")
    p.add_argument("--cpc", type=float, required=True, help="expected cost per click")
    p.add_argument("--rates", type=float, nargs="+", required=True, help="each step after the click, to purchase")
    p.add_argument("--net-revenue", type=float, required=True, help="lifetime revenue per customer after store fees, tax, refunds")
    p.add_argument("--budget", type=float, required=True, help="total test budget")
    p.add_argument("--cac-share", type=float, default=1 / 3, help="share of net revenue you may spend (default 1/3)")
    p.add_argument("--min-conversions", type=int, default=30, help="customers wanted before judging (default 30)")
    p.set_defaults(fn=plan)
    c = sub.add_parser("compare")
    for n in ("a-conv", "a-n", "b-conv", "b-n"):
        c.add_argument(f"--{n}", type=int, required=True)
    c.set_defaults(fn=compare)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
