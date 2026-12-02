import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  FileWarning,
  Settings2,
} from 'lucide-react';
import {
  computeAmiIncomeLimit,
  computeMaxGrossRent,
  computePropertyComplianceMetrics,
  formatCurrency,
} from '../lib/complianceEngine';
import type { Application, Certification, Property, Unit } from '../types/compliance';

interface PortfolioOverviewProps {
  property: Property;
  units: Unit[];
  applications: Application[];
  certifications: Certification[];
  onNavigateTab: (tab: 'leasing' | 'units' | 'recert' | 'audit') => void;
  onEditProperty: () => void;
}

export function PortfolioOverview({
  property,
  units,
  applications,
  certifications,
  onNavigateTab,
  onEditProperty,
}: PortfolioOverviewProps) {
  const propUnits = units.filter((u) => u.propertyId === property.id);
  const propApps = applications.filter((a) => a.propertyId === property.id);
  const propCerts = certifications.filter((c) => c.propertyId === property.id);
  const metrics = computePropertyComplianceMetrics(property, propUnits);

  const activeAlerts: {
    severity: 'CRITICAL' | 'WARNING';
    code: string;
    title: string;
    detail: string;
    targetTab: 'leasing' | 'units' | 'recert' | 'audit';
  }[] = [];

  if (metrics.overdueMakeReadyUnits.length > 0) {
    activeAlerts.push({
      severity: 'CRITICAL',
      code: 'IRS 8823 · 11h',
      title: `${metrics.overdueMakeReadyUnits.length} Vacant Unit(s) Past 30-Day Make-Ready Deadline`,
      detail: `Units ${metrics.overdueMakeReadyUnits.map((u) => u.unitNumber).join(', ')} must be made ready and actively marketed under the Vacant Unit Rule.`,
      targetTab: 'units',
    });
  }

  if (metrics.nau140Buildings.length > 0) {
    activeAlerts.push({
      severity: 'WARNING',
      code: 'IRS 8823 · 11i',
      title: `140% Next Available Unit Rule Active in ${metrics.nau140Buildings.join(', ')}`,
      detail: 'Over-income (>140% AMI) household detected. Next comparable or smaller vacant unit in building is locked for income-qualified leasing.',
      targetTab: 'units',
    });
  }

  if (metrics.rentNonCompliantUnits.length > 0) {
    activeAlerts.push({
      severity: 'CRITICAL',
      code: 'IRC §42(g)(2)',
      title: `${metrics.rentNonCompliantUnits.length} Unit(s) Exceed 30% Max Gross Rent Limit`,
      detail: `Review Tenant Rent + UA + Non-Optional Fees on ${metrics.rentNonCompliantUnits.map((u) => u.unitNumber).join(', ')}.`,
      targetTab: 'units',
    });
  }

  const correctionsCount = propCerts.filter((c) => c.status === 'CORRECTION_REQUIRED').length;
  if (correctionsCount > 0) {
    activeAlerts.push({
      severity: 'CRITICAL',
      code: 'HUD 4350.3',
      title: `${correctionsCount} Certification Packet(s) Returned for Correction`,
      detail: 'Resolve missing EIV / asset documentation before TRACS 4350 batch transmission.',
      targetTab: 'recert',
    });
  }

  const pendingReviewApps = propApps.filter(
    (a) => a.status === 'UNDER_REVIEW' || a.status === 'APPROVED'
  ).length;
  if (pendingReviewApps > 0) {
    activeAlerts.push({
      severity: 'WARNING',
      code: 'LEASING QUEUE',
      title: `${pendingReviewApps} Qualified or Under-Review Application(s) Awaiting Assignment`,
      detail: 'Complete HOTMA verification or execute unit lease assignment and Move-In TIC.',
      targetTab: 'leasing',
    });
  }

  const setAsideLabel =
    property.minimumSetAside === 'AVG_INCOME'
      ? 'Average Income Test (≤ 60% AMI)'
      : property.minimumSetAside === '20_50'
        ? '20% @ 50% AMI'
        : '40% @ 60% AMI';

  return (
    <div className="space-y-6">
      {/* Property Header Summary Strip */}
      <div className="bg-white border border-slate-200 rounded-md p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <Building2 className="w-4 h-4 text-slate-600" />
            <h2 className="text-lg font-semibold text-slate-900">{property.name}</h2>
            <span className="text-xs font-mono text-slate-500 border border-slate-200 bg-slate-50 px-2 py-0.5 rounded-[2px]">
              BIN {property.binCode || 'UNSET'}
            </span>
          </div>
          <p className="text-xs text-slate-600">
            {property.address}, {property.city}, {property.state} {property.zip} · {property.county} County ·{' '}
            {property.programTypes.join(' · ')}
          </p>
          <p className="text-xs text-slate-500">
            Election: <span className="font-medium text-slate-800">{setAsideLabel}</span> · Phase:{' '}
            <span className="font-medium text-slate-800">
              {property.compliancePeriod === 'YEARS_1_15'
                ? 'Initial Compliance (Years 1–15)'
                : 'Extended Use (Post-Year 15)'}
            </span>{' '}
            · HOTMA Asset Cap:{' '}
            <span className="font-mono tabular-nums text-slate-800">
              {formatCurrency(property.assetThreshold)}
            </span>{' '}
            @ {(property.passbookRate * 100).toFixed(2)}% Passbook
          </p>
        </div>

        <button
          type="button"
          onClick={onEditProperty}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 shrink-0 self-start lg:self-center cursor-pointer"
        >
          <Settings2 className="w-3.5 h-3.5" />
          Configure Property &amp; Limits
        </button>
      </div>

      {/* Primary KPI Grid (Flat 1px Borders, Tabular Numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Applicable Fraction</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {metrics.applicableFractionPct.toFixed(1)}%
            </span>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              min({metrics.unitFractionPct.toFixed(0)}% units / {metrics.floorSpaceFractionPct.toFixed(0)}% sf)
            </span>
          </div>
          <div className="mt-2 h-1.5 w-full bg-slate-100 rounded-sm overflow-hidden">
            <div
              className="h-full bg-emerald-600"
              style={{ width: `${Math.min(100, metrics.applicableFractionPct)}%` }}
            />
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">
            {property.minimumSetAside === 'AVG_INCOME' ? 'Avg Income Test Mean' : 'Unit Occupancy'}
          </div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span
              className={`text-2xl font-semibold font-mono tabular-nums ${
                property.minimumSetAside === 'AVG_INCOME' && !metrics.avgIncomeCompliant
                  ? 'text-red-600'
                  : 'text-slate-900'
              }`}
            >
              {property.minimumSetAside === 'AVG_INCOME'
                ? `${metrics.avgIncomeTestPct.toFixed(1)}%`
                : `${metrics.occupiedRestrictedCount}/${propUnits.length}`}
            </span>
            <span className="text-xs text-slate-500">
              {property.minimumSetAside === 'AVG_INCOME' ? 'Limit ≤ 60.0% AMI' : 'Occupied Units'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500 font-mono tabular-nums">
            {metrics.vacantReadyCount} ready · {metrics.vacantDirtyCount} turn
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Leasing Intake Queue</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {propApps.filter((a) => a.status !== 'LEASED' && a.status !== 'REJECTED').length}
            </span>
            <span className="text-xs text-emerald-700 font-medium font-mono tabular-nums">
              {propApps.filter((a) => a.status === 'APPROVED').length} Approved
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {propApps.filter((a) => a.status === 'LEASED').length} leased ·{' '}
            {propApps.filter((a) => a.status === 'REJECTED').length} rejected
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-md p-4">
          <div className="text-xs font-medium text-slate-500">Recertifications &amp; TRACS</div>
          <div className="mt-1.5 flex items-baseline justify-between">
            <span className="text-2xl font-semibold font-mono tabular-nums text-slate-900">
              {propCerts.filter((c) => c.status !== 'COMPLETED').length}
            </span>
            <span
              className={`text-xs font-medium font-mono tabular-nums ${
                correctionsCount > 0 ? 'text-red-600' : 'text-slate-500'
              }`}
            >
              {correctionsCount > 0 ? `${correctionsCount} Rejected` : '0 Corrections'}
            </span>
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {propCerts.filter((c) => c.isOver140Nau).length} household(s) &gt;140% NAU
          </p>
        </div>
      </div>

      {/* Compliance Action Queue + MTSP Reference Matrix */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Regulatory Action Queue */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-md">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Regulated Compliance Action Queue
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {activeAlerts.length} active item(s)
            </span>
          </div>

          {activeAlerts.length === 0 ? (
            <div className="p-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-600 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                Portfolio Operating Within Regulatory Thresholds
              </p>
              <p className="mt-1 text-xs text-slate-500">
                No overdue vacant unit turns, gross rent overages, or certification rejections detected.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {activeAlerts.map((alert, idx) => (
                <div
                  key={idx}
                  className="p-4 flex items-start justify-between gap-4 hover:bg-slate-50 transition-colors"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div
                      className={`p-1.5 rounded border shrink-0 mt-0.5 ${
                        alert.severity === 'CRITICAL'
                          ? 'bg-red-50 border-red-200 text-red-600'
                          : 'bg-amber-50 border-amber-200 text-amber-600'
                      }`}
                    >
                      {alert.severity === 'CRITICAL' ? (
                        <FileWarning className="w-4 h-4" />
                      ) : (
                        <AlertTriangle className="w-4 h-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-mono font-medium text-slate-500">
                          {alert.code}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900 mt-0.5">{alert.title}</p>
                      <p className="text-xs text-slate-600 mt-0.5">{alert.detail}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(alert.targetTab)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-100 shrink-0 cursor-pointer"
                  >
                    Open
                    <ArrowRight className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Dynamic County MTSP Income & 30% Rent Limits */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-md">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              {property.county} County MTSP Limits
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              4P 50%: {formatCurrency(property.ami50Base4P)}
            </span>
          </div>

          <div className="p-4 space-y-4">
            <div>
              <div className="text-xs font-medium text-slate-500 mb-2">
                Annual Household Income Caps by Family Size
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1.5 text-left font-medium">Size</th>
                      <th className="py-1.5 text-right font-medium">30% AMI</th>
                      <th className="py-1.5 text-right font-medium">50% AMI</th>
                      <th className="py-1.5 text-right font-medium">60% AMI</th>
                      <th className="py-1.5 text-right font-medium">80% AMI</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {[1, 2, 3, 4].map((size) => (
                      <tr key={size} className="h-8">
                        <td className="text-slate-700 font-sans font-medium">{size} Person</td>
                        <td className="text-right text-slate-700">
                          {formatCurrency(computeAmiIncomeLimit(property.ami50Base4P, size, 30))}
                        </td>
                        <td className="text-right text-slate-700">
                          {formatCurrency(computeAmiIncomeLimit(property.ami50Base4P, size, 50))}
                        </td>
                        <td className="text-right text-slate-900 font-semibold">
                          {formatCurrency(computeAmiIncomeLimit(property.ami50Base4P, size, 60))}
                        </td>
                        <td className="text-right text-slate-700">
                          {formatCurrency(computeAmiIncomeLimit(property.ami50Base4P, size, 80))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-3">
              <div className="text-xs font-medium text-slate-500 mb-2">
                30% Max Monthly Gross Rent (Includes Utility Allowance)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500">
                      <th className="py-1.5 text-left font-medium">Unit BR</th>
                      <th className="py-1.5 text-right font-medium">UA</th>
                      <th className="py-1.5 text-right font-medium">50% Max</th>
                      <th className="py-1.5 text-right font-medium">60% Max</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                    {[
                      { label: '0 BR', br: 0, ua: property.ua0BR },
                      { label: '1 BR', br: 1, ua: property.ua1BR },
                      { label: '2 BR', br: 2, ua: property.ua2BR },
                      { label: '3 BR', br: 3, ua: property.ua3BR },
                    ].map((row) => (
                      <tr key={row.br} className="h-8">
                        <td className="text-slate-700 font-sans font-medium">{row.label}</td>
                        <td className="text-right text-slate-500">{formatCurrency(row.ua)}</td>
                        <td className="text-right text-slate-700">
                          {formatCurrency(computeMaxGrossRent(property.ami50Base4P, row.br, 50))}
                        </td>
                        <td className="text-right text-slate-900 font-semibold">
                          {formatCurrency(computeMaxGrossRent(property.ami50Base4P, row.br, 60))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
