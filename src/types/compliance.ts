import type { Timestamp } from 'firebase/firestore';

export type MinimumSetAside = '20_50' | '40_60' | 'AVG_INCOME';
export type CompliancePeriod = 'YEARS_1_15' | 'POST_YEAR_15';
export type UnitProgramStatus = 'RESTRICTED' | 'MARKET';
export type UnitOccupancyStatus =
  | 'VACANT_DIRTY'
  | 'VACANT_READY'
  | 'OCCUPIED'
  | 'NOTICE_TO_VACATE';

export type VerificationTier =
  | 'THIRD_PARTY_WRITTEN'
  | 'EIV_MIXED'
  | 'ORAL_VERBAL'
  | 'SELF_CERT';

export type ApplicationStatus =
  | 'DRAFT'
  | 'UNDER_REVIEW'
  | 'APPROVED'
  | 'LEASED'
  | 'REJECTED';

export type CertType =
  | 'MOVE_IN_TIC'
  | 'ANNUAL_FULL_TIC'
  | 'ANNUAL_BAR'
  | 'INTERIM_TIC'
  | 'UNIT_TRANSFER_TIC'
  | 'MOVE_OUT';

export type TracsStatus =
  | 'NOT_REQUIRED'
  | 'PENDING_BATCH'
  | 'VALIDATED'
  | 'TRANSMITTED';

export type CertificationStatus =
  | 'UPCOMING'
  | 'NOTICES_ACTIVE'
  | 'IN_REVIEW'
  | 'CORRECTION_REQUIRED'
  | 'COMPLETED';

export type UserRole = 'manager' | 'compliance_officer' | 'admin';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  organization: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Property {
  id: string;
  ownerId: string;
  name: string;
  address: string;
  city: string;
  county: string;
  state: string;
  zip: string;
  binCode: string;
  programTypes: string[];
  minimumSetAside: MinimumSetAside;
  compliancePeriod: CompliancePeriod;
  totalUnits: number;
  lowIncomeUnits: number;
  totalSqFt: number;
  lowIncomeSqFt: number;
  passbookRate: number;
  assetThreshold: number;
  ami50Base4P: number;
  ua0BR: number;
  ua1BR: number;
  ua2BR: number;
  ua3BR: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Unit {
  id: string;
  ownerId: string;
  propertyId: string;
  unitNumber: string;
  buildingCode: string;
  bedrooms: number;
  sqFt: number;
  amiDesignation: number;
  programStatus: UnitProgramStatus;
  occupancyStatus: UnitOccupancyStatus;
  vacatedAtStr: string;
  makeReadyDeadlineStr: string;
  contractRent: number;
  utilityAllowance: number;
  nonOptionalFees: number;
  hapSubsidy: number;
  currentResidentName: string;
  currentApplicationId: string;
  moveInDateStr: string;
  anniversaryMonth: number;
  isOverIncome140: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface HouseholdMemberInput {
  id: string;
  name: string;
  relationship: 'HEAD' | 'CO_HEAD' | 'SPOUSE' | 'ADULT_OTHER' | 'DEPENDENT' | 'LIVE_IN_AIDE' | 'FOSTER';
  age: number;
  isFullTimeStudent: boolean;
  isExcluded: boolean;
  earnedIncome: number;
  unearnedIncome: number;
  studentAidHea: number;
  studentAidOther: number;
  actualCoveredCosts: number;
}

export interface HouseholdAssetInput {
  id: string;
  ownerName: string;
  assetType:
    | 'CHECKING_SAVINGS'
    | 'CD_MONEY_MARKET'
    | 'STOCKS_BONDS'
    | 'REAL_ESTATE'
    | 'RETIREMENT_EXCLUDED'
    | 'ABLE_529_EXCLUDED'
    | 'NON_NECESSARY_PERSONAL'
    | 'DISPOSED_LT_FMV';
  cashValue: number;
  actualIncome: number;
  hasCalculableIncome: boolean;
  isExcluded: boolean;
}

export interface Application {
  id: string;
  ownerId: string;
  propertyId: string;
  targetUnitId: string;
  applicantName: string;
  householdSizeCounted: number;
  excludedMembersCount: number;
  members: HouseholdMemberInput[];
  assets: HouseholdAssetInput[];
  earnedIncomeTotal: number;
  unearnedIncomeTotal: number;
  studentAidCountableTotal: number;
  netAssetsTotal: number;
  assetIncomeTotal: number;
  totalAnnualIncome: number;
  amiPercentTier: number;
  amiLimitApplied: number;
  studentRulePassed: boolean;
  studentExemption: string;
  incomeEligible: boolean;
  rentCompliant: boolean;
  verificationTier: VerificationTier;
  vawa5380Provided: boolean;
  vawa5382Provided: boolean;
  verificationDateStr: string;
  proposedMoveInDateStr: string;
  packetStep: number;
  status: ApplicationStatus;
  rejectionReasonCode: string;
  notes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface Certification {
  id: string;
  ownerId: string;
  propertyId: string;
  unitId: string;
  applicationId: string;
  residentName: string;
  certType: CertType;
  effectiveDateStr: string;
  anniversaryMonth: number;
  householdSize: number;
  totalAnnualIncome: number;
  amiLimit: number;
  pctOfLimit: number;
  isOver140Nau: boolean;
  tenantRent: number;
  utilityAllowance: number;
  nonOptionalFees: number;
  hapSubsidy: number;
  grossRent: number;
  maxAllowedGrossRent: number;
  notice120SentStr: string;
  notice90SentStr: string;
  notice60SentStr: string;
  notice30SentStr: string;
  deliveryChannels: string[];
  binderRef: string;
  tracsStatus: TracsStatus;
  status: CertificationStatus;
  rejectionNotes: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export const FIELD_LIMITS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  ID_MAX: 128,
  NAME_MAX: 160,
  SHORT_MAX: 32,
  DATE_MAX: 24,
  NOTES_MAX: 1000,
  REJECTION_MAX: 500,
  MEMBERS_MAX: 15,
  ASSETS_MAX: 25,
} as const;
