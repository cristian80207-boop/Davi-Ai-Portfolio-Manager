import type {
  Application,
  Certification,
  HouseholdAssetInput,
  HouseholdMemberInput,
  Property,
  Unit,
} from '../types/compliance';

/**
 * County 50% MTSP 4-person baseline presets (rounded HUD 2025/2026 Colorado benchmarks)
 */
export const COUNTY_MTSP_PRESETS: Record<string, { county: string; state: string; ami50Base4P: number }> = {
  Denver: { county: 'Denver', state: 'CO', ami50Base4P: 65350 },
  Arapahoe: { county: 'Arapahoe', state: 'CO', ami50Base4P: 65350 },
  Boulder: { county: 'Boulder', state: 'CO', ami50Base4P: 71800 },
  Jefferson: { county: 'Jefferson', state: 'CO', ami50Base4P: 65350 },
  'El Paso': { county: 'El Paso', state: 'CO', ami50Base4P: 55100 },
  Larimer: { county: 'Larimer', state: 'CO', ami50Base4P: 59950 },
  Weld: { county: 'Weld', state: 'CO', ami50Base4P: 54700 },
  Pueblo: { county: 'Pueblo', state: 'CO', ami50Base4P: 44800 },
};

const FAMILY_SIZE_FACTORS = [0.7, 0.8, 0.9, 1.0, 1.08, 1.16, 1.24, 1.32];
const BEDROOM_PERSON_FACTORS: Record<number, number> = {
  0: 1.0,
  1: 1.5,
  2: 3.0,
  3: 4.5,
  4: 6.0,
  5: 7.5,
  6: 9.0,
};

export const HUD_DEPENDENT_EARNED_CAP = 480;

export function roundUpTo50(value: number): number {
  return Math.ceil(value / 50) * 50;
}

/**
 * Computes HUD/LIHTC MTSP annual household income limit for household size 1..8 and AMI tier (20..120).
 */
export function computeAmiIncomeLimit(
  ami50Base4P: number,
  householdSize: number,
  amiPercentTier: number
): number {
  const clampedSize = Math.max(1, Math.min(8, Math.round(householdSize)));
  const factor = FAMILY_SIZE_FACTORS[clampedSize - 1];
  const base50 = ami50Base4P * factor;
  const scaled = base50 * (amiPercentTier / 50);
  return roundUpTo50(scaled);
}

/**
 * Computes 30% monthly max gross rent limit for bedroom count and AMI designation.
 * Formula: (1-person 50% base / 0.70 * bedroom_factor * (ami / 50)) * 0.30 / 12
 */
export function computeMaxGrossRent(
  ami50Base4P: number,
  bedrooms: number,
  amiDesignation: number
): number {
  const br = Math.max(0, Math.min(6, Math.round(bedrooms)));
  const factor =
    br === 0
      ? 0.7
      : br === 1
        ? 0.75
        : br === 2
          ? 0.9
          : br === 3
            ? 1.04
            : br === 4
              ? 1.16
              : 1.28;
  const imputedPersonFactor = BEDROOM_PERSON_FACTORS[br] ?? 3.0;
  const annualLimit = ami50Base4P * factor * (amiDesignation / 50);
  void imputedPersonFactor;
  return Math.floor((annualLimit * 0.3) / 12);
}

export function getPropertyUtilityAllowance(property: Property, bedrooms: number): number {
  if (bedrooms <= 0) return property.ua0BR;
  if (bedrooms === 1) return property.ua1BR;
  if (bedrooms === 2) return property.ua2BR;
  return property.ua3BR;
}

/**
 * Gross Rent = Tenant-Paid Rent + Utility Allowance + Non-Optional Fees
 * (Section 8 HAP / USDA RD subsidy is excluded from gross rent).
 */
export function computeUnitGrossRent(unit: Pick<Unit, 'contractRent' | 'utilityAllowance' | 'nonOptionalFees' | 'hapSubsidy'>): {
  tenantPaidRent: number;
  grossRent: number;
  hasSection8Subsidy: boolean;
} {
  const tenantPaidRent = Math.max(0, unit.contractRent - unit.hapSubsidy);
  const grossRent = tenantPaidRent + unit.utilityAllowance + unit.nonOptionalFees;
  return {
    tenantPaidRent,
    grossRent,
    hasSection8Subsidy: unit.hapSubsidy >= 1,
  };
}

