import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FileSpreadsheet,
  FolderArchive,
  Mail,
  Plus,
  Printer,
  RotateCcw,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  computeAmiIncomeLimit,
  computeMaxGrossRent,
  computeRecertNoticeSchedule,
  formatCurrency,
  recommendedAnnualCertType,
} from '../lib/complianceEngine';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import type {
  Certification,
  CertificationStatus,
  CertType,
  Property,
  TracsStatus,
  Unit,
} from '../types/compliance';

interface RecertificationViewProps {
  ownerId: string;
  property: Property;
  units: Unit[];
  certifications: Certification[];
}

export function RecertificationView({
  ownerId,
  property,
  units,
  certifications,
}: RecertificationViewProps) {
  const propCerts = useMemo(
    () => certifications.filter((c) => c.propertyId === property.id),
    [certifications, property.id]
  );
  const propUnits = useMemo(
    () => units.filter((u) => u.propertyId === property.id),
    [units, property.id]
  );

  const [statusFilter, setStatusFilter] = useState<'ALL' | CertificationStatus>('ALL');
  const [selectedCert, setSelectedCert] = useState<Certification | null>(null);
  const [printTicCert, setPrintTicCert] = useState<Certification | null>(null);
  const [showNewCertModal, setShowNewCertModal] = useState(false);

  const filteredCerts = useMemo(
    () =>
      propCerts.filter((c) => (statusFilter === 'ALL' ? true : c.status === statusFilter)),
    [propCerts, statusFilter]
  );

  const suggestedAnnual = recommendedAnnualCertType(property);

  return (
    <div className="space-y-4">
      {/* Header & Operational Separation Banner */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-slate-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              Recertification, Notice Timelines &amp; TRACS 4350 Queue
            </h3>
            <span className="text-[11px] font-mono px-2 py-0.5 border border-slate-300 bg-slate-50 rounded-[2px]">
              Default Annual Form: {suggestedAnnual === 'ANNUAL_BAR' ? 'BAR (Basic Annual)' : 'Full TIC'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            HUD Handbook 4350.3 120 / 90 / 60 / 30-day notice verification, physical office binder tracking, 140% NAU checks, and TRACS batch prep.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border border-slate-300 rounded overflow-hidden text-xs">
            {(
              [
                { key: 'ALL', label: 'All' },
                { key: 'NOTICES_ACTIVE', label: 'Notices' },
                { key: 'IN_REVIEW', label: 'In Review' },
                { key: 'CORRECTION_REQUIRED', label: 'Rejected' },
                { key: 'COMPLETED', label: 'Completed' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setStatusFilter(tab.key)}
                className={`px-2.5 py-1.5 font-medium cursor-pointer ${
                  statusFilter === tab.key
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowNewCertModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Schedule Recertification
          </button>
        </div>
      </div>

      {/* Certifications Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filteredCerts.length === 0 ? (
          <div className="p-10 text-center">
            <FileSpreadsheet className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-900">No certification packets found</p>
            <p className="mt-1 text-xs text-slate-500">
              Schedule an annual, interim, or move-in certification for occupied households.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="px-4 py-2.5 text-left font-semibold">Resident / Unit</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Cert Type / Effective</th>
                  <th className="px-3 py-2.5 text-left font-semibold">120 / 90 / 60 / 30 Notices</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Income vs Limit</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gross Rent</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Binder / TRACS / Status</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredCerts.map((cert) => {
                  const unit = propUnits.find((u) => u.id === cert.unitId);
                  return (
                    <tr key={cert.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900">{cert.residentName}</div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Unit {unit?.unitNumber ?? '—'} · {cert.householdSize}P
                        </div>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-mono font-medium text-slate-800">
                          {cert.certType.replace(/_/g, ' ')}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500">
                          Eff {cert.effectiveDateStr || 'TBD'}
                        </div>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 font-mono text-[11px]">
                          {[
                            { label: '120', val: cert.notice120SentStr },
                            { label: '90', val: cert.notice90SentStr },
                            { label: '60', val: cert.notice60SentStr },
                            { label: '30', val: cert.notice30SentStr },
                          ].map((n) => (
                            <span
                              key={n.label}
                              title={n.val ? `Sent ${n.val}` : 'Pending'}
                              className={`px-1.5 py-0.5 border rounded-[2px] ${
                                n.val
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                  : 'bg-slate-50 border-slate-200 text-slate-400'
                              }`}
                            >
                              {n.label}d
                            </span>
                          ))}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500">
                          {cert.deliveryChannels.join(' · ') || 'No channel logged'}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div className="font-medium text-slate-900">
                          {formatCurrency(cert.totalAnnualIncome)}
                        </div>
                        <div
                          className={`text-[11px] ${
                            cert.isOver140Nau ? 'text-red-600 font-semibold' : 'text-slate-500'
                          }`}
                        >
                          {cert.pctOfLimit}% of {formatCurrency(cert.amiLimit)}
                          {cert.isOver140Nau ? ' (>140% NAU)' : ''}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={
                            cert.grossRent > cert.maxAllowedGrossRent
                              ? 'text-red-600 font-semibold'
                              : 'text-slate-900'
                          }
                        >
                          {formatCurrency(cert.grossRent)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Max {formatCurrency(cert.maxAllowedGrossRent)}
                        </div>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[11px] font-medium px-1.5 py-0.5 border rounded-[2px] ${
                              cert.status === 'COMPLETED'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : cert.status === 'CORRECTION_REQUIRED'
                                  ? 'border-red-200 bg-red-50 text-red-700'
                                  : cert.status === 'IN_REVIEW'
                                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                                    : 'border-sky-200 bg-sky-50 text-sky-700'
                            }`}
                          >
                            {cert.status.replace(/_/g, ' ')}
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            TRACS: {cert.tracsStatus}
                          </span>
                        </div>
                        <div className="mt-1 text-[11px] text-slate-500 flex items-center gap-1">
                          <FolderArchive className="w-3 h-3" />
                          {cert.binderRef || 'Binder Tab Unassigned'}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setPrintTicCert(cert)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            <Printer className="w-3 h-3" />
                            TIC
                          </button>
                          {cert.status !== 'COMPLETED' && (
                            <button
                              type="button"
                              onClick={() => setSelectedCert(cert)}
                              className="px-2.5 py-1 text-[11px] font-semibold bg-slate-900 text-white rounded hover:bg-slate-800 cursor-pointer"
                            >
                              Process
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedCert && (
        <CertificationDrawerModal
          property={property}
          units={propUnits}
          cert={selectedCert}
          onClose={() => setSelectedCert(null)}
        />
      )}

      {printTicCert && (
        <TicPreviewModal
          property={property}
          unit={propUnits.find((u) => u.id === printTicCert.unitId) ?? null}
          cert={printTicCert}
          onClose={() => setPrintTicCert(null)}
        />
      )}

      {showNewCertModal && (
        <NewCertificationModal
          ownerId={ownerId}
          property={property}
          units={propUnits}
          onClose={() => setShowNewCertModal(false)}
        />
      )}
    </div>
  );
}

function CertificationDrawerModal({
  property,
  units,
  cert,
  onClose,
}: {
  property: Property;
  units: Unit[];
  cert: Certification;
  onClose: () => void;
}) {
  const unit = units.find((u) => u.id === cert.unitId) ?? null;
  const schedule = computeRecertNoticeSchedule(cert.anniversaryMonth);

  const [notice120SentStr, setNotice120SentStr] = useState(cert.notice120SentStr);
  const [notice90SentStr, setNotice90SentStr] = useState(cert.notice90SentStr);
  const [notice60SentStr, setNotice60SentStr] = useState(cert.notice60SentStr);
  const [notice30SentStr, setNotice30SentStr] = useState(cert.notice30SentStr);
  const [deliveryChannels, setDeliveryChannels] = useState<string[]>(cert.deliveryChannels);
  const [binderRef, setBinderRef] = useState(cert.binderRef);
  const [totalAnnualIncome, setTotalAnnualIncome] = useState(cert.totalAnnualIncome);
  const [rejectionNotes, setRejectionNotes] = useState(cert.rejectionNotes);
  const [tracsStatus, setTracsStatus] = useState<TracsStatus>(cert.tracsStatus);
  const [saving, setSaving] = useState(false);

  const pctOfLimit =
    cert.amiLimit > 0 ? Math.round((totalAnnualIncome / cert.amiLimit) * 100) : cert.pctOfLimit;
  const isOver140Nau = pctOfLimit > 140;

  const toggleChannel = (ch: string) => {
    setDeliveryChannels((prev) =>
      prev.includes(ch) ? prev.filter((x) => x !== ch) : [...prev, ch].slice(0, 4)
    );
  };

  const handleSaveNotices = async () => {
    setSaving(true);
    try {
      await updateDoc(doc(db, 'certifications', cert.id), {
        notice120SentStr,
        notice90SentStr,
        notice60SentStr,
        notice30SentStr,
        deliveryChannels,
        binderRef: binderRef.slice(0, 160),
        status: cert.status === 'UPCOMING' ? 'NOTICES_ACTIVE' : cert.status,
        updatedAt: serverTimestamp(),
      });
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `certifications/${cert.id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleSavePacketDecision = async (nextStatus: CertificationStatus) => {
    setSaving(true);
    const batch = writeBatch(db);
    try {
      batch.update(doc(db, 'certifications', cert.id), {
        unitId: cert.unitId,
        certType: cert.certType,
        effectiveDateStr: cert.effectiveDateStr,
        anniversaryMonth: cert.anniversaryMonth,
        householdSize: cert.householdSize,
        totalAnnualIncome: Math.max(0, Number(totalAnnualIncome)),
        amiLimit: cert.amiLimit,
        pctOfLimit,
        isOver140Nau,
        tenantRent: cert.tenantRent,
        utilityAllowance: cert.utilityAllowance,
        nonOptionalFees: cert.nonOptionalFees,
        hapSubsidy: cert.hapSubsidy,
        grossRent: cert.grossRent,
        maxAllowedGrossRent: cert.maxAllowedGrossRent,
        binderRef: binderRef.slice(0, 160),
        status: nextStatus,
        rejectionNotes:
          nextStatus === 'CORRECTION_REQUIRED'
            ? rejectionNotes.slice(0, 500) || 'Returned by compliance review.'
            : '',
        tracsStatus:
          nextStatus === 'COMPLETED' && tracsStatus === 'PENDING_BATCH'
            ? 'VALIDATED'
            : tracsStatus,
        updatedAt: serverTimestamp(),
      });

      // Sync 140% NAU flag onto Unit if applicable
      if (unit && unit.isOverIncome140 !== isOver140Nau) {
        batch.update(doc(db, 'units', unit.id), {
          unitNumber: unit.unitNumber,
          buildingCode: unit.buildingCode,
          bedrooms: unit.bedrooms,
          sqFt: unit.sqFt,
          amiDesignation: unit.amiDesignation,
          programStatus: unit.programStatus,
          contractRent: unit.contractRent,
          utilityAllowance: unit.utilityAllowance,
          nonOptionalFees: unit.nonOptionalFees,
          hapSubsidy: unit.hapSubsidy,
          isOverIncome140: isOver140Nau,
          occupancyStatus: unit.occupancyStatus,
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `certifications/${cert.id}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-2xl my-8">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h3 className="text-base font-semibold text-slate-900">
              Recertification Packet — {cert.residentName}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5 font-mono">
              Unit {unit?.unitNumber ?? '—'} · {cert.certType.replace(/_/g, ' ')} · Eff{' '}
              {cert.effectiveDateStr}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
          {cert.rejectionNotes && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
              <strong>Returned for Correction:</strong> {cert.rejectionNotes}
            </div>
          )}

          {/* 120 / 90 / 60 / 30 Notice Timeline */}
          <div className="border border-slate-200 rounded p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5" />
                HUD 4350.3 Notice Countdown &amp; Office Binder Reference
              </div>
              <span className="text-[11px] font-mono text-slate-500">
                120d Target: {schedule.due120Str}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                { label: '120-Day Notice', val: notice120SentStr, set: setNotice120SentStr },
                { label: '90-Day Notice', val: notice90SentStr, set: setNotice90SentStr },
                { label: '60-Day Notice', val: notice60SentStr, set: setNotice60SentStr },
                { label: '30-Day Notice', val: notice30SentStr, set: setNotice30SentStr },
              ].map((n) => (
                <div key={n.label}>
                  <label className="block text-[11px] text-slate-500 mb-1">{n.label}</label>
                  <input
                    type="date"
                    value={n.val}
                    onChange={(e) => n.set(e.target.value)}
                    className="w-full px-2 py-1 text-xs font-mono border border-slate-300 rounded"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">Delivery Channels</label>
                <div className="flex flex-wrap gap-2 text-xs">
                  {['MAIL', 'PORTAL', 'OFFICE_BINDER'].map((ch) => (
                    <label key={ch} className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={deliveryChannels.includes(ch)}
                        onChange={() => toggleChannel(ch)}
                      />
                      {ch.replace(/_/g, ' ')}
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Physical Three-Ring Binder Tab
                </label>
                <input
                  type="text"
                  value={binderRef}
                  onChange={(e) => setBinderRef(e.target.value)}
                  className="w-full px-2.5 py-1 text-xs font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={saving}
                onClick={handleSaveNotices}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                Save Notice &amp; Binder Milestones
              </button>
            </div>
          </div>

          {/* Income & 140% NAU Review */}
          <div className="border border-slate-200 rounded p-4 space-y-3">
            <div className="text-xs font-semibold text-slate-900">
              Verified Annual Income &amp; TRACS 4350 Status
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  Certified Annual Income ($)
                </label>
                <input
                  type="number"
                  min={0}
                  value={totalAnnualIncome}
                  onChange={(e) => setTotalAnnualIncome(Number(e.target.value))}
                  className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">
                  AMI Limit ({cert.householdSize}P)
                </label>
                <div className="px-2.5 py-1.5 text-xs font-mono tabular-nums bg-slate-50 border border-slate-200 rounded">
                  {formatCurrency(cert.amiLimit)} ({pctOfLimit}%)
                </div>
              </div>
              <div>
                <label className="block text-[11px] text-slate-500 mb-1">TRACS 4350 Status</label>
                <select
                  value={tracsStatus}
                  onChange={(e) => setTracsStatus(e.target.value as TracsStatus)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="NOT_REQUIRED">Not Required (LIHTC Only)</option>
                  <option value="PENDING_BATCH">Pending Batch</option>
                  <option value="VALIDATED">Validated MAT10/30</option>
                  <option value="TRANSMITTED">Transmitted to HUD/CA</option>
                </select>
              </div>
            </div>

            {isOver140Nau && (
              <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                Household income is {pctOfLimit}% (&gt;140% NAU). Saving will flag Unit{' '}
                {unit?.unitNumber} and lock comparable/smaller vacant units in {unit?.buildingCode}.
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                Compliance Review / Correction Notes (if returning packet)
              </label>
              <input
                type="text"
                value={rejectionNotes}
                onChange={(e) => setRejectionNotes(e.target.value)}
                placeholder="e.g., Missing Summary of EIV or 6-month checking average"
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSavePacketDecision('CORRECTION_REQUIRED')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Return for Correction
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePacketDecision('IN_REVIEW')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
              >
                Save Review Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSavePacketDecision('COMPLETED')}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Finalize &amp; Validate TIC
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TicPreviewModal({
  property,
  unit,
  cert,
  onClose,
}: {
  property: Property;
  unit: Unit | null;
  cert: Certification;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-300 rounded-md w-full max-w-2xl my-8">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200 print:hidden">
          <h3 className="text-sm font-semibold text-slate-900">
            Tenant Income Certification (TIC) Summary
          </h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              Print TIC
            </button>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-6 space-y-5 text-xs text-slate-900">
          <div className="border-b-2 border-slate-900 pb-3 flex justify-between items-end">
            <div>
              <div className="text-base font-bold uppercase tracking-wide">
                Tenant Income Certification
              </div>
              <div className="text-slate-600 mt-0.5">
                {property.name} · BIN {property.binCode} · {property.county} County, {property.state}
              </div>
            </div>
            <div className="text-right font-mono">
              <div>Type: {cert.certType.replace(/_/g, ' ')}</div>
              <div>Effective: {cert.effectiveDateStr}</div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 border border-slate-200 p-3 rounded">
            <div>
              <span className="text-slate-500">Resident / Household:</span>{' '}
              <strong className="text-slate-900">{cert.residentName}</strong>
            </div>
            <div>
              <span className="text-slate-500">Unit / Building:</span>{' '}
              <strong className="font-mono">
                {unit?.unitNumber ?? '—'} ({unit?.buildingCode ?? '—'}) · {unit?.bedrooms ?? '—'} BR
              </strong>
            </div>
            <div>
              <span className="text-slate-500">Counted Household Size:</span>{' '}
              <strong className="font-mono">{cert.householdSize} Person(s)</strong>
            </div>
            <div>
              <span className="text-slate-500">Office Binder Ref:</span>{' '}
              <strong className="font-mono">{cert.binderRef || 'Unassigned'}</strong>
            </div>
          </div>

          <table className="w-full border border-slate-300">
            <thead>
              <tr className="bg-slate-100 border-b border-slate-300">
                <th className="px-3 py-2 text-left">Part V / VI Compliance Calculation</th>
                <th className="px-3 py-2 text-right">Verified Figure</th>
                <th className="px-3 py-2 text-right">Regulatory Limit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono tabular-nums">
              <tr>
                <td className="px-3 py-2 font-sans">Total Certified Annual Income</td>
                <td className="px-3 py-2 text-right font-semibold">
                  {formatCurrency(cert.totalAnnualIncome)}
                </td>
                <td className="px-3 py-2 text-right">
                  {formatCurrency(cert.amiLimit)} ({cert.pctOfLimit}%)
                </td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-sans">Tenant-Paid Monthly Rent</td>
                <td className="px-3 py-2 text-right">{formatCurrency(cert.tenantRent)}</td>
                <td className="px-3 py-2 text-right">HAP: {formatCurrency(cert.hapSubsidy)}</td>
              </tr>
              <tr>
                <td className="px-3 py-2 font-sans">Utility Allowance + Non-Optional Fees</td>
                <td className="px-3 py-2 text-right">
                  {formatCurrency(cert.utilityAllowance + cert.nonOptionalFees)}
                </td>
                <td className="px-3 py-2 text-right">
                  UA {formatCurrency(cert.utilityAllowance)} / Fees{' '}
                  {formatCurrency(cert.nonOptionalFees)}
                </td>
              </tr>
              <tr className="bg-slate-50 font-semibold">
                <td className="px-3 py-2 font-sans">Total Monthly Gross Rent</td>
                <td className="px-3 py-2 text-right">{formatCurrency(cert.grossRent)}</td>
                <td className="px-3 py-2 text-right">
                  30% Max: {formatCurrency(cert.maxAllowedGrossRent)}
                </td>
              </tr>
            </tbody>
          </table>

          <div className="flex justify-between items-center text-[11px] text-slate-500 pt-2 border-t border-slate-200">
            <span>140% NAU Status: {cert.isOver140Nau ? 'TRIGGERED (>140%)' : 'Compliant'}</span>
            <span>TRACS Status: {cert.tracsStatus}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function NewCertificationModal({
  ownerId,
  property,
  units,
  onClose,
}: {
  ownerId: string;
  property: Property;
  units: Unit[];
  onClose: () => void;
}) {
  const occupiedUnits = units.filter((u) => u.occupancyStatus === 'OCCUPIED');
  const [unitId, setUnitId] = useState(occupiedUnits[0]?.id ?? '');
  const [certType, setCertType] = useState<CertType>(recommendedAnnualCertType(property));
  const [householdSize, setHouseholdSize] = useState(1);
  const [totalAnnualIncome, setTotalAnnualIncome] = useState(32000);
  const [saving, setSaving] = useState(false);

  const selectedUnit = occupiedUnits.find((u) => u.id === unitId) ?? null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUnit) return;
    setSaving(true);
    const certId = makeSafeId('cert');
    const annMonth = selectedUnit.anniversaryMonth || new Date().getMonth() + 1;
    const schedule = computeRecertNoticeSchedule(annMonth);
    const amiLimit = computeAmiIncomeLimit(
      property.ami50Base4P,
      householdSize,
      selectedUnit.amiDesignation
    );
    const pctOfLimit = amiLimit > 0 ? Math.round((totalAnnualIncome / amiLimit) * 100) : 0;
    const tenantRent = Math.max(0, selectedUnit.contractRent - selectedUnit.hapSubsidy);
    const grossRent = tenantRent + selectedUnit.utilityAllowance + selectedUnit.nonOptionalFees;
    const maxAllowed = computeMaxGrossRent(
      property.ami50Base4P,
      selectedUnit.bedrooms,
      selectedUnit.amiDesignation
    );

    try {
      await setDoc(doc(db, 'certifications', certId), {
        id: certId,
        ownerId,
        propertyId: property.id,
        unitId: selectedUnit.id,
        applicationId: selectedUnit.currentApplicationId || '',
        residentName: selectedUnit.currentResidentName || `Resident (${selectedUnit.unitNumber})`,
        certType,
        effectiveDateStr: schedule.effectiveDateStr,
        anniversaryMonth: annMonth,
        householdSize,
        totalAnnualIncome: Math.max(0, Number(totalAnnualIncome)),
        amiLimit,
        pctOfLimit,
        isOver140Nau: pctOfLimit > 140,
        tenantRent,
        utilityAllowance: selectedUnit.utilityAllowance,
        nonOptionalFees: selectedUnit.nonOptionalFees,
        hapSubsidy: selectedUnit.hapSubsidy,
        grossRent,
        maxAllowedGrossRent: maxAllowed,
        notice120SentStr: new Date().toISOString().slice(0, 10),
        notice90SentStr: '',
        notice60SentStr: '',
        notice30SentStr: '',
        deliveryChannels: ['MAIL', 'OFFICE_BINDER'],
        binderRef: `${selectedUnit.buildingCode} Binder · Tab ${selectedUnit.unitNumber}`,
        tracsStatus: property.programTypes.some((p) => p.includes('Section 8'))
          ? 'PENDING_BATCH'
          : 'NOT_REQUIRED',
        status: 'NOTICES_ACTIVE',
        rejectionNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `certifications/${certId}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Schedule Recertification Packet</h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {occupiedUnits.length === 0 ? (
            <p className="text-xs text-amber-700">
              No occupied units available to schedule recertifications.
            </p>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Occupied Unit &amp; Resident
                </label>
                <select
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
                >
                  {occupiedUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.unitNumber} — {u.currentResidentName || 'Resident'} ({u.amiDesignation}% AMI)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Certification Type
                </label>
                <select
                  value={certType}
                  onChange={(e) => setCertType(e.target.value as CertType)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="ANNUAL_FULL_TIC">Annual Recertification (Full TIC)</option>
                  <option value="ANNUAL_BAR">Annual Recertification (Basic BAR)</option>
                  <option value="INTERIM_TIC">Interim Certification</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Household Size
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={householdSize}
                    onChange={(e) => setHouseholdSize(Number(e.target.value))}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Projected Income ($)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={totalAnnualIncome}
                    onChange={(e) => setTotalAnnualIncome(Number(e.target.value))}
                    className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded"
                  />
                </div>
              </div>
            </>
          )}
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
              disabled={!selectedUnit || saving}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded disabled:opacity-40 cursor-pointer"
            >
              {saving ? 'Scheduling...' : 'Start Notice Countdown'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
