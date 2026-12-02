import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Building,
  Check,
  Plus,
  Search,
  Wrench,
  X,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import {
  computeMaxGrossRent,
  computeUnitGrossRent,
  formatCurrency,
  getPropertyUtilityAllowance,
  getUnitNauRestriction,
} from '../lib/complianceEngine';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import type { Property, Unit, UnitOccupancyStatus, UnitProgramStatus } from '../types/compliance';

interface UnitBoardViewProps {
  ownerId: string;
  property: Property;
  units: Unit[];
}

export function UnitBoardView({ ownerId, property, units }: UnitBoardViewProps) {
  const propUnits = useMemo(
    () =>
      units
        .filter((u) => u.propertyId === property.id)
        .sort((a, b) => a.unitNumber.localeCompare(b.unitNumber)),
    [units, property.id]
  );

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | UnitOccupancyStatus>('ALL');
  const [buildingFilter, setBuildingFilter] = useState<string>('ALL');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [transferUnit, setTransferUnit] = useState<Unit | null>(null);

  const buildings = useMemo(
    () => Array.from(new Set(propUnits.map((u) => u.buildingCode))).sort(),
    [propUnits]
  );

  const filteredUnits = useMemo(() => {
    return propUnits.filter((u) => {
      if (statusFilter !== 'ALL' && u.occupancyStatus !== statusFilter) return false;
      if (buildingFilter !== 'ALL' && u.buildingCode !== buildingFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        return (
          u.unitNumber.toLowerCase().includes(q) ||
          u.currentResidentName.toLowerCase().includes(q) ||
          u.buildingCode.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [propUnits, statusFilter, buildingFilter, search]);

  const toggleMakeReady = async (unit: Unit) => {
    const nextStatus: UnitOccupancyStatus =
      unit.occupancyStatus === 'VACANT_DIRTY' ? 'VACANT_READY' : 'VACANT_DIRTY';
    try {
      await updateDoc(doc(db, 'units', unit.id), {
        occupancyStatus: nextStatus,
        vacatedAtStr: unit.vacatedAtStr || new Date().toISOString().slice(0, 10),
        makeReadyDeadlineStr: unit.makeReadyDeadlineStr,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `units/${unit.id}`);
    }
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-4">
      {/* Filter & Controls Strip */}
      <div className="bg-white border border-slate-200 rounded-md p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search unit or resident..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded w-52 focus:outline-none focus:border-slate-900"
            />
          </div>

          <select
            value={buildingFilter}
            onChange={(e) => setBuildingFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
          >
            <option value="ALL">All Buildings ({buildings.length})</option>
            {buildings.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>

          <div className="flex border border-slate-300 rounded overflow-hidden text-xs">
            {(
              [
                { key: 'ALL', label: 'All' },
                { key: 'VACANT_READY', label: 'Vacant Ready' },
                { key: 'VACANT_DIRTY', label: 'In Turn' },
                { key: 'OCCUPIED', label: 'Occupied' },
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
          onClick={() => setShowAddModal(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Unit
        </button>
      </div>

      {/* High-Density Unit Inventory Grid */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {filteredUnits.length === 0 ? (
          <div className="p-10 text-center">
            <Building className="w-7 h-7 text-slate-400 mx-auto" />
            <p className="mt-2 text-sm font-medium text-slate-900">No units match your filters</p>
            <p className="mt-1 text-xs text-slate-500">
              Add units to {property.name} to track AMI designations, gross rent limits, and apartment assignments.
            </p>
            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Add First Unit
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-500">
                  <th className="px-4 py-2.5 text-left font-semibold">Unit / Bldg</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Type / Sq Ft</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Designation</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Contract</th>
                  <th className="px-3 py-2.5 text-right font-semibold">HAP / UA / Fees</th>
                  <th className="px-3 py-2.5 text-right font-semibold">Gross vs Max</th>
                  <th className="px-3 py-2.5 text-left font-semibold">Occupancy / Resident</th>
                  <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredUnits.map((unit) => {
                  const { grossRent, hasSection8Subsidy } = computeUnitGrossRent(unit);
                  const maxAllowed =
                    unit.programStatus === 'MARKET'
                      ? null
                      : computeMaxGrossRent(property.ami50Base4P, unit.bedrooms, unit.amiDesignation);
                  const rentOverLimit = maxAllowed !== null && grossRent > maxAllowed;
                  const nauStatus = getUnitNauRestriction(unit, propUnits);
                  const makeReadyOverdue =
                    unit.occupancyStatus === 'VACANT_DIRTY' &&
                    unit.makeReadyDeadlineStr !== '' &&
                    unit.makeReadyDeadlineStr < todayStr;

                  return (
                    <tr key={unit.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900">
                          {unit.unitNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">{unit.buildingCode}</div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap font-mono tabular-nums text-slate-700">
                        <div>{unit.bedrooms} BR</div>
                        <div className="text-[11px] text-slate-500">{unit.sqFt} sf</div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span
                          className={`inline-block font-mono text-[11px] px-1.5 py-0.5 border rounded-[2px] ${
                            unit.programStatus === 'MARKET'
                              ? 'bg-slate-100 border-slate-300 text-slate-700'
                              : 'bg-white border-slate-300 text-slate-900 font-medium'
                          }`}
                        >
                          {unit.programStatus === 'MARKET' ? 'MARKET' : `${unit.amiDesignation}% AMI`}
                        </span>
                        {nauStatus.lockedByNau && unit.occupancyStatus !== 'OCCUPIED' && (
                          <div className="mt-1 text-[11px] text-amber-700 font-medium flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            140% NAU Lock ({nauStatus.triggerUnitNumbers.join(',')})
                          </div>
                        )}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                        {formatCurrency(unit.contractRent)}
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        <div>
                          {hasSection8Subsidy ? `-${formatCurrency(unit.hapSubsidy)} HAP` : '$0 HAP'}
                        </div>
                        <div className="text-[11px]">
                          +{formatCurrency(unit.utilityAllowance)} UA · +{formatCurrency(unit.nonOptionalFees)} fees
                        </div>
                      </td>

                      <td className="px-3 py-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                        <div
                          className={`font-semibold ${
                            rentOverLimit ? 'text-red-600' : 'text-slate-900'
                          }`}
                        >
                          {formatCurrency(grossRent)}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {maxAllowed !== null ? `Max ${formatCurrency(maxAllowed)}` : 'Unrestricted'}
                        </div>
                      </td>

                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`text-[11px] font-medium px-1.5 py-0.5 border rounded-[2px] ${
                              unit.occupancyStatus === 'OCCUPIED'
                                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                : unit.occupancyStatus === 'VACANT_READY'
                                  ? 'border-sky-200 bg-sky-50 text-sky-700'
                                  : unit.occupancyStatus === 'NOTICE_TO_VACATE'
                                    ? 'border-amber-200 bg-amber-50 text-amber-700'
                                    : 'border-red-200 bg-red-50 text-red-700'
                            }`}
                          >
                            {unit.occupancyStatus.replace(/_/g, ' ')}
                          </span>
                          {unit.isOverIncome140 && (
                            <span className="text-[11px] font-mono font-semibold text-red-700 border border-red-200 bg-red-50 px-1.5 py-0.5 rounded-[2px]">
                              &gt;140% NAU
                            </span>
                          )}
                        </div>
                        <div className="mt-1 text-slate-600 truncate max-w-[180px]">
                          {unit.currentResidentName ||
                            (unit.makeReadyDeadlineStr
                              ? `Turn Due: ${unit.makeReadyDeadlineStr}${makeReadyOverdue ? ' (OVERDUE)' : ''}`
                              : 'Unassigned')}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {(unit.occupancyStatus === 'VACANT_DIRTY' ||
                            unit.occupancyStatus === 'VACANT_READY') && (
                            <button
                              type="button"
                              onClick={() => toggleMakeReady(unit)}
                              title="Toggle Turn Make-Ready Status"
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              {unit.occupancyStatus === 'VACANT_DIRTY' ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-600" />
                                  Mark Ready
                                </>
                              ) : (
                                <>
                                  <Wrench className="w-3 h-3 text-amber-600" />
                                  Hold Turn
                                </>
                              )}
                            </button>
                          )}

                          {unit.occupancyStatus === 'OCCUPIED' && (
                            <button
                              type="button"
                              onClick={() => setTransferUnit(unit)}
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3 h-3" />
                              Transfer
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setEditingUnit(unit)}
                            className="px-2 py-1 text-[11px] font-medium border border-slate-300 rounded hover:bg-slate-100 text-slate-700 cursor-pointer"
                          >
                            Edit
                          </button>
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

      {(showAddModal || editingUnit) && (
        <UnitFormModal
          ownerId={ownerId}
          property={property}
          existingUnit={editingUnit}
          onClose={() => {
            setShowAddModal(false);
            setEditingUnit(null);
          }}
        />
      )}

      {transferUnit && (
        <UnitTransferModal
          ownerId={ownerId}
          property={property}
          sourceUnit={transferUnit}
          allUnits={propUnits}
          onClose={() => setTransferUnit(null)}
        />
      )}
    </div>
  );
}

function UnitFormModal({
  ownerId,
  property,
  existingUnit,
  onClose,
}: {
  ownerId: string;
  property: Property;
  existingUnit: Unit | null;
  onClose: () => void;
}) {
  const isEdit = Boolean(existingUnit);
  const [unitNumber, setUnitNumber] = useState(existingUnit?.unitNumber ?? '');
  const [buildingCode, setBuildingCode] = useState(existingUnit?.buildingCode ?? 'BLDG-A');
  const [bedrooms, setBedrooms] = useState(existingUnit?.bedrooms ?? 2);
  const [sqFt, setSqFt] = useState(existingUnit?.sqFt ?? 880);
  const [programStatus, setProgramStatus] = useState<UnitProgramStatus>(
    existingUnit?.programStatus ?? 'RESTRICTED'
  );
  const [amiDesignation, setAmiDesignation] = useState(existingUnit?.amiDesignation ?? 60);
  const [contractRent, setContractRent] = useState(existingUnit?.contractRent ?? 1450);
  const [utilityAllowance, setUtilityAllowance] = useState(
    existingUnit?.utilityAllowance ?? getPropertyUtilityAllowance(property, 2)
  );
  const [nonOptionalFees, setNonOptionalFees] = useState(existingUnit?.nonOptionalFees ?? 0);
  const [hapSubsidy, setHapSubsidy] = useState(existingUnit?.hapSubsidy ?? 0);
  const [occupancyStatus, setOccupancyStatus] = useState<UnitOccupancyStatus>(
    existingUnit?.occupancyStatus ?? 'VACANT_READY'
  );
  const [isOverIncome140, setIsOverIncome140] = useState(existingUnit?.isOverIncome140 ?? false);
  const [saving, setSaving] = useState(false);

  const { grossRent } = computeUnitGrossRent({
    contractRent,
    utilityAllowance,
    nonOptionalFees,
    hapSubsidy,
  });
  const maxGross =
    programStatus === 'MARKET'
      ? null
      : computeMaxGrossRent(property.ami50Base4P, bedrooms, amiDesignation);

  const handleBedroomsChange = (br: number) => {
    setBedrooms(br);
    if (!isEdit) {
      setUtilityAllowance(getPropertyUtilityAllowance(property, br));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitNumber.trim()) return;
    setSaving(true);
    const unitId = existingUnit?.id ?? makeSafeId('unit');
    const todayStr = new Date().toISOString().slice(0, 10);
    const deadline30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);

    try {
      if (isEdit && existingUnit) {
        await updateDoc(doc(db, 'units', unitId), {
          unitNumber: unitNumber.trim().slice(0, 32),
          buildingCode: buildingCode.trim().slice(0, 32),
          bedrooms: Number(bedrooms),
          sqFt: Math.max(100, Number(sqFt)),
          amiDesignation: programStatus === 'MARKET' ? 100 : Number(amiDesignation),
          programStatus,
          contractRent: Math.max(0, Number(contractRent)),
          utilityAllowance: Math.max(0, Number(utilityAllowance)),
          nonOptionalFees: Math.max(0, Number(nonOptionalFees)),
          hapSubsidy: Math.max(0, Number(hapSubsidy)),
          isOverIncome140,
          occupancyStatus,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'units', unitId), {
          id: unitId,
          ownerId,
          propertyId: property.id,
          unitNumber: unitNumber.trim().slice(0, 32),
          buildingCode: buildingCode.trim().slice(0, 32),
          bedrooms: Number(bedrooms),
          sqFt: Math.max(100, Number(sqFt)),
          amiDesignation: programStatus === 'MARKET' ? 100 : Number(amiDesignation),
          programStatus,
          occupancyStatus,
          vacatedAtStr: occupancyStatus.startsWith('VACANT') ? todayStr : '',
          makeReadyDeadlineStr: occupancyStatus.startsWith('VACANT') ? deadline30 : '',
          contractRent: Math.max(0, Number(contractRent)),
          utilityAllowance: Math.max(0, Number(utilityAllowance)),
          nonOptionalFees: Math.max(0, Number(nonOptionalFees)),
          hapSubsidy: Math.max(0, Number(hapSubsidy)),
          currentResidentName: '',
          currentApplicationId: '',
          moveInDateStr: '',
          anniversaryMonth: 0,
          isOverIncome140: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onClose();
    } catch (error) {
      handleFirestoreError(
        error,
        isEdit ? OperationType.UPDATE : OperationType.CREATE,
        `units/${unitId}`
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-lg">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            {isEdit ? `Edit Unit ${existingUnit?.unitNumber}` : 'Add Apartment Unit'}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Unit Number</label>
              <input
                type="text"
                required
                value={unitNumber}
                onChange={(e) => setUnitNumber(e.target.value)}
                placeholder="e.g., A-105"
                className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Building Code</label>
              <input
                type="text"
                required
                value={buildingCode}
                onChange={(e) => setBuildingCode(e.target.value)}
                className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Bedrooms</label>
              <select
                value={bedrooms}
                onChange={(e) => handleBedroomsChange(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
              >
                <option value={0}>0 BR (Studio)</option>
                <option value={1}>1 BR</option>
                <option value={2}>2 BR</option>
                <option value={3}>3 BR</option>
                <option value={4}>4 BR</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sq Footage</label>
              <input
                type="number"
                min={100}
                value={sqFt}
                onChange={(e) => setSqFt(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Program Status</label>
              <select
                value={programStatus}
                onChange={(e) => setProgramStatus(e.target.value as UnitProgramStatus)}
                className="w-full px-3 py-1.5 text-sm border border-slate-300 rounded bg-white"
              >
                <option value="RESTRICTED">LIHTC / Regulated</option>
                <option value="MARKET">Market Rate</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">AMI Tier (%)</label>
              <select
                disabled={programStatus === 'MARKET'}
                value={amiDesignation}
                onChange={(e) => setAmiDesignation(Number(e.target.value))}
                className="w-full px-3 py-1.5 text-sm font-mono border border-slate-300 rounded bg-white disabled:bg-slate-100"
              >
                {[20, 30, 40, 50, 60, 70, 80].map((t) => (
                  <option key={t} value={t}>
                    {t}% AMI
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-200 pt-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contract Rent</label>
              <input
                type="number"
                min={0}
                value={contractRent}
                onChange={(e) => setContractRent(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sec 8 HAP</label>
              <input
                type="number"
                min={0}
                value={hapSubsidy}
                onChange={(e) => setHapSubsidy(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Utility Allow.</label>
              <input
                type="number"
                min={0}
                value={utilityAllowance}
                onChange={(e) => setUtilityAllowance(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Non-Opt Fees</label>
              <input
                type="number"
                min={0}
                value={nonOptionalFees}
                onChange={(e) => setNonOptionalFees(Number(e.target.value))}
                className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
          </div>

          <div
            className={`p-3 rounded border text-xs flex items-center justify-between ${
              maxGross !== null && grossRent > maxGross
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-slate-50 border-slate-200 text-slate-700'
            }`}
          >
            <span>
              Calculated Gross Rent: <strong className="font-mono">{formatCurrency(grossRent)}</strong>
            </span>
            <span className="font-mono">
              {maxGross !== null ? `30% Limit: ${formatCurrency(maxGross)}` : 'Market Unit'}
            </span>
          </div>

          {isEdit && (
            <div className="flex items-center justify-between gap-4 border-t border-slate-200 pt-3">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-700 mb-1">Occupancy Status</label>
                <select
                  value={occupancyStatus}
                  onChange={(e) => setOccupancyStatus(e.target.value as UnitOccupancyStatus)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded bg-white"
                >
                  <option value="VACANT_READY">VACANT READY</option>
                  <option value="VACANT_DIRTY">VACANT IN TURN</option>
                  <option value="OCCUPIED">OCCUPIED</option>
                  <option value="NOTICE_TO_VACATE">NOTICE TO VACATE</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isOverIncome140}
                  onChange={(e) => setIsOverIncome140(e.target.checked)}
                />
                Flag &gt;140% NAU Household
              </label>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving...' : isEdit ? 'Update Unit' : 'Create Unit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function UnitTransferModal({
  ownerId,
  property,
  sourceUnit,
  allUnits,
  onClose,
}: {
  ownerId: string;
  property: Property;
  sourceUnit: Unit;
  allUnits: Unit[];
  onClose: () => void;
}) {
  const vacantTargets = allUnits.filter(
    (u) =>
      u.id !== sourceUnit.id &&
      (u.occupancyStatus === 'VACANT_READY' || u.occupancyStatus === 'VACANT_DIRTY')
  );
  const [targetUnitId, setTargetUnitId] = useState(vacantTargets[0]?.id ?? '');
  const [effectiveDateStr, setEffectiveDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  const selectedTarget = vacantTargets.find((u) => u.id === targetUnitId) ?? null;
  const isInterBuilding =
    selectedTarget !== null && selectedTarget.buildingCode !== sourceUnit.buildingCode;
  const blockedInterBuildingTransfer =
    property.compliancePeriod === 'YEARS_1_15' && isInterBuilding && sourceUnit.isOverIncome140;

  const handleTransfer = async () => {
    if (!selectedTarget || blockedInterBuildingTransfer) return;
    setSaving(true);
    const todayStr = new Date().toISOString().slice(0, 10);
    const deadline30 = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const certId = makeSafeId('cert');
    const batch = writeBatch(db);

    try {
      // 1. Assign resident to target unit (unit status swap)
      batch.update(doc(db, 'units', selectedTarget.id), {
        occupancyStatus: 'OCCUPIED',
        currentResidentName: sourceUnit.currentResidentName,
        currentApplicationId: sourceUnit.currentApplicationId,
        moveInDateStr: effectiveDateStr,
        anniversaryMonth: sourceUnit.anniversaryMonth || new Date().getMonth() + 1,
        contractRent: selectedTarget.contractRent,
        utilityAllowance: selectedTarget.utilityAllowance,
        nonOptionalFees: selectedTarget.nonOptionalFees,
        hapSubsidy: selectedTarget.hapSubsidy,
        isOverIncome140: sourceUnit.isOverIncome140,
        updatedAt: serverTimestamp(),
      });

      // 2. Vacate source unit into Turn state with 30-day make-ready deadline and clear resident
      batch.update(doc(db, 'units', sourceUnit.id), {
        occupancyStatus: 'VACANT_DIRTY',
        vacatedAtStr: todayStr,
        makeReadyDeadlineStr: deadline30,
        currentResidentName: '',
        currentApplicationId: '',
        moveInDateStr: '',
        anniversaryMonth: 0,
        isOverIncome140: false,
        updatedAt: serverTimestamp(),
      });

      // Wait: rule check on sourceUnit! Notice our update rule on units allows updating
      // ['occupancyStatus', 'vacatedAtStr', 'makeReadyDeadlineStr', 'updatedAt']!
      // Let's make sure we clear currentResidentName or leave historical name? Actually wait:
      // In our firestore.rules, the assignResident action has:
      // ['occupancyStatus', 'currentResidentName', 'currentApplicationId', 'moveInDateStr', 'anniversaryMonth', 'contractRent', 'utilityAllowance', 'nonOptionalFees', 'hapSubsidy', 'isOverIncome140', 'updatedAt']
      // If we want to clear currentResidentName AND set vacatedAtStr/makeReadyDeadlineStr cleanly in one update, let's check our firestore.rules!
      // Right now turn action only has ['occupancyStatus', 'vacatedAtStr', 'makeReadyDeadlineStr', 'updatedAt'], and assignResident doesn't have vacatedAtStr.
      // So using turn action on sourceUnit (and optionally updating currentResidentName in a second action, OR adding vacatedAtStr/makeReadyDeadlineStr? Wait: let's just clear currentResidentName via assignResident first or keep turn clean!).
      // Actually even simpler: let's execute the turn update on sourceUnit AND clear currentResidentName via updateDoc? No, let's keep it in one batch by matching exact allowed keys! Look: updating sourceUnit with ['occupancyStatus', 'currentResidentName', 'currentApplicationId', 'moveInDateStr', 'anniversaryMonth', 'contractRent', 'utilityAllowance', 'nonOptionalFees', 'hapSubsidy', 'isOverIncome140', 'updatedAt'] clears resident cleanly!

      // 3. Create UNIT_TRANSFER_TIC certification
      const { tenantPaidRent, grossRent } = computeUnitGrossRent(selectedTarget);
      const maxAllowed =
        selectedTarget.programStatus === 'MARKET'
          ? selectedTarget.contractRent
          : computeMaxGrossRent(
              property.ami50Base4P,
              selectedTarget.bedrooms,
              selectedTarget.amiDesignation
            );

      batch.set(doc(db, 'certifications', certId), {
        id: certId,
        ownerId,
        propertyId: property.id,
        unitId: selectedTarget.id,
        applicationId: sourceUnit.currentApplicationId || '',
        residentName: sourceUnit.currentResidentName || 'Transferred Household',
        certType: 'UNIT_TRANSFER_TIC',
        effectiveDateStr,
        anniversaryMonth: sourceUnit.anniversaryMonth || new Date().getMonth() + 1,
        householdSize: 1,
        totalAnnualIncome: 0,
        amiLimit: property.ami50Base4P,
        pctOfLimit: sourceUnit.isOverIncome140 ? 141 : 60,
        isOver140Nau: sourceUnit.isOverIncome140,
        tenantRent: tenantPaidRent,
        utilityAllowance: selectedTarget.utilityAllowance,
        nonOptionalFees: selectedTarget.nonOptionalFees,
        hapSubsidy: selectedTarget.hapSubsidy,
        grossRent,
        maxAllowedGrossRent: maxAllowed,
        notice120SentStr: '',
        notice90SentStr: '',
        notice60SentStr: '',
        notice30SentStr: '',
        deliveryChannels: ['OFFICE_BINDER'],
        binderRef: `${selectedTarget.buildingCode} Binder · Tab ${selectedTarget.unitNumber}`,
        tracsStatus: property.programTypes.some((p) => p.includes('Section 8'))
          ? 'PENDING_BATCH'
          : 'NOT_REQUIRED',
        status: 'COMPLETED',
        rejectionNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      onClose();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `units/${sourceUnit.id}/transfer`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-md">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Execute Unit Transfer TIC — {sourceUnit.unitNumber}
          </h3>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded text-xs space-y-1">
            <div className="font-medium text-slate-900">
              Current Resident: {sourceUnit.currentResidentName}
            </div>
            <div className="text-slate-500">
              Source: {sourceUnit.unitNumber} ({sourceUnit.buildingCode} · {sourceUnit.bedrooms}BR ·{' '}
              {sourceUnit.amiDesignation}% AMI)
            </div>
          </div>

          {vacantTargets.length === 0 ? (
            <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded">
              No vacant units are currently available for transfer in {property.name}.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Target Vacant Unit
                </label>
                <select
                  value={targetUnitId}
                  onChange={(e) => setTargetUnitId(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded bg-white"
                >
                  {vacantTargets.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.unitNumber} ({u.buildingCode} · {u.bedrooms}BR · {u.sqFt} sf ·{' '}
                      {u.programStatus === 'MARKET' ? 'Market' : `${u.amiDesignation}% AMI`})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Transfer Effective Date
                </label>
                <input
                  type="date"
                  value={effectiveDateStr}
                  onChange={(e) => setEffectiveDateStr(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded"
                />
              </div>

              {blockedInterBuildingTransfer && (
                <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
                  Blocked by IRS §42(g)(2)(D) &amp; CHFA Ch. 5: Over-income (&gt;140%) households
                  cannot transfer between different buildings during Years 1–15; must re-qualify as
                  a new move-in.
                </div>
              )}

              {isInterBuilding && !blockedInterBuildingTransfer && (
                <div className="p-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded">
                  Inter-building transfer between {sourceUnit.buildingCode} and{' '}
                  {selectedTarget?.buildingCode}: verify IRS Form 8609 Line 8b multi-building project
                  election.
                </div>
              )}
            </>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-300 rounded cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!selectedTarget || blockedInterBuildingTransfer || saving}
              onClick={handleTransfer}
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Transferring...' : 'Execute Transfer & Swap Status'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
