import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpenCheck,
  Building2,
  CalendarClock,
  ClipboardList,
  Database,
  DoorOpen,
  LayoutDashboard,
  LogOut,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { ComplianceRulebookView } from './components/ComplianceRulebookView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LeasingIntakeView } from './components/LeasingIntakeView';
import { PortfolioOverview } from './components/PortfolioOverview';
import { PropertyModal } from './components/PropertyModal';
import { RecertificationView } from './components/RecertificationView';
import { UnitBoardView } from './components/UnitBoardView';
import { FirebaseAuthProvider, useFirebaseAuth } from './context/FirebaseAuthContext';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import { seedSamplePortfolio } from './lib/seedPortfolio';
import type { Application, Certification, Property, Unit } from './types/compliance';

type WorkspaceTab = 'overview' | 'leasing' | 'units' | 'recert' | 'audit';

const NAV_ITEMS: { key: WorkspaceTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'overview', label: 'Portfolio Overview', icon: LayoutDashboard },
  { key: 'leasing', label: 'Leasing & Move-In', icon: ClipboardList },
  { key: 'units', label: 'Apartments & Units', icon: DoorOpen },
  { key: 'recert', label: 'Recertification & TRACS', icon: CalendarClock },
  { key: 'audit', label: 'Compliance Rulebook', icon: BookOpenCheck },
];