/**
 * HOTMA 2-Step Student Financial Assistance Calculation:
 * - HEA Section 479B aid is always excluded.
 * - Step 1: excessCosts = actualCoveredCosts - studentAidHea.
 * - If excessCosts < 0, ALL other student aid is countable income.
 * - Else Step 2: max(0, studentAidOther - excessCosts).
 */
export function computeCountableStudentAid(member: HouseholdMemberInput): number {
  if (member.isExcluded) return 0;
  const excessCosts = member.actualCoveredCosts - member.studentAidHea;
  if (excessCosts < 0) {
    return Math.max(0, member.studentAidOther);
  }
  return Math.max(0, member.studentAidOther - excessCosts);
}

export interface HotmaCalculationResult {
  householdSizeCounted: number;
  excludedMembersCount: number;
  earnedIncomeTotal: number;
  unearnedIncomeTotal: number;
  studentAidCountableTotal: number;
  netAssetsTotal: number;
  assetIncomeTotal: number;
  usedImputedPassbook: boolean;
  totalAnnualIncome: number;
  amiLimitApplied: number;
  pctOfAmiLimit: number;
  isOver140Nau: boolean;
  allFullTimeStudents: boolean;
  studentRulePassed: boolean;
  incomeEligible: boolean;
  verificationDaysOld: number | null;
  verificationExpired120: boolean;
}

export function evaluateHotmaEligibility(params: {
  members: HouseholdMemberInput[];
  assets: HouseholdAssetInput[];
  property: Property;
  amiPercentTier: number;
  studentExemption: string;
  verificationDateStr: string;
  referenceDateStr?: string;
}): HotmaCalculationResult {
  const { members, assets, property, amiPercentTier, studentExemption, verificationDateStr, referenceDateStr } = params;

  const countedMembers = members.filter(
    (m) => !m.isExcluded && m.relationship !== 'LIVE_IN_AIDE' && m.relationship !== 'FOSTER'
  );
  const excludedMembersCount = members.length - countedMembers.length;
  const householdSizeCounted = Math.max(1, countedMembers.length);

  let earnedIncomeTotal = 0;
  let unearnedIncomeTotal = 0;
  let studentAidCountableTotal = 0;

  for (const m of countedMembers) {
    // Dependent full-time students (18+ or minor dependent) cap earned income at $480
    const isDependentEarnedCapped = m.relationship === 'DEPENDENT' && m.isFullTimeStudent;
    const countableEarned = isDependentEarnedCapped
      ? Math.min(m.earnedIncome, HUD_DEPENDENT_EARNED_CAP)
      : m.earnedIncome;
    earnedIncomeTotal += Math.max(0, countableEarned);
    unearnedIncomeTotal += Math.max(0, m.unearnedIncome);
    studentAidCountableTotal += computeCountableStudentAid(m);
  }

  // HOTMA Net Family Assets & Part IVA / IVB Passbook Imputation
  const includedAssets = assets.filter(
    (a) =>
      !a.isExcluded &&
      a.assetType !== 'RETIREMENT_EXCLUDED' &&
      a.assetType !== 'ABLE_529_EXCLUDED'
  );
  const netAssetsTotal = includedAssets.reduce((sum, a) => sum + Math.max(0, a.cashValue), 0);
  const exceedsAssetThreshold = netAssetsTotal > property.assetThreshold;

  let assetIncomeTotal = 0;
  let usedImputedPassbook = false;
  for (const a of includedAssets) {
    if (!exceedsAssetThreshold) {
      assetIncomeTotal += Math.max(0, a.actualIncome);
    } else if (a.hasCalculableIncome) {
      assetIncomeTotal += Math.max(0, a.actualIncome);
    } else {
      usedImputedPassbook = true;
      assetIncomeTotal += Math.round(Math.max(0, a.cashValue) * property.passbookRate);
    }
  }

  const totalAnnualIncome = Math.round(
    earnedIncomeTotal + unearnedIncomeTotal + studentAidCountableTotal + assetIncomeTotal
  );
  const amiLimitApplied = computeAmiIncomeLimit(property.ami50Base4P, householdSizeCounted, amiPercentTier);
  const pctOfAmiLimit = amiLimitApplied > 0 ? Math.round((totalAnnualIncome / amiLimitApplied) * 100) : 0;
  const isOver140Nau = pctOfAmiLimit > 140;

  // IRS Full-Time Student Rule: waived in Post Year 15 unless Tax-Exempt Bonds are active
  const bondsActive = property.programTypes.some((p) => p.toLowerCase().includes('bond'));
  const studentRuleEnforced = property.compliancePeriod === 'YEARS_1_15' || bondsActive;
  const allFullTimeStudents = countedMembers.length > 0 && countedMembers.every((m) => m.isFullTimeStudent);
  const studentRulePassed =
    !studentRuleEnforced || !allFullTimeStudents || Boolean(studentExemption && studentExemption !== 'NONE');

  const incomeEligible = totalAnnualIncome <= amiLimitApplied && studentRulePassed;

  let verificationDaysOld: number | null = null;
  let verificationExpired120 = false;
  if (verificationDateStr) {
    const verDate = new Date(verificationDateStr + 'T00:00:00');
    const refDate = referenceDateStr ? new Date(referenceDateStr + 'T00:00:00') : new Date();
    if (!Number.isNaN(verDate.getTime()) && !Number.isNaN(refDate.getTime())) {
      verificationDaysOld = Math.floor((refDate.getTime() - verDate.getTime()) / (1000 * 60 * 60 * 24));
      verificationExpired120 = verificationDaysOld > 120;
    }
  }

  return {
    householdSizeCounted,
    excludedMembersCount,
    earnedIncomeTotal,
    unearnedIncomeTotal,
    studentAidCountableTotal,
    netAssetsTotal,
    assetIncomeTotal,
    usedImputedPassbook,
    totalAnnualIncome,
    amiLimitApplied,
    pctOfAmiLimit,
    isOver140Nau,
    allFullTimeStudents,
    studentRulePassed,
    incomeEligible,
    verificationDaysOld,
    verificationExpired120,
  };
}

