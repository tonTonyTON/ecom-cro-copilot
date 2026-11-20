import React from 'react';
import { ArrowRight } from 'lucide-react';

interface FrameworkViewProps {
  onStartAudit: () => void;
}

const PILLARS = [
  {
    number: '01',
    title: 'First Screen & Value Proposition',
    focus: 'Above the Fold · 3-Second Rule · Primary CTA Contrast',
    checks: [
      'Is it immediately clear within 3 seconds what is being sold, for whom, and what problem it solves?',
      'Does the primary "Add to Cart" / "Checkout" CTA stand out with high visual contrast above the fold on mobile (375px) and desktop?',
      'Are product variants, price (including VAT / brutto), and stock availability visible without scrolling past oversized hero banners?',
    ],
  },
  {
    number: '02',
    title: 'Local Market Fit (Poland & EU)',
    focus: 'BLIK · InPost Paczkomaty · Shipping Transparency · GDPR',
    checks: [
      'Are Polish/EU preferred payment badges (BLIK, Przelewy24, PayPo, Apple Pay, Klarna) visible before entering checkout?',
      'Is InPost Paczkomaty 24/7 locker delivery explicitly offered alongside courier options with clear ETA?',
      'Are shipping costs and free-delivery thresholds disclosed upfront on the PDP/cart rather than as a surprise at step 3?',
      'Does the mobile GDPR / RODO cookie consent banner cover the primary CTA or exceed 20% of the mobile viewport?',
    ],
  },
  {
    number: '03',
    title: 'Trust & Social Proof',
    focus: 'Verified Reviews · 14-Day EU Return Policy · Proximity to CTA',
    checks: [
      'Are verified customer ratings and review counts placed right below the product title or near the CTA?',
      'Is the mandatory EU 14-day (or 30-day) hassle-free return policy clearly summarized near the purchase button?',
      'Do SSL/buyer protection cues and authentic Polish/EU company details (NIP, local support hours) reduce purchase anxiety?',
    ],
  },
  {
    number: '04',
    title: 'Checkout & Friction Points',
    focus: 'Guest Checkout · Field Minimalism · Distraction Removal',
    checks: [
      'Can shoppers complete a purchase as a guest without forced account registration or password creation?',
      'Are unnecessary fields (e.g., birth date, secondary phone, mandatory company NIP) removed or hidden behind optional toggles?',
      'Are exit-intent popups, newsletter modals, and competing navigation links suppressed during checkout?',
    ],
  },
  {
    number: '05',
    title: 'Upsell & AOV Potential',
    focus: 'Free Shipping Progress · Product Bundles · Cross-Sells',
    checks: [
      'Does the cart drawer or PDP feature a dynamic free-shipping threshold bar (e.g., "Add 31 PLN more for free InPost delivery")?',
      'Are complementary accessories or volume bundles ("Buy 2, Save 15%") offered with 1-click add-to-cart?',
      'Do cross-sell recommendations match the primary item price tier without cluttering the checkout CTA?',
    ],
  },
];

export const FrameworkView: React.FC<FrameworkViewProps> = ({ onStartAudit }) => {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-[#E5E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:border-white/[0.09] dark:bg-[#121417]">
        <div className="max-w-2xl">
          <h2 className="font-display text-xl font-bold tracking-tight text-[#111214] text-balance dark:text-white">
            5-Pillar Polish & European E-Commerce CRO Rubric
          </h2>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6B6E75] dark:text-neutral-400">
            Every target URL and screenshot submitted to E-com CRO Co-Pilot is audited against these
            five conversion pillars calibrated for standalone storefronts and marketplace listings.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartAudit}
          className="inline-flex items-center gap-2 rounded-full bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#1D4ED8] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <span>Open Audit Workspace</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="divide-y divide-[#EBEBE6] rounded-2xl border border-[#E5E5E0] bg-white shadow-[0_1px_2px_rgba(17,18,20,0.04)] dark:divide-white/[0.07] dark:border-white/[0.09] dark:bg-[#121417]">
        {PILLARS.map((pillar) => (
          <div key={pillar.number} className="grid grid-cols-1 gap-4 p-6 lg:grid-cols-12">
            <div className="lg:col-span-4">
              <div className="font-mono text-xs font-semibold tabular-nums text-[#2563EB] dark:text-blue-400">
                Pillar {pillar.number}
              </div>
              <h3 className="mt-1 font-display text-base font-semibold text-[#111214] dark:text-white">
                {pillar.title}
              </h3>
              <p className="mt-1 text-xs text-[#6B6E75] dark:text-neutral-400">{pillar.focus}</p>
            </div>
            <ul className="space-y-2.5 lg:col-span-8">
              {pillar.checks.map((check, i) => (
                <li
                  key={i}
                  className="flex items-start gap-2.5 text-sm leading-relaxed text-[#37393E] dark:text-neutral-300"
                >
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#B5B5AE] dark:bg-neutral-600" />
                  <span>{check}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
};