function WorkspaceShell() {
  const { user, userProfile, authReady, firestoreConnected, authError, signInWithGoogle, signOutUser } =
    useFirebaseAuth();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [properties, setProperties] = useState<Property[]>([]);
  const [units, setUnits] = useState<Unit[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const [certifications, setCertifications] = useState<Certification[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [selectedPropertyId, setSelectedPropertyId] = useState<string>('');
  const [showPropertyModal, setShowPropertyModal] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    if (!authReady) return;
    if (!user) {
      setProperties([]);
      setUnits([]);
      setApplications([]);
      setCertifications([]);
      setDataLoading(false);
      return;
    }

    setDataLoading(true);
    let resolvedProps = false;
    let resolvedUnits = false;
    let resolvedApps = false;
    let resolvedCerts = false;

    const markLoaded = () => {
      if (resolvedProps && resolvedUnits && resolvedApps && resolvedCerts) {
        setDataLoading(false);
      }
    };

    const unsubProps = onSnapshot(
      query(collection(db, 'properties'), where('ownerId', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Property);
        setProperties(list);
        resolvedProps = true;
        markLoaded();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'properties')
    );

    const unsubUnits = onSnapshot(
      query(collection(db, 'units'), where('ownerId', '==', user.uid)),
      (snap) => {
        setUnits(snap.docs.map((d) => d.data() as Unit));
        resolvedUnits = true;
        markLoaded();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'units')
    );

    const unsubApps = onSnapshot(
      query(collection(db, 'applications'), where('ownerId', '==', user.uid)),
      (snap) => {
        setApplications(snap.docs.map((d) => d.data() as Application));
        resolvedApps = true;
        markLoaded();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'applications')
    );

    const unsubCerts = onSnapshot(
      query(collection(db, 'certifications'), where('ownerId', '==', user.uid)),
      (snap) => {
        setCertifications(snap.docs.map((d) => d.data() as Certification));
        resolvedCerts = true;
        markLoaded();
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'certifications')
    );

    return () => {
      unsubProps();
      unsubUnits();
      unsubApps();
      unsubCerts();
    };
  }, [authReady, user]);

  const activeProperty = useMemo(
    () => properties.find((p) => p.id === selectedPropertyId) ?? properties[0] ?? null,
    [properties, selectedPropertyId]
  );

  const handleSeedSample = async () => {
    if (!user) return;
    setSeeding(true);
    try {
      const propId = await seedSamplePortfolio(user.uid);
      setSelectedPropertyId(propId);
    } finally {
      setSeeding(false);
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-md p-6 w-full max-w-md space-y-3">
          <div className="h-5 w-48 bg-slate-200 rounded" />
          <div className="h-4 w-full bg-slate-100 rounded" />
          <div className="h-9 w-36 bg-slate-200 rounded" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border border-slate-200 rounded-md p-8 space-y-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-slate-600">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              HUD · Section 8 · LIHTC · HOTMA
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Dav I Portfolio Manager
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Regulated affordable housing portfolio operations. Process household applications under
              HOTMA rules, enforce IRS §42 unit assignments and 140% NAU locks, and manage HUD 4350.3
              recertification timelines in Firebase.
            </p>
          </div>

          {!firestoreConnected && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
              Firestore reported an offline connection state. Verify project network configuration.
            </div>
          )}

          {authError && (
            <div className="p-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded">
              {authError}
            </div>
          )}

          <div className="border-t border-slate-200 pt-5 space-y-3">
            <button
              type="button"
              onClick={signInWithGoogle}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded transition-colors cursor-pointer"
            >
              Sign in with Google to Open Portfolio
            </button>
            <p className="text-[11px] text-slate-500 text-center">
              Authenticated multi-tenant workspace backed by Cloud Firestore security rules.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const activeNavLabel = NAV_ITEMS.find((i) => i.key === activeTab)?.label ?? 'Portfolio Overview';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Left Sidebar (256px) */}
      <aside className="w-full md:w-64 bg-slate-900 text-slate-100 flex flex-col shrink-0">
        <div className="px-5 py-4 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-400 shrink-0" />
            <div>
              <div className="text-sm font-bold tracking-tight text-white">
                Dav I Portfolio Manager
              </div>
              <div className="text-[11px] font-mono text-slate-400">
                HUD · Sec 8 · LIHTC
              </div>
            </div>
          </div>
        </div>

        {/* Property Switcher */}
        <div className="px-4 py-3 border-b border-slate-800 space-y-2">
          <label className="block text-[11px] font-mono uppercase tracking-wider text-slate-400">
            Active Property
          </label>
          <select
            value={activeProperty?.id ?? ''}
            onChange={(e) => setSelectedPropertyId(e.target.value)}
            disabled={properties.length === 0}
            className="w-full px-2.5 py-1.5 text-xs bg-slate-800 text-white border border-slate-700 rounded focus:outline-none"
          >
            {properties.length === 0 ? (
              <option value="">No Properties Registered</option>
            ) : (
              properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.county})
                </option>
              ))
            )}
          </select>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-4 border-t border-slate-800 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-medium text-white truncate">
              {userProfile?.displayName || user.displayName || 'Portfolio Manager'}
            </div>
            <div className="text-[11px] font-mono text-slate-400 truncate">
              {user.email}
            </div>
          </div>
          <button
            type="button"
            onClick={signOutUser}
            title="Sign Out"
            className="p-1.5 text-slate-400 hover:text-white rounded hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on Left, <= 2 Primary Actions on Right */}
        <header className="bg-white border-b border-slate-200 px-6 py-3.5 flex items-center justify-between gap-8">
          <div className="text-xs text-slate-500 flex items-center gap-2 min-w-0 truncate">
            <span className="font-medium text-slate-700">Portfolio</span>
            <span>/</span>
            <span className="truncate">{activeProperty?.name ?? 'Unassigned'}</span>
            <span>/</span>
            <span className="font-semibold text-slate-900 truncate">{activeNavLabel}</span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setEditingProperty(null);
                setShowPropertyModal(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              New Property
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {dataLoading ? (
            <div className="space-y-4">
              <div className="h-24 bg-white border border-slate-200 rounded-md" />
              <div className="grid grid-cols-4 gap-4">
                <div className="h-24 bg-white border border-slate-200 rounded-md" />
                <div className="h-24 bg-white border border-slate-200 rounded-md" />
                <div className="h-24 bg-white border border-slate-200 rounded-md" />
                <div className="h-24 bg-white border border-slate-200 rounded-md" />
              </div>
              <div className="h-64 bg-white border border-slate-200 rounded-md" />
            </div>
          ) : !activeProperty ? (
            <div className="bg-white border border-slate-200 rounded-md p-10 text-center max-w-xl mx-auto mt-8 space-y-4">
              <Building2 className="w-9 h-9 text-slate-400 mx-auto" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Initialize Your Regulated Housing Portfolio
                </h2>
                <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                  Register a property manually with your county MTSP limits and IRS §42 election, or
                  load a complete sample CHFA LIHTC + Section 8 PBRA portfolio into Firestore to
                  inspect all leasing, unit assignment, and recertification workflows.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingProperty(null);
                    setShowPropertyModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Create Property
                </button>
                <button
                  type="button"
                  disabled={seeding}
                  onClick={handleSeedSample}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded disabled:opacity-50 cursor-pointer"
                >
                  <Database className="w-3.5 h-3.5" />
                  {seeding ? 'Provisioning Sample Portfolio...' : 'Load Sample CHFA / Section 8 Portfolio'}
                </button>
              </div>
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <PortfolioOverview
                  property={activeProperty}
                  units={units}
                  applications={applications}
                  certifications={certifications}
                  onNavigateTab={setActiveTab}
                  onEditProperty={() => {
                    setEditingProperty(activeProperty);
                    setShowPropertyModal(true);
                  }}
                />
              )}

              {activeTab === 'leasing' && (
                <LeasingIntakeView
                  ownerId={user.uid}
                  property={activeProperty}
                  units={units}
                  applications={applications}
                />
              )}

              {activeTab === 'units' && (
                <UnitBoardView ownerId={user.uid} property={activeProperty} units={units} />
              )}

              {activeTab === 'recert' && (
                <RecertificationView
                  ownerId={user.uid}
                  property={activeProperty}
                  units={units}
                  certifications={certifications}
                />
              )}

              {activeTab === 'audit' && (
                <ComplianceRulebookView
                  properties={properties}
                  units={units}
                  applications={applications}
                  certifications={certifications}
                />
              )}
            </>
          )}
        </main>
      </div>

      {showPropertyModal && (
        <PropertyModal
          ownerId={user.uid}
          existingProperty={editingProperty}
          onClose={() => {
            setShowPropertyModal(false);
            setEditingProperty(null);
          }}
          onSaved={(propId) => {
            setSelectedPropertyId(propId);
            setShowPropertyModal(false);
            setEditingProperty(null);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FirebaseAuthProvider>
        <WorkspaceShell />
      </FirebaseAuthProvider>
    </ErrorBoundary>
  );
}