export interface PropertyComplianceMetrics {
  unitFractionPct: number;
  floorSpaceFractionPct: number;
  applicableFractionPct: number;
  avgIncomeTestPct: number;
  avgIncomeCompliant: boolean;
  occupiedRestrictedCount: number;
  vacantReadyCount: number;
  vacantDirtyCount: number;
  nau140Buildings: string[];
  rentNonCompliantUnits: Unit[];
  overdueMakeReadyUnits: Unit[];
}

export function computePropertyComplianceMetrics(property: Property, units: Unit[]): PropertyComplianceMetrics {
  const propUnits = units.filter((u) => u.propertyId === property.id);
  const restrictedUnits = propUnits.filter((u) => u.programStatus === 'RESTRICTED');

  const totalUnitCount = propUnits.length > 0 ? propUnits.length : property.totalUnits;
  const restrictedCount = propUnits.length > 0 ? restrictedUnits.length : property.lowIncomeUnits;

  const totalSqFt =
    propUnits.length > 0 ? propUnits.reduce((acc, u) => acc + u.sqFt, 0) : property.totalSqFt;
  const restrictedSqFt =
    propUnits.length > 0
      ? restrictedUnits.reduce((acc, u) => acc + u.sqFt, 0)
      : property.lowIncomeSqFt;

  const unitFractionPct = totalUnitCount > 0 ? (restrictedCount / totalUnitCount) * 100 : 0;
  const floorSpaceFractionPct = totalSqFt > 0 ? (restrictedSqFt / totalSqFt) * 100 : 0;
  const applicableFractionPct = Math.min(unitFractionPct, floorSpaceFractionPct);

  const avgIncomeTestPct =
    restrictedUnits.length > 0
      ? restrictedUnits.reduce((sum, u) => sum + u.amiDesignation, 0) / restrictedUnits.length
      : 60;

  const avgIncomeCompliant =
    property.minimumSetAside !== 'AVG_INCOME' || avgIncomeTestPct <= 60.0;

  const nau140Buildings = Array.from(
    new Set(propUnits.filter((u) => u.isOverIncome140).map((u) => u.buildingCode))
  );

  const rentNonCompliantUnits = restrictedUnits.filter((u) => {
    const { grossRent, hasSection8Subsidy } = computeUnitGrossRent(u);
    const maxAllowed = computeMaxGrossRent(property.ami50Base4P, u.bedrooms, u.amiDesignation);
    if (hasSection8Subsidy) {
      // Section 8 recipient tenant-paid rent + UA + non-optional fees cannot exceed max rent if HAP applies
      return grossRent > maxAllowed;
    }
    return grossRent > maxAllowed;
  });

  const todayStr = new Date().toISOString().slice(0, 10);
  const overdueMakeReadyUnits = propUnits.filter(
    (u) =>
      u.occupancyStatus === 'VACANT_DIRTY' &&
      u.makeReadyDeadlineStr !== '' &&
      u.makeReadyDeadlineStr < todayStr
  );

  return {
    unitFractionPct,
    floorSpaceFractionPct,
    applicableFractionPct,
    avgIncomeTestPct,
    avgIncomeCompliant,
    occupiedRestrictedCount: restrictedUnits.filter((u) => u.occupancyStatus === 'OCCUPIED').length,
    vacantReadyCount: propUnits.filter((u) => u.occupancyStatus === 'VACANT_READY').length,
    vacantDirtyCount: propUnits.filter((u) => u.occupancyStatus === 'VACANT_DIRTY').length,
    nau140Buildings,
    rentNonCompliantUnits,
    overdueMakeReadyUnits,
  };
}

