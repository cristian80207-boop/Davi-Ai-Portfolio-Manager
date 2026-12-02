import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Home,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  computeCountableStudentAid,
  computeMaxGrossRent,
  computeUnitGrossRent,
  evaluateHotmaEligibility,
  formatCurrency,
  getUnitNauRestriction,
} from '../lib/complianceEngine';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import type {
  Application,
  ApplicationStatus,
  HouseholdAssetInput,
  HouseholdMemberInput,
  Property,
  Unit,
  VerificationTier,
} from '../types/compliance';

interface LeasingIntakeViewProps {
  ownerId: string;
  property: Property;
  units: Unit[];
  applications: Application[];
}

export function LeasingIntakeView({
  ownerId,
  property,
  units,
  applications,
}: LeasingIntakeViewProps) {
  const propApps = useMemo(
    () => applications.filter((a) => a.propertyId === property.id),
    [applications, property.id]
  );
  const propUnits = useMemo(
    () => units.filter((u) => u.propertyId === property.id),
    [units, property.id]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ApplicationStatus>('ALL');
  const [selectedAppId, setSelectedAppId] = useState<string>(propApps[0]?.id ?? '');
  const [showNewModal, setShowNewModal] = useState(false);

  const filteredApps = useMemo(() => {
    return propApps.filter((a) => {
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (search.trim()) {
        return a.applicantName.toLowerCase().includes(search.trim().toLowerCase());
      }
      return true;
    });
  }, [propApps, statusFilter, search]);

  const activeApp = useMemo(
    () => propApps.find((a) => a.id === selectedAppId) ?? filteredApps[0] ?? null,
    [propApps, filteredApps, selectedAppId]
  );

  return (
    <div className="space-y-4">
      {/* Top Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search applicant household..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded w-56 focus:outline-none focus:border-slate-900"
            />
          </div>

          <div className="flex border border-slate-300 rounded overflow-hidden text-xs">
            {(
              [
                { key: 'ALL', label: 'All' },
                { key: 'DRAFT', label: 'Draft' },
                { key: 'UNDER_REVIEW', label: 'Review' },
                { key: 'APPROVED', label: 'Approved' },
                { key: 'LEASED', label: 'Leased' },
                { key: 'REJECTED', label: 'Rejected' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-2.5 py-1.5 font-medium cursor-pointer transition-colors ${
                  statusFilter === tab.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setShowNewModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          New Move-In Application
        </button>
      </div>

      {/* Split Layout: Pipeline List + Interactive HOTMA & Unit Assignment Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-600">
              Leasing Intake Pipeline
            </h3>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {filteredApps.length}
            </span>
          </div>

          {filteredApps.length === 0 ? (
            <div className="p-8 text-center">
              <UserPlus className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="mt-2 text-xs font-medium text-slate-900">No applications in queue</p>
              <p className="mt-1 text-xs text-slate-500">
                Create a move-in application to compute HOTMA eligibility and assign an apartment.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-[680px] overflow-y-auto">
              {filteredApps.map((app) => {
                const isSelected = activeApp?.id === app.id;
                const unitObj = propUnits.find((u) => u.id === app.targetUnitId);
                return (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setSelectedAppId(app.id)}
                    className={`w-full text-left p-3.5 transition-colors cursor-pointer ${
                      isSelected ? 'bg-slate-900 text-white' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold truncate">{app.applicantName}</span>
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.5 border rounded-[2px] shrink-0 ${
                          isSelected
                            ? 'border-slate-600 text-slate-200'
                            : app.status === 'APPROVED' || app.status === 'LEASED'
                              ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              : app.status === 'REJECTED'
                                ? 'border-red-200 bg-red-50 text-red-700'
                                : 'border-amber-200 bg-amber-50 text-amber-700'
                        }`}
                      >
                        {app.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div
                      className={`mt-1.5 flex items-center justify-between text-xs font-mono tabular-nums ${
                        isSelected ? 'text-slate-300' : 'text-slate-500'
                      }`}
                    >
                      <span>
                        {app.householdSizeCounted}P · {app.amiPercentTier}% AMI
                        {unitObj ? ` · Unit ${unitObj.unitNumber}` : ' · Unassigned'}
                      </span>
                      <span>{formatCurrency(app.totalAnnualIncome)}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="xl:col-span-8">
          {activeApp ? (
            <ApplicationWorkbench
              key={activeApp.id}
              ownerId={ownerId}
              property={property}
              units={propUnits}
              application={activeApp}
            />
          ) : (
            <div className="bg-white border border-slate-200 rounded-md p-10 text-center">
              <ClipboardCheck className="w-8 h-8 text-slate-400 mx-auto" />
              <p className="mt-2 text-sm font-medium text-slate-900">
                Select or Create an Application
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Evaluate HOTMA income, excluded members, student rules, VAWA compliance, and assign qualified units.
              </p>
            </div>
          )}
        </div>
      </div>

      {showNewModal && (
        <NewApplicationModal
          ownerId={ownerId}
          property={property}
          units={propUnits}
          onClose={() => setShowNewModal(false)}
          onCreated={(newId) => {
            setShowNewModal(false);
            setSelectedAppId(newId);
          }}
        />
      )}
    </div>
  );
}

function ApplicationWorkbench({
  ownerId,
  property,
  units,
  application,
}: {
  ownerId: string;
  property: Property;
  units: Unit[];
  application: Application;
}) {
  const isLocked = application.status === 'LEASED' || application.status === 'REJECTED';

  const [step, setStep] = useState<number>(application.packetStep || 1);
  const [applicantName, setApplicantName] = useState(application.applicantName);
  const [members, setMembers] = useState<HouseholdMemberInput[]>(application.members);
  const [assets, setAssets] = useState<HouseholdAssetInput[]>(application.assets);
  const [amiPercentTier, setAmiPercentTier] = useState<number>(application.amiPercentTier);
  const [studentExemption, setStudentExemption] = useState<string>(
    application.studentExemption || 'NONE'
  );
  const [verificationTier, setVerificationTier] = useState<VerificationTier>(
    application.verificationTier
  );
  const [verificationDateStr, setVerificationDateStr] = useState(application.verificationDateStr);
  const [proposedMoveInDateStr, setProposedMoveInDateStr] = useState(
    application.proposedMoveInDateStr
  );
  const [vawa5380Provided, setVawa5380Provided] = useState(application.vawa5380Provided);
  const [vawa5382Provided, setVawa5382Provided] = useState(application.vawa5382Provided);
  const [targetUnitId, setTargetUnitId] = useState(application.targetUnitId);
  const [notes, setNotes] = useState(application.notes);
  const [rejectionReason, setRejectionReason] = useState(application.rejectionReasonCode);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const hotma = useMemo(
    () =>
      evaluateHotmaEligibility({
        members,
        assets,
        property,
        amiPercentTier,
        studentExemption,
        verificationDateStr,
        referenceDateStr: proposedMoveInDateStr || undefined,
      }),
    [members, assets, property, amiPercentTier, studentExemption, verificationDateStr, proposedMoveInDateStr]
  );

  const vacantUnits = units.filter(
    (u) => u.occupancyStatus === 'VACANT_READY' || u.occupancyStatus === 'VACANT_DIRTY'
  );
  const selectedUnit = units.find((u) => u.id === targetUnitId) ?? null;

  const rentCompliant = useMemo(() => {
    if (!selectedUnit || selectedUnit.programStatus === 'MARKET') return true;
    const { grossRent } = computeUnitGrossRent(selectedUnit);
    const maxAllowed = computeMaxGrossRent(
      property.ami50Base4P,
      selectedUnit.bedrooms,
      selectedUnit.amiDesignation
    );
    return grossRent <= maxAllowed;
  }, [selectedUnit, property.ami50Base4P]);

  const handleSavePacket = async (nextStep?: number) => {
    if (isLocked) return;
    setSaving(true);
    setFeedback(null);
    const finalStep = nextStep ?? step;
    try {
      await updateDoc(doc(db, 'applications', application.id), {
        targetUnitId,
        applicantName: applicantName.trim().slice(0, 160),
        householdSizeCounted: hotma.householdSizeCounted,
        excludedMembersCount: hotma.excludedMembersCount,
        members: members.slice(0, 15),
        assets: assets.slice(0, 25),
        earnedIncomeTotal: hotma.earnedIncomeTotal,
        unearnedIncomeTotal: hotma.unearnedIncomeTotal,
        studentAidCountableTotal: hotma.studentAidCountableTotal,
        netAssetsTotal: hotma.netAssetsTotal,
        assetIncomeTotal: hotma.assetIncomeTotal,
        totalAnnualIncome: hotma.totalAnnualIncome,
        amiPercentTier,
        amiLimitApplied: hotma.amiLimitApplied,
        studentRulePassed: hotma.studentRulePassed,
        studentExemption,
        incomeEligible: hotma.incomeEligible,
        rentCompliant,
        verificationTier,
        vawa5380Provided,
        vawa5382Provided,
        verificationDateStr,
        proposedMoveInDateStr,
        packetStep: finalStep,
        notes: notes.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
      setFeedback('HOTMA calculation & intake packet saved to Firestore.');
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `applications/${application.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleTransitionStatus = async (nextStatus: ApplicationStatus) => {
    if (isLocked) return;
    setSaving(true);
    setFeedback(null);
    try {
      await updateDoc(doc(db, 'applications', application.id), {
        status: nextStatus,
        targetUnitId,
        packetStep: step,
        rejectionReasonCode: nextStatus === 'REJECTED' ? rejectionReason || 'INCOME_OR_STUDENT_INELIGIBLE' : '',
        notes: notes.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });
      setFeedback(`Application status updated to ${nextStatus}.`);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `applications/${application.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleAssignAndLease = async () => {
    if (isLocked || !selectedUnit || !hotma.incomeEligible || !rentCompliant) return;
    setSaving(true);
    setFeedback(null);
    const batch = writeBatch(db);
    const moveInDate = proposedMoveInDateStr || new Date().toISOString().slice(0, 10);
    const moveInMonth = Number(moveInDate.slice(5, 7)) || new Date().getMonth() + 1;
    const certId = makeSafeId('cert');

    const { tenantPaidRent, grossRent } = computeUnitGrossRent(selectedUnit);
    const maxAllowed =
      selectedUnit.programStatus === 'MARKET'
        ? selectedUnit.contractRent
        : computeMaxGrossRent(
            property.ami50Base4P,
            selectedUnit.bedrooms,
            selectedUnit.amiDesignation
          );

    try {
      // 1. Mark Application LEASED
      batch.update(doc(db, 'applications', application.id), {
        status: 'LEASED',
        targetUnitId: selectedUnit.id,
        packetStep: 5,
        rejectionReasonCode: '',
        notes: notes.slice(0, 1000),
        updatedAt: serverTimestamp(),
      });

      // 2. Assign Resident to Target Unit
      batch.update(doc(db, 'units', selectedUnit.id), {
        occupancyStatus: 'OCCUPIED',
        currentResidentName: applicantName.trim().slice(0, 160),
        currentApplicationId: application.id,
        moveInDateStr: moveInDate,
        anniversaryMonth: moveInMonth,
        contractRent: selectedUnit.contractRent,
        utilityAllowance: selectedUnit.utilityAllowance,
        nonOptionalFees: selectedUnit.nonOptionalFees,
        hapSubsidy: selectedUnit.hapSubsidy,
        isOverIncome140: false,
        updatedAt: serverTimestamp(),
      });

      // 3. Create Move-In TIC in Certifications
      batch.set(doc(db, 'certifications', certId), {
        id: certId,
        ownerId,
        propertyId: property.id,
        unitId: selectedUnit.id,
        applicationId: application.id,
        residentName: applicantName.trim().slice(0, 160),
        certType: 'MOVE_IN_TIC',
        effectiveDateStr: moveInDate,
        anniversaryMonth: moveInMonth,
        householdSize: hotma.householdSizeCounted,
        totalAnnualIncome: hotma.totalAnnualIncome,
        amiLimit: hotma.amiLimitApplied,
        pctOfLimit: hotma.pctOfAmiLimit,
        isOver140Nau: false,
        tenantRent: tenantPaidRent,
        utilityAllowance: selectedUnit.utilityAllowance,
        nonOptionalFees: selectedUnit.nonOptionalFees,
        hapSubsidy: selectedUnit.hapSubsidy,
        grossRent,
        maxAllowedGrossRent: maxAllowed,
        notice120SentStr: '',
        notice90SentStr: '',
        notice60SentStr: '',
        notice30SentStr: '',
        deliveryChannels: ['OFFICE_BINDER', 'PORTAL'],
        binderRef: `${selectedUnit.buildingCode} Binder · Tab ${selectedUnit.unitNumber}`,
        tracsStatus: property.programTypes.some((p) => p.includes('Section 8'))
          ? 'PENDING_BATCH'
          : 'NOT_REQUIRED',
        status: 'COMPLETED',
        rejectionNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setFeedback(
        `Assigned ${applicantName} to Unit ${selectedUnit.unitNumber} and generated Move-In TIC.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `applications/${application.id}/lease`);
    } finally {
      setSaving(false);
    }
  };

  const addMember = () => {
    if (members.length >= 15) return;
    setMembers((prev) => [
      ...prev,
      {
        id: makeSafeId('mem'),
        name: 'New Member',
        relationship: 'ADULT_OTHER',
        age: 25,
        isFullTimeStudent: false,
        isExcluded: false,
        earnedIncome: 0,
        unearnedIncome: 0,
        studentAidHea: 0,
        studentAidOther: 0,
        actualCoveredCosts: 0,
      },
    ]);
  };

  const addAsset = () => {
    if (assets.length >= 25) return;
    setAssets((prev) => [
      ...prev,
      {
        id: makeSafeId('ast'),
        ownerName: applicantName.split(' ')[0] || 'Applicant',
        assetType: 'CHECKING_SAVINGS',
        cashValue: 0,
        actualIncome: 0,
        hasCalculableIncome: true,
        isExcluded: false,
      },
    ]);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-md">
      {/* Header */}
      <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-slate-900">{applicantName}</h3>
            <span className="text-xs font-mono px-2 py-0.5 border border-slate-300 bg-slate-50 rounded-[2px]">
              {application.status}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            Counted: {hotma.householdSizeCounted}P (Excluded: {hotma.excludedMembersCount}) · Total
            Income: {formatCurrency(hotma.totalAnnualIncome)} vs {amiPercentTier}% Limit{' '}
            {formatCurrency(hotma.amiLimitApplied)} ({hotma.pctOfAmiLimit}%)
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border rounded-[2px] ${
              hotma.incomeEligible
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-red-200 bg-red-50 text-red-700'
            }`}
          >
            {hotma.incomeEligible ? (
              <>
                <CheckCircle2 className="w-3.5 h-3.5" />
                HOTMA Qualified
              </>
            ) : (
              <>
                <ShieldAlert className="w-3.5 h-3.5" />
                Ineligible / Hold
              </>
            )}
          </span>
        </div>
      </div>

      {/* 5-Step Ordered Packet Navigation */}
      <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
        {[
          { num: 1, label: '1. Household' },
          { num: 2, label: '2. Income & Student' },
          { num: 3, label: '3. HOTMA Assets' },
          { num: 4, label: '4. Verification & VAWA' },
          { num: 5, label: '5. Unit Assignment' },
        ].map((s) => (
          <button
            key={s.num}
            type="button"
            onClick={() => setStep(s.num)}
            className={`px-3 py-1.5 text-xs font-medium rounded border cursor-pointer transition-colors ${
              step === s.num
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div className="mx-5 mt-4 p-3 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded">
          {feedback}
        </div>
      )}

      {isLocked && (
        <div className="mx-5 mt-4 p-3 text-xs text-slate-700 bg-slate-100 border border-slate-300 rounded">
          This application is finalized ({application.status}). Move-in records are locked for audit integrity.
          {application.rejectionReasonCode ? ` Reason: ${application.rejectionReasonCode}` : ''}
        </div>
      )}

      <div className="p-5 space-y-5">
        {/* STEP 1: HOUSEHOLD COMPOSITION */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Primary Household Display Name
                </label>
                <input
                  type="text"
                  disabled={isLocked}
                  value={applicantName}
                  onChange={(e) => setApplicantName(e.target.value)}
                  className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded disabled:bg-slate-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target AMI Limit Tier (%)
                </label>
                <select
                  disabled={isLocked}
                  value={amiPercentTier}
                  onChange={(e) => setAmiPercentTier(Number(e.target.value))}
                  className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded bg-white disabled:bg-slate-50"
                >
                  {[30, 40, 50, 60, 70, 80].map((tier) => (
                    <option key={tier} value={tier}>
                      {tier}% AMI
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center justify-between pt-2">
              <div className="text-xs font-semibold text-slate-800">
                Household Members (Live-In Aides &amp; Foster Children Excluded from Count &amp; Income)
              </div>
              {!isLocked && (
                <button
                  type="button"
                  onClick={addMember}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Member
                </button>
              )}
            </div>

            <div className="space-y-2">
              {members.map((mem, idx) => (
                <div
                  key={mem.id}
                  className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 border border-slate-200 rounded bg-slate-50/50 items-center"
                >
                  <div className="sm:col-span-4">
                    <input
                      type="text"
                      disabled={isLocked}
                      value={mem.name}
                      onChange={(e) => {
                        const next = [...members];
                        next[idx] = { ...mem, name: e.target.value };
                        setMembers(next);
                      }}
                      className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded bg-white"
                      placeholder="Full Name"
                    />
                  </div>
                  <div className="sm:col-span-3">
                    <select
                      disabled={isLocked}
                      value={mem.relationship}
                      onChange={(e) => {
                        const rel = e.target.value as HouseholdMemberInput['relationship'];
                        const excluded = rel === 'LIVE_IN_AIDE' || rel === 'FOSTER';
                        const next = [...members];
                        next[idx] = { ...mem, relationship: rel, isExcluded: excluded };
                        setMembers(next);
                      }}
                      className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                    >
                      <option value="HEAD">Head of Household</option>
                      <option value="CO_HEAD">Co-Head</option>
                      <option value="SPOUSE">Spouse</option>
                      <option value="ADULT_OTHER">Adult (18+)</option>
                      <option value="DEPENDENT">Dependent Child / Student</option>
                      <option value="LIVE_IN_AIDE">Live-in Aide (Excluded)</option>
                      <option value="FOSTER">Foster Child/Adult (Excluded)</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <input
                      type="number"
                      disabled={isLocked}
                      min={0}
                      max={120}
                      value={mem.age}
                      onChange={(e) => {
                        const next = [...members];
                        next[idx] = { ...mem, age: Number(e.target.value) };
                        setMembers(next);
                      }}
                      className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded bg-white"
                      title="Age"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={isLocked}
                        checked={mem.isFullTimeStudent}
                        onChange={(e) => {
                          const next = [...members];
                          next[idx] = { ...mem, isFullTimeStudent: e.target.checked };
                          setMembers(next);
                        }}
                      />
                      FT Student
                    </label>
                  </div>
                  <div className="sm:col-span-1 text-right">
                    {!isLocked && members.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setMembers(members.filter((_, i) => i !== idx))}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 2: HOTMA INCOME & STUDENT RULE */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="text-xs text-slate-600">
              Earned income for Dependent Full-Time Students is automatically capped at{' '}
              <span className="font-mono font-semibold text-slate-900">$480/yr</span> per HOTMA.
              Student financial aid applies the HOTMA 2-Step calculation (HEA §479B excluded).
            </div>

            <div className="space-y-3">
              {members.map((mem, idx) => {
                const aidCountable = computeCountableStudentAid(mem);
                return (
                  <div key={mem.id} className="p-3.5 border border-slate-200 rounded space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-900">
                        {mem.name} ({mem.relationship.replace(/_/g, ' ')})
                      </span>
                      {mem.isExcluded ? (
                        <span className="font-mono text-amber-700">EXCLUDED FROM INCOME</span>
                      ) : (
                        <span className="font-mono text-slate-500">
                          Countable Student Aid: {formatCurrency(aidCountable)}
                        </span>
                      )}
                    </div>

                    {!mem.isExcluded && (
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            Earned ($/yr)
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={0}
                            value={mem.earnedIncome}
                            onChange={(e) => {
                              const next = [...members];
                              next[idx] = { ...mem, earnedIncome: Number(e.target.value) };
                              setMembers(next);
                            }}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            Unearned ($/yr)
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={0}
                            value={mem.unearnedIncome}
                            onChange={(e) => {
                              const next = [...members];
                              next[idx] = { ...mem, unearnedIncome: Number(e.target.value) };
                              setMembers(next);
                            }}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            HEA §479B Aid
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={0}
                            value={mem.studentAidHea}
                            onChange={(e) => {
                              const next = [...members];
                              next[idx] = { ...mem, studentAidHea: Number(e.target.value) };
                              setMembers(next);
                            }}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            Other Aid
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={0}
                            value={mem.studentAidOther}
                            onChange={(e) => {
                              const next = [...members];
                              next[idx] = { ...mem, studentAidOther: Number(e.target.value) };
                              setMembers(next);
                            }}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] text-slate-500 mb-0.5">
                            Covered Costs
                          </label>
                          <input
                            type="number"
                            disabled={isLocked}
                            min={0}
                            value={mem.actualCoveredCosts}
                            onChange={(e) => {
                              const next = [...members];
                              next[idx] = { ...mem, actualCoveredCosts: Number(e.target.value) };
                              setMembers(next);
                            }}
                            className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {hotma.allFullTimeStudents && (
              <div
                className={`p-3.5 border rounded text-xs space-y-2 ${
                  hotma.studentRulePassed
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                <div className="font-semibold">
                  IRS Full-Time Student Household Rule Triggered (5+ Calendar Months/Yr)
                </div>
                <p>
                  All counted members are full-time students. Select a qualifying IRC §42(i)(3)(D)
                  exemption or application cannot be approved for LIHTC Years 1–15.
                </p>
                <select
                  disabled={isLocked}
                  value={studentExemption}
                  onChange={(e) => setStudentExemption(e.target.value)}
                  className="w-full sm:w-96 px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white text-slate-900"
                >
                  <option value="NONE">No Qualifying Exemption (Ineligible)</option>
                  <option value="TANF">TANF Assistance Recipient</option>
                  <option value="SINGLE_PARENT">Single Parent w/ Dependent Child(ren)</option>
                  <option value="MARRIED_JOINT">Married Filing Joint Tax Return</option>
                  <option value="WIOA_JOB_TRAINING">WIOA / Gov-Supported Job Training</option>
                  <option value="FORMER_FOSTER_CARE">Former Foster Care Youth</option>
                </select>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: HOTMA ASSETS & PASSBOOK */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="text-xs text-slate-600">
                Net Counted Assets:{' '}
                <strong className="font-mono text-slate-900">
                  {formatCurrency(hotma.netAssetsTotal)}
                </strong>{' '}
                vs Threshold{' '}
                <strong className="font-mono text-slate-900">
                  {formatCurrency(property.assetThreshold)}
                </strong>{' '}
                →{' '}
                <span className="font-semibold text-slate-900">
                  {hotma.netAssetsTotal > property.assetThreshold
                    ? `Part IVB (3rd-Party Required · ${(property.passbookRate * 100).toFixed(2)}% Passbook Imputed on Non-Calculable)`
                    : 'Part IVA (Self-Cert Allowed · Actual Income Only)'}
                </span>
              </div>
              {!isLocked && (
                <button
                  type="button"
                  onClick={addAsset}
                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  Add Asset
                </button>
              )}
            </div>

            {assets.length === 0 ? (
              <div className="p-6 text-center border border-dashed border-slate-300 rounded text-xs text-slate-500">
                No household assets entered. Under HOTMA, self-certification is valid when net family
                assets are ≤ {formatCurrency(property.assetThreshold)}.
              </div>
            ) : (
              <div className="space-y-2">
                {assets.map((ast, idx) => (
                  <div
                    key={ast.id}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-3 border border-slate-200 rounded bg-slate-50/50 items-center"
                  >
                    <div className="sm:col-span-3">
                      <select
                        disabled={isLocked}
                        value={ast.assetType}
                        onChange={(e) => {
                          const t = e.target.value as HouseholdAssetInput['assetType'];
                          const excluded = t === 'RETIREMENT_EXCLUDED' || t === 'ABLE_529_EXCLUDED';
                          const next = [...assets];
                          next[idx] = { ...ast, assetType: t, isExcluded: excluded };
                          setAssets(next);
                        }}
                        className="w-full px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                      >
                        <option value="CHECKING_SAVINGS">Checking / Savings</option>
                        <option value="CD_MONEY_MARKET">CD / Money Market</option>
                        <option value="STOCKS_BONDS">Stocks / Mutual Funds</option>
                        <option value="REAL_ESTATE">Real Estate Equity</option>
                        <option value="NON_NECESSARY_PERSONAL">Non-Necessary Personal Prop</option>
                        <option value="DISPOSED_LT_FMV">Disposed &lt; FMV (2-Yr Lookback)</option>
                        <option value="RETIREMENT_EXCLUDED">IRA / 401k / 403b (Excluded)</option>
                        <option value="ABLE_529_EXCLUDED">ABLE / 529 Plan (Excluded)</option>
                      </select>
                    </div>
                    <div className="sm:col-span-3">
                      <input
                        type="number"
                        disabled={isLocked}
                        min={0}
                        value={ast.cashValue}
                        onChange={(e) => {
                          const next = [...assets];
                          next[idx] = { ...ast, cashValue: Number(e.target.value) };
                          setAssets(next);
                        }}
                        placeholder="Cash Value"
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded bg-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <input
                        type="number"
                        disabled={isLocked || ast.isExcluded}
                        min={0}
                        value={ast.actualIncome}
                        onChange={(e) => {
                          const next = [...assets];
                          next[idx] = { ...ast, actualIncome: Number(e.target.value) };
                          setAssets(next);
                        }}
                        placeholder="Actual Inc"
                        className="w-full px-2 py-1 text-xs font-mono tabular-nums border border-slate-300 rounded bg-white disabled:bg-slate-100"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          disabled={isLocked || ast.isExcluded}
                          checked={ast.hasCalculableIncome}
                          onChange={(e) => {
                            const next = [...assets];
                            next[idx] = { ...ast, hasCalculableIncome: e.target.checked };
                            setAssets(next);
                          }}
                        />
                        Actual Inc Known
                      </label>
                    </div>
                    <div className="sm:col-span-1 text-right">
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={() => setAssets(assets.filter((_, i) => i !== idx))}
                          className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* STEP 4: VERIFICATION HIERARCHY & VAWA */}
        {step === 4 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  HUD Verification Hierarchy Tier
                </label>
                <select
                  disabled={isLocked}
                  value={verificationTier}
                  onChange={(e) => setVerificationTier(e.target.value as VerificationTier)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="THIRD_PARTY_WRITTEN">Third-Party Written (LIHTC Move-In Std)</option>
                  <option value="EIV_MIXED">EIV + Third-Party (PBCA Mixed-Income)</option>
                  <option value="ORAL_VERBAL">Oral / Documented Verbal Clarification</option>
                  <option value="SELF_CERT">Self-Certification (Assets ≤ Threshold / BAR)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Verification Effective Date
                </label>
                <input
                  type="date"
                  disabled={isLocked}
                  value={verificationDateStr}
                  onChange={(e) => setVerificationDateStr(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Proposed Move-In Date
                </label>
                <input
                  type="date"
                  disabled={isLocked}
                  value={proposedMoveInDateStr}
                  onChange={(e) => setProposedMoveInDateStr(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            {hotma.verificationExpired120 && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Verification window exceeds 120 days ({hotma.verificationDaysOld} days before
                move-in). Re-verify income prior to TIC signature.
              </div>
            )}

            <div className="p-4 border border-slate-200 rounded space-y-2.5 bg-slate-50/60">
              <div className="text-xs font-semibold text-slate-900">
                VAWA Mandatory Disclosures (Required Upon Offer OR Rejection)
              </div>
              <div className="flex flex-wrap gap-5 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={vawa5380Provided}
                    onChange={(e) => setVawa5380Provided(e.target.checked)}
                  />
                  HUD-5380 Notice of Occupancy Rights Provided
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={isLocked}
                    checked={vawa5382Provided}
                    onChange={(e) => setVawa5382Provided(e.target.checked)}
                  />
                  HUD-5382 Certification Form Provided
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Compliance Processor Notes
              </label>
              <textarea
                rows={2}
                disabled={isLocked}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded"
              />
            </div>
          </div>
        )}

        {/* STEP 5: UNIT ASSIGNMENT & MOVE-IN EXECUTION */}
        {step === 5 && (
          <div className="space-y-4">
            <div className="text-xs text-slate-600">
              Select an available apartment unit to match against household size, AMI tier, 140% NAU
              building lock, and 30% max gross rent.
            </div>

            {vacantUnits.length === 0 ? (
              <div className="p-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded">
                No vacant units are currently available in {property.name}. Add or vacate a unit on the
                Apartments tab.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {vacantUnits.map((u) => {
                  const isTarget = targetUnitId === u.id;
                  const { grossRent } = computeUnitGrossRent(u);
                  const maxAllowed =
                    u.programStatus === 'MARKET'
                      ? null
                      : computeMaxGrossRent(property.ami50Base4P, u.bedrooms, u.amiDesignation);
                  const unitRentOk = maxAllowed === null || grossRent <= maxAllowed;
                  const nau = getUnitNauRestriction(u, units);
                  const amiCompatible =
                    u.programStatus === 'MARKET' || amiPercentTier <= u.amiDesignation;

                  return (
                    <button
                      key={u.id}
                      type="button"
                      disabled={isLocked}
                      onClick={() => setTargetUnitId(u.id)}
                      className={`text-left p-3.5 border rounded transition-colors cursor-pointer ${
                        isTarget
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-semibold text-sm">
                          Unit {u.unitNumber} ({u.buildingCode})
                        </span>
                        <span
                          className={`text-[11px] font-mono px-1.5 py-0.5 border rounded-[2px] ${
                            isTarget ? 'border-slate-600 text-slate-200' : 'border-slate-300'
                          }`}
                        >
                          {u.programStatus === 'MARKET' ? 'MARKET' : `${u.amiDesignation}% AMI`}
                        </span>
                      </div>
                      <div
                        className={`mt-1.5 text-xs font-mono tabular-nums ${
                          isTarget ? 'text-slate-300' : 'text-slate-600'
                        }`}
                      >
                        {u.bedrooms} BR · {u.sqFt} sf · Gross {formatCurrency(grossRent)}
                        {maxAllowed !== null ? ` / Max ${formatCurrency(maxAllowed)}` : ''}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-2 text-[11px]">
                        {!unitRentOk && <span className="text-red-500 font-medium">Gross Rent Overage</span>}
                        {!amiCompatible && (
                          <span className="text-amber-500 font-medium">
                            Household Tier ({amiPercentTier}%) &gt; Unit ({u.amiDesignation}%)
                          </span>
                        )}
                        {nau.lockedByNau && (
                          <span className="text-amber-400 font-medium">
                            140% NAU Restricted Only
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {!isLocked && (
              <div className="p-4 border border-slate-200 rounded bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-600">
                  {selectedUnit ? (
                    <>
                      Ready to assign <strong>{applicantName}</strong> to{' '}
                      <strong className="font-mono">Unit {selectedUnit.unitNumber}</strong> and
                      issue Move-In TIC.
                    </>
                  ) : (
                    'Select a vacant unit above to execute move-in assignment.'
                  )}
                </div>
                <button
                  type="button"
                  disabled={
                    saving ||
                    !selectedUnit ||
                    !hotma.incomeEligible ||
                    !rentCompliant ||
                    !vawa5380Provided
                  }
                  onClick={handleAssignAndLease}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded disabled:opacity-40 cursor-pointer shrink-0"
                >
                  <Home className="w-3.5 h-3.5" />
                  Assign Unit &amp; Execute Move-In TIC
                </button>
              </div>
            )}
          </div>
        )}

        {/* Footer Action Bar */}
        {!isLocked && (
          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePacket()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save HOTMA Worksheet'}
              </button>
              {application.status !== 'APPROVED' && (
                <button
                  type="button"
                  disabled={saving || !hotma.incomeEligible}
                  onClick={() => handleTransitionStatus('APPROVED')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded hover:bg-emerald-100 disabled:opacity-40 cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5" />
                  Approve Qualification
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Rejection reason code..."
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded w-44"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => handleTransitionStatus('REJECTED')}
                className="px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
              >
                Reject (+VAWA)
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function NewApplicationModal({
  ownerId,
  property,
  units,
  onClose,
  onCreated,
}: {
  ownerId: string;
  property: Property;
  units: Unit[];
  onClose: () => void;
  onCreated: (appId: string) => void;
}) {
  const [applicantName, setApplicantName] = useState('');
  const [amiPercentTier, setAmiPercentTier] = useState(60);
  const [earnedIncome, setEarnedIncome] = useState(38000);
  const [targetUnitId, setTargetUnitId] = useState('');
  const [saving, setSaving] = useState(false);

  const vacantUnits = units.filter(
    (u) => u.occupancyStatus === 'VACANT_READY' || u.occupancyStatus === 'VACANT_DIRTY'
  );

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (applicantName.trim().length < 2) return;
    setSaving(true);
    const appId = makeSafeId('app');
    const todayStr = new Date().toISOString().slice(0, 10);
    const moveInStr = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);

    const members: HouseholdMemberInput[] = [
      {
        id: 'm1',
        name: applicantName.trim(),
        relationship: 'HEAD',
        age: 32,
        isFullTimeStudent: false,
        isExcluded: false,
        earnedIncome: Math.max(0, Number(earnedIncome)),
        unearnedIncome: 0,
        studentAidHea: 0,
        studentAidOther: 0,
        actualCoveredCosts: 0,
      },
    ];

    const calc = evaluateHotmaEligibility({
      members,
      assets: [],
      property,
      amiPercentTier,
      studentExemption: 'NONE',
      verificationDateStr: todayStr,
      referenceDateStr: moveInStr,
    });

    try {
      await setDoc(doc(db, 'applications', appId), {
        id: appId,
        ownerId,
        propertyId: property.id,
        targetUnitId,
        applicantName: applicantName.trim().slice(0, 160),
        householdSizeCounted: calc.householdSizeCounted,
        excludedMembersCount: 0,
        members,
        assets: [],
        earnedIncomeTotal: calc.earnedIncomeTotal,
        unearnedIncomeTotal: 0,
        studentAidCountableTotal: 0,
        netAssetsTotal: 0,
        assetIncomeTotal: 0,
        totalAnnualIncome: calc.totalAnnualIncome,
        amiPercentTier,
        amiLimitApplied: calc.amiLimitApplied,
        studentRulePassed: calc.studentRulePassed,
        studentExemption: 'NONE',
        incomeEligible: calc.incomeEligible,
        rentCompliant: true,
        verificationTier: 'THIRD_PARTY_WRITTEN',
        vawa5380Provided: true,
        vawa5382Provided: true,
        verificationDateStr: todayStr,
        proposedMoveInDateStr: moveInStr,
        packetStep: 1,
        status: 'DRAFT',
        rejectionReasonCode: '',
        notes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onCreated(appId);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `applications/${appId}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">New Move-In Application</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleCreate} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Head of Household Name
            </label>
            <input
              type="text"
              required
              value={applicantName}
              onChange={(e) => setApplicantName(e.target.value)}
              placeholder="e.g., Jordan Vance"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Target AMI Tier</label>
              <select
                value={amiPercentTier}
                onChange={(e) => setAmiPercentTier(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded bg-white"
              >
                {[30, 50, 60, 80].map((t) => (
                  <option key={t} value={t}>
                    {t}% AMI
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Initial Gross Earned ($)
              </label>
              <input
                type="number"
                min={0}
                value={earnedIncome}
                onChange={(e) => setEarnedIncome(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preferred Vacant Unit (Optional)
            </label>
            <select
              value={targetUnitId}
              onChange={(e) => setTargetUnitId(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
            >
              <option value="">Assign later in Step 5</option>
              {vacantUnits.map((u) => (
                <option key={u.id} value={u.id}>
                  Unit {u.unitNumber} ({u.bedrooms}BR · {u.amiDesignation}% AMI)
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium border border-slate-300 rounded cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create Application'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
