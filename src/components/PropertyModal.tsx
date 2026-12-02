import React, { useState } from 'react';
import { X } from 'lucide-react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { COUNTY_MTSP_PRESETS } from '../lib/complianceEngine';
import { db, handleFirestoreError, makeSafeId, OperationType } from '../lib/firebase';
import type { CompliancePeriod, MinimumSetAside, Property } from '../types/compliance';

const PROGRAM_OPTIONS = [
  'LIHTC',
  'Section 8 PBRA',
  'Section 8 HCV',
  'Tax-Exempt Bonds',
  'CHFA Loan',
];

interface PropertyModalProps {
  ownerId: string;
  existingProperty?: Property | null;
  onClose: () => void;
  onSaved: (propertyId: string) => void;
}

export function PropertyModal({
  ownerId,
  existingProperty,
  onClose,
  onSaved,
}: PropertyModalProps) {
  const isEdit = Boolean(existingProperty);
  const [name, setName] = useState(existingProperty?.name ?? '');
  const [address, setAddress] = useState(existingProperty?.address ?? '');
  const [city, setCity] = useState(existingProperty?.city ?? 'Denver');
  const [county, setCounty] = useState(existingProperty?.county ?? 'Denver');
  const [state, setState] = useState(existingProperty?.state ?? 'CO');
  const [zip, setZip] = useState(existingProperty?.zip ?? '80204');
  const [binCode, setBinCode] = useState(existingProperty?.binCode ?? 'CO-25-0001A');
  const [programTypes, setProgramTypes] = useState<string[]>(
    existingProperty?.programTypes ?? ['LIHTC', 'Section 8 PBRA']
  );
  const [minimumSetAside, setMinimumSetAside] = useState<MinimumSetAside>(
    existingProperty?.minimumSetAside ?? '40_60'
  );
  const [compliancePeriod, setCompliancePeriod] = useState<CompliancePeriod>(
    existingProperty?.compliancePeriod ?? 'YEARS_1_15'
  );
  const [totalUnits, setTotalUnits] = useState(existingProperty?.totalUnits ?? 24);
  const [lowIncomeUnits, setLowIncomeUnits] = useState(existingProperty?.lowIncomeUnits ?? 24);
  const [totalSqFt, setTotalSqFt] = useState(existingProperty?.totalSqFt ?? 19200);
  const [lowIncomeSqFt, setLowIncomeSqFt] = useState(existingProperty?.lowIncomeSqFt ?? 19200);
  const [passbookRatePct, setPassbookRatePct] = useState(
    existingProperty ? Number((existingProperty.passbookRate * 100).toFixed(2)) : 0.45
  );
  const [assetThreshold, setAssetThreshold] = useState(existingProperty?.assetThreshold ?? 52787);
  const [ami50Base4P, setAmi50Base4P] = useState(existingProperty?.ami50Base4P ?? 65350);
  const [ua0BR, setUa0BR] = useState(existingProperty?.ua0BR ?? 92);
  const [ua1BR, setUa1BR] = useState(existingProperty?.ua1BR ?? 118);
  const [ua2BR, setUa2BR] = useState(existingProperty?.ua2BR ?? 146);
  const [ua3BR, setUa3BR] = useState(existingProperty?.ua3BR ?? 178);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCountyChange = (nextCounty: string) => {
    setCounty(nextCounty);
    const preset = COUNTY_MTSP_PRESETS[nextCounty];
    if (preset) {
      setAmi50Base4P(preset.ami50Base4P);
      setState(preset.state);
    }
  };

  const toggleProgram = (prog: string) => {
    setProgramTypes((prev) => {
      if (prev.includes(prog)) {
        return prev.length > 1 ? prev.filter((p) => p !== prog) : prev;
      }
      if (prev.length >= 5) return prev;
      return [...prev, prog];
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (name.trim().length < 2 || address.trim().length < 2) {
      setErrorMsg('Property name and street address are required.');
      return;
    }
    if (lowIncomeUnits > totalUnits || lowIncomeSqFt > totalSqFt) {
      setErrorMsg('Low-income units and square footage cannot exceed property totals.');
      return;
    }

    setSaving(true);
    const propId = existingProperty?.id ?? makeSafeId('prop');
    const path = `properties/${propId}`;

    try {
      if (isEdit && existingProperty) {
        await updateDoc(doc(db, 'properties', propId), {
          name: name.trim().slice(0, 160),
          address: address.trim().slice(0, 200),
          city: city.trim().slice(0, 100),
          county: county.trim().slice(0, 100),
          state: state.trim().slice(0, 40),
          zip: zip.trim().slice(0, 20),
          binCode: binCode.trim().slice(0, 64),
          programTypes: programTypes.slice(0, 5),
          minimumSetAside,
          compliancePeriod,
          totalUnits: Math.max(1, Number(totalUnits)),
          lowIncomeUnits: Math.max(0, Math.min(Number(totalUnits), Number(lowIncomeUnits))),
          totalSqFt: Math.max(100, Number(totalSqFt)),
          lowIncomeSqFt: Math.max(0, Math.min(Number(totalSqFt), Number(lowIncomeSqFt))),
          passbookRate: Math.max(0, Math.min(0.25, Number(passbookRatePct) / 100)),
          assetThreshold: Math.max(0, Number(assetThreshold)),
          ami50Base4P: Math.max(10000, Number(ami50Base4P)),
          ua0BR: Math.max(0, Number(ua0BR)),
          ua1BR: Math.max(0, Number(ua1BR)),
          ua2BR: Math.max(0, Number(ua2BR)),
          ua3BR: Math.max(0, Number(ua3BR)),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'properties', propId), {
          id: propId,
          ownerId,
          name: name.trim().slice(0, 160),
          address: address.trim().slice(0, 200),
          city: city.trim().slice(0, 100),
          county: county.trim().slice(0, 100),
          state: state.trim().slice(0, 40),
          zip: zip.trim().slice(0, 20),
          binCode: binCode.trim().slice(0, 64),
          programTypes: programTypes.slice(0, 5),
          minimumSetAside,
          compliancePeriod,
          totalUnits: Math.max(1, Number(totalUnits)),
          lowIncomeUnits: Math.max(0, Math.min(Number(totalUnits), Number(lowIncomeUnits))),
          totalSqFt: Math.max(100, Number(totalSqFt)),
          lowIncomeSqFt: Math.max(0, Math.min(Number(totalSqFt), Number(lowIncomeSqFt))),
          passbookRate: Math.max(0, Math.min(0.25, Number(passbookRatePct) / 100)),
          assetThreshold: Math.max(0, Number(assetThreshold)),
          ami50Base4P: Math.max(10000, Number(ami50Base4P)),
          ua0BR: Math.max(0, Number(ua0BR)),
          ua1BR: Math.max(0, Number(ua1BR)),
          ua2BR: Math.max(0, Number(ua2BR)),
          ua3BR: Math.max(0, Number(ua3BR)),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      onSaved(propId);
    } catch (error) {
      handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, path);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-md w-full max-w-2xl my-8">
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isEdit ? 'Edit Regulated Property Setup' : 'Register Regulated Property'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Configure IRS §42 elections, HOTMA asset parameters, county MTSP limits, and utility allowances.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-5 max-h-[78vh] overflow-y-auto">
          {errorMsg && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Property Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Aspen Ridge Commons"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-slate-900"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Street Address
              </label>
              <input
                type="text"
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="1420 Galapago St"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded focus:outline-none focus:border-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                County (MTSP Table)
              </label>
              <select
                value={county}
                onChange={(e) => handleCountyChange(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white focus:outline-none focus:border-slate-900"
              >
                {Object.keys(COUNTY_MTSP_PRESETS).map((c) => (
                  <option key={c} value={c}>
                    {c} County
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">State / ZIP</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={state}
                  onChange={(e) => setState(e.target.value)}
                  className="w-20 px-3 py-2 text-sm border border-slate-300 rounded"
                />
                <input
                  type="text"
                  required
                  value={zip}
                  onChange={(e) => setZip(e.target.value)}
                  className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 rounded"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                IRS BIN / CHFA Project ID
              </label>
              <input
                type="text"
                value={binCode}
                onChange={(e) => setBinCode(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="border-t border-slate-200 pt-4">
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Active Regulatory Programs (up to 5)
            </label>
            <div className="flex flex-wrap gap-2">
              {PROGRAM_OPTIONS.map((prog) => {
                const selected = programTypes.includes(prog);
                return (
                  <button
                    key={prog}
                    type="button"
                    onClick={() => toggleProgram(prog)}
                    className={`px-3 py-1.5 text-xs font-medium border rounded cursor-pointer transition-colors ${
                      selected
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {prog}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-200 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                IRS §42 Minimum Set-Aside Election
              </label>
              <select
                value={minimumSetAside}
                onChange={(e) => setMinimumSetAside(e.target.value as MinimumSetAside)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                <option value="40_60">40% @ 60% AMI</option>
                <option value="20_50">20% @ 50% AMI</option>
                <option value="AVG_INCOME">Average Income Test (20%–80% avg ≤ 60%)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Compliance Period Phase
              </label>
              <select
                value={compliancePeriod}
                onChange={(e) => setCompliancePeriod(e.target.value as CompliancePeriod)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded bg-white"
              >
                <option value="YEARS_1_15">Years 1–15 Initial Compliance Period</option>
                <option value="POST_YEAR_15">Post-Year 15 Extended Use Period</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-slate-200 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Units</label>
              <input
                type="number"
                min={1}
                value={totalUnits}
                onChange={(e) => setTotalUnits(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">LIHTC Units</label>
              <input
                type="number"
                min={0}
                value={lowIncomeUnits}
                onChange={(e) => setLowIncomeUnits(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Sq Ft</label>
              <input
                type="number"
                min={100}
                value={totalSqFt}
                onChange={(e) => setTotalSqFt(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">LIHTC Sq Ft</label>
              <input
                type="number"
                min={0}
                value={lowIncomeSqFt}
                onChange={(e) => setLowIncomeSqFt(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                50% MTSP 4-Person Base ($)
              </label>
              <input
                type="number"
                min={10000}
                value={ami50Base4P}
                onChange={(e) => setAmi50Base4P(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HOTMA Asset Cap ($)
              </label>
              <input
                type="number"
                min={0}
                value={assetThreshold}
                onChange={(e) => setAssetThreshold(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                HUD Passbook Rate (%)
              </label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={25}
                value={passbookRatePct}
                onChange={(e) => setPassbookRatePct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-3 border-t border-slate-200 pt-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">UA 0BR ($)</label>
              <input
                type="number"
                min={0}
                value={ua0BR}
                onChange={(e) => setUa0BR(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">UA 1BR ($)</label>
              <input
                type="number"
                min={0}
                value={ua1BR}
                onChange={(e) => setUa1BR(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">UA 2BR ($)</label>
              <input
                type="number"
                min={0}
                value={ua2BR}
                onChange={(e) => setUa2BR(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">UA 3BR ($)</label>
              <input
                type="number"
                min={0}
                value={ua3BR}
                onChange={(e) => setUa3BR(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-slate-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Saving Property...' : isEdit ? 'Save Property Changes' : 'Create Property'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