/**
 * Evaluates whether a building under 140% NAU lock requires renting a vacant unit to a restricted household
 * (comparable +/- 100 sq ft or smaller unit in the same building).
 */
export function getUnitNauRestriction(unit: Unit, allUnits: Unit[]): {
  lockedByNau: boolean;
  triggerUnitNumbers: string[];
} {
  const overIncomeInBuilding = allUnits.filter(
    (u) =>
      u.propertyId === unit.propertyId &&
      u.buildingCode === unit.buildingCode &&
      u.isOverIncome140 &&
      u.id !== unit.id
  );
  if (overIncomeInBuilding.length === 0) {
    return { lockedByNau: false, triggerUnitNumbers: [] };
  }
  const triggered = overIncomeInBuilding.filter((overUnit) => unit.sqFt <= overUnit.sqFt + 100);
  return {
    lockedByNau: triggered.length > 0,
    triggerUnitNumbers: triggered.map((u) => u.unitNumber),
  };
}

/**
 * Computes HUD 4350.3 120 / 90 / 60 / 30-day notice target dates relative to an anniversary date.
 */
export function computeRecertNoticeSchedule(anniversaryMonth: number, year = new Date().getFullYear()) {
  const monthIdx = Math.max(0, Math.min(11, anniversaryMonth - 1));
  const effective = new Date(year, monthIdx, 1);
  if (effective.getTime() < Date.now() - 1000 * 60 * 60 * 24 * 60) {
    effective.setFullYear(year + 1);
  }
  const subDays = (d: Date, days: number) => {
    const next = new Date(d.getTime() - days * 86400000);
    return next.toISOString().slice(0, 10);
  };
  return {
    effectiveDateStr: effective.toISOString().slice(0, 10),
    due120Str: subDays(effective, 120),
    due90Str: subDays(effective, 90),
    due60Str: subDays(effective, 60),
    due30Str: subDays(effective, 30),
  };
}

