import React, { useMemo } from 'react';
import { AlertTriangle, BookOpenCheck, CheckCircle2, ShieldAlert } from 'lucide-react';
import { runPortfolioComplianceAudit } from '../lib/complianceEngine';
import type { Application, Certification, Property, Unit } from '../types/compliance';

interface ComplianceRulebookViewProps {
  properties: Property[];
  units: Unit[];
  applications: Application[];
  certifications: Certification[];
}

const REGULATORY_REFERENCE = [
  {
    code: 'CHFA Ch. 3 · HOTMA',
    title: 'Household Size & Excluded Members',
    summary:
      'Live-in Aides, Foster Children, Foster Adults, Guests, and Co-signers are excluded from household count, TIC income, and asset totals.',
  },
  {
    code: 'HOTMA 2-Step Student Aid',
    title: 'Student Financial Assistance Calculation',
    summary:
      'HEA §479B aid (Pell, Direct Loans, FSEOG) is always excluded. Excess covered costs = Actual Covered Costs - HEA; countable non-HEA aid = max(0, Other Aid - Excess Costs).',
  },
  {
    code: 'IRC §42(i)(3)(D)',
    title: 'IRS Full-Time Student Rule',
    summary:
      'All-full-time-student households (5+ calendar months/yr) are ineligible during LIHTC Years 1–15 or active Bonds unless meeting TANF, Single Parent, Joint Return, WIOA, or Former Foster Care exemptions.',
  },
  {
    code: 'HOTMA Part IVA / IVB',
    title: 'Net Family Assets & Passbook Imputation',
    summary:
      'Retirement accounts (IRA/401k/403b), ABLE, and 529 plans are excluded. Self-certification allowed ≤ threshold ($52,787); above threshold requires 3rd-party verification and passbook imputation only on assets without calculable income.',
  },
  {
    code: 'IRC §42(g)(2) · HB 25-1090',
    title: '30% Max Gross Rent & Utility Allowances',
    summary:
      'Gross Rent = Tenant-Paid Rent + Utility Allowance + Non-Optional Fees (excluding Section 8 HAP). RUBS prohibited in Colorado effective Jan 1, 2026.',
  },
  {
    code: 'IRS Form 8823 · 11h / 11i',
    title: 'Vacant Unit Rule & 140% Next Available Unit Rule',
    summary:
      'Vacant units must be made ready within 30 days (60d unusual damage). If an existing household exceeds 140% AMI in a mixed-income building, the next comparable (+/-100 sf) or smaller unit in that building must rent to an income-qualified household.',
  },
];

export function ComplianceRulebookView({
  properties,
  units,
  applications,
  certifications,
}: ComplianceRulebookViewProps) {
  const auditResults = useMemo(
    () => runPortfolioComplianceAudit(properties, units, applications, certifications),
    [properties, units, applications, certifications]
  );

  const passCount = auditResults.filter((r) => r.status === 'PASS').length;
  const warnCount = auditResults.filter((r) => r.status === 'WARNING').length;
  const failCount = auditResults.filter((r) => r.status === 'FAIL').length;

  return (
    <div className="space-y-6">
      {/* Live Deterministic Portfolio Audit Runner */}
      <div className="bg-white border border-slate-200 rounded-md">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Live Portfolio Compliance Audit Checks
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Deterministic validation across your live Firestore properties, units, applications, and certifications.
            </p>
          </div>
          <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
            <span className="text-emerald-700 font-semibold">{passCount} PASS</span>
            <span className="text-amber-700 font-semibold">{warnCount} WARN</span>
            <span className="text-red-700 font-semibold">{failCount} FAIL</span>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {auditResults.map((item) => (
            <div key={item.id} className="p-4 flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div
                  className={`p-1.5 rounded border mt-0.5 shrink-0 ${
                    item.status === 'PASS'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
                      : item.status === 'WARNING'
                        ? 'bg-amber-50 border-amber-200 text-amber-600'
                        : 'bg-red-50 border-red-200 text-red-600'
                  }`}
                >
                  {item.status === 'PASS' ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : item.status === 'WARNING' ? (
                    <AlertTriangle className="w-4 h-4" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" />
                  )}
                </div>
                <div>
                  <div className="text-[11px] font-mono text-slate-500">{item.citation}</div>
                  <div className="text-sm font-medium text-slate-900 mt-0.5">{item.ruleName}</div>
                  <div className="text-xs text-slate-600 mt-0.5">{item.detail}</div>
                </div>
              </div>

              <span
                className={`text-[11px] font-mono font-semibold px-2 py-0.5 border rounded-[2px] shrink-0 ${
                  item.status === 'PASS'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                    : item.status === 'WARNING'
                      ? 'border-amber-200 bg-amber-50 text-amber-700'
                      : 'border-red-200 bg-red-50 text-red-700'
                }`}
              >
                {item.status}
              </span>
            </div>
          ))}
        </div>
      </div>

      {/* CHFA / HUD 4350.3 / HOTMA Regulatory Rulebook */}
      <div className="bg-white border border-slate-200 rounded-md">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center gap-2">
          <BookOpenCheck className="w-4 h-4 text-slate-700" />
          <h3 className="text-sm font-semibold text-slate-900">
            CHFA Multifamily Compliance Manual (May 2026) &amp; HUD 4350.3 Reference
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-px bg-slate-200">
          {REGULATORY_REFERENCE.map((rule) => (
            <div key={rule.code} className="bg-white p-4 space-y-1">
              <div className="text-[11px] font-mono font-medium text-slate-500">{rule.code}</div>
              <div className="text-sm font-semibold text-slate-900">{rule.title}</div>
              <p className="text-xs text-slate-600 leading-relaxed">{rule.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