export function recommendedAnnualCertType(property: Property): 'ANNUAL_BAR' | 'ANNUAL_FULL_TIC' {
  const is100PctAffordable = property.lowIncomeUnits === property.totalUnits;
  const hasChfaLoanOrSection8 = property.programTypes.some(
    (p) => p.includes('Section 8') || p.includes('CHFA')
  );
  if ((is100PctAffordable || property.compliancePeriod === 'POST_YEAR_15') && !hasChfaLoanOrSection8) {
    return 'ANNUAL_BAR';
  }
  return 'ANNUAL_FULL_TIC';
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export interface AuditRuleCheckResult {
  id: string;
  citation: string;
  ruleName: string;
  category: 'INCOME_HOTMA' | 'STUDENT_RULE' | 'RENT_GROSS' | 'NAU_VACANCY' | 'HUD_4350_3';
  status: 'PASS' | 'WARNING' | 'FAIL';
  detail: string;
}

export function runPortfolioComplianceAudit(
  properties: Property[],
  units: Unit[],
  applications: Application[],
  certifications: Certification[]
): AuditRuleCheckResult[] {
  const checks: AuditRuleCheckResult[] = [];

  for (const prop of properties) {
    const metrics = computePropertyComplianceMetrics(prop, units);
    const propCerts = certifications.filter((c) => c.propertyId === prop.id);
    const propApps = applications.filter((a) => a.propertyId === prop.id);

    checks.push({
      id: `${prop.id}_setaside`,
      citation: 'IRC §42(g)(1) · CHFA Manual Ch. 2',
      ruleName: `${prop.name} — Minimum Set-Aside & Applicable Fraction`,
      category: 'NAU_VACANCY',
      status: metrics.avgIncomeCompliant && metrics.applicableFractionPct > 0 ? 'PASS' : 'FAIL',
      detail:
        prop.minimumSetAside === 'AVG_INCOME'
          ? `Average Income Test mean: ${metrics.avgIncomeTestPct.toFixed(1)}% AMI (Limit ≤ 60.0%). Applicable Fraction: ${metrics.applicableFractionPct.toFixed(1)}%.`
          : `Applicable Fraction: ${metrics.applicableFractionPct.toFixed(1)}% (min of ${metrics.unitFractionPct.toFixed(1)}% units / ${metrics.floorSpaceFractionPct.toFixed(1)}% sq ft).`,
    });

    checks.push({
      id: `${prop.id}_gross_rent`,
      citation: 'IRC §42(g)(2) · HB 25-1090 / CHFA Ch. 4',
      ruleName: `${prop.name} — 30% Max Gross Rent (Tenant Rent + UA + Fees)`,
      category: 'RENT_GROSS',
      status: metrics.rentNonCompliantUnits.length === 0 ? 'PASS' : 'FAIL',
      detail:
        metrics.rentNonCompliantUnits.length === 0
          ? 'All restricted units comply with 30% AMI max gross rent limits excluding Section 8 HAP.'
          : `${metrics.rentNonCompliantUnits.length} unit(s) exceed max gross rent: ${metrics.rentNonCompliantUnits.map((u) => u.unitNumber).join(', ')}.`,
    });

    checks.push({
      id: `${prop.id}_nau_vacant`,
      citation: 'IRS Form 8823 Line 11i & 11h · Vacant Unit / 140% NAU',
      ruleName: `${prop.name} — 140% Next Available Unit & Make-Ready Windows`,
      category: 'NAU_VACANCY',
      status:
        metrics.overdueMakeReadyUnits.length > 0
          ? 'FAIL'
          : metrics.nau140Buildings.length > 0
            ? 'WARNING'
            : 'PASS',
      detail:
        metrics.overdueMakeReadyUnits.length > 0
          ? `Overdue 30-day make-ready deadline on unit(s): ${metrics.overdueMakeReadyUnits.map((u) => u.unitNumber).join(', ')}.`
          : metrics.nau140Buildings.length > 0
            ? `140% NAU rule active in Building(s): ${metrics.nau140Buildings.join(', ')}. Comparable/smaller vacant units locked for restricted leasing.`
            : 'No overdue vacant make-ready deadlines or active 140% NAU building locks.',
    });

    const missingVawa = propApps.filter((a) => !a.vawa5380Provided || !a.vawa5382Provided);
    checks.push({
      id: `${prop.id}_vawa`,
      citation: 'VAWA 2022 · HUD-5380 & HUD-5382',
      ruleName: `${prop.name} — VAWA Notice & Certification Packet Coverage`,
      category: 'HUD_4350_3',
      status: missingVawa.length === 0 ? 'PASS' : 'WARNING',
      detail:
        missingVawa.length === 0
          ? 'All active household applications have HUD-5380 and HUD-5382 logged.'
          : `${missingVawa.length} application(s) still require VAWA HUD-5380/5382 delivery confirmation.`,
    });

    const pendingCorrections = propCerts.filter((c) => c.status === 'CORRECTION_REQUIRED');
    checks.push({
      id: `${prop.id}_tracs`,
      citation: 'HUD Handbook 4350.3 · TRACS / Recertification Queue',
      ruleName: `${prop.name} — Recertification Notices & TRACS Readiness`,
      category: 'HUD_4350_3',
      status: pendingCorrections.length > 0 ? 'FAIL' : 'PASS',
      detail:
        pendingCorrections.length > 0
          ? `${pendingCorrections.length} certification(s) returned for compliance correction.`
          : `${propCerts.length} tracked certification(s) clean with zero unresolved compliance rejections.`,
    });
  }

  return checks;
}
