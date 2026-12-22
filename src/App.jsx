import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Info
} from 'lucide-react';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { MobileBottomDock } from './components/MobileBottomDock';
import { MobileSystemHub } from './components/MobileSystemHub';
import { NewRequestModal } from './components/NewRequestModal';
import { RequestDetailsModal } from './components/RequestDetailsModal';

import { SystemRequestsPage } from './pages/SystemRequestsPage';
import { AssignSystemPage } from './pages/AssignSystemPage';
import { IntroduceSystemPage } from './pages/IntroduceSystemPage';
import { CreateSystemPage } from './pages/CreateSystemPage';
import { UpdateMisSystemPage } from './pages/UpdateMisSystemPage';
import { AdminMasterPage } from './pages/AdminMasterPage';
import { LoginPage } from './pages/LoginPage';
import { AccessDeniedPage } from './pages/AccessDeniedPage';
import { TechnicalHelpPage } from './pages/TechnicalHelpPage';
import { resetUserCaches, setCacheOwner } from './utils/userCache';
import { TechnicalTicketsPage } from './pages/TechnicalTicketsPage';
import { RepairSystemPage } from './pages/RepairSystemPage';
import { RepairRecordsPage } from './pages/RepairRecordsPage';
import { DashboardPage } from './pages/DashboardPage';
import { REPAIR_NAV_ITEMS } from './constants/stages';

import { dataService } from './services/dataService';
import { repairService, getRepairMode } from './services/repairService';
import { listTechnicalTickets } from './services/technicalHelpService';
import { authService, APP_STAGES, SYSTEMS } from './services/authService';
import { STAGES, WORK_STATUS } from './constants/stages';
import { calculateDueStatus } from './utils/dateUtils';
import { scopeSystemRequests } from './utils/recordAccess.mjs';

function getFirstAllowedStage(user) {
  if (!user || authService.isAdmin(user)) return 'requests';
  const allowed = APP_STAGES.find(stage => authService.canAccessStage(user, stage.id));
  return allowed ? ({ 'repair-approval': 'repair-system', 'repair-work': 'repair-problem' }[allowed.id] || allowed.id) : 'requests';
}

export default function App() {
  const loadedMakeOwner = useRef(null);
  const sheetSyncInFlight = useRef(false);
  const lastSheetSyncCheck = useRef(0);
  const [currentUser, setCurrentUser] = useState(() => authService.getCurrentUser());
  const [activePage, setActivePage] = useState(() => getFirstAllowedStage(currentUser));
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileOpen, setIsMobileOpen] = useState(false);
  const [technicalRefreshKey, setTechnicalRefreshKey] = useState(0);

  // Instant 0ms initial load directly from local cache
  const [cachedRequests, setRequests] = useState(() => (dataService.loadCachedRequests ? dataService.loadCachedRequests() : []));
  const requests = useMemo(() => scopeSystemRequests(currentUser, cachedRequests), [currentUser, cachedRequests]);
  const [masterOptions, setMasterOptions] = useState(() => (dataService.loadCachedMasterOptions ? dataService.loadCachedMasterOptions() : { companies: [], developers: [] }));
  const [nextRequestNo, setNextRequestNo] = useState(() => (dataService.getNextRequestNumber ? dataService.getNextRequestNumber() : 'SM-0008'));
  // Never block the whole app on the network. Cached/empty state renders immediately
  // while live Google Sheets data is refreshed in the background.
  const [isLoading, setIsLoading] = useState(false);

  // Modals
  const [isNewRequestModalOpen, setIsNewRequestModalOpen] = useState(false);
  const [detailsRequest, setDetailsRequest] = useState(null);
  const visibleRequestDetails = requests.find(request => request.id === detailsRequest?.id);

  // Toast notifications
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(prev => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  // Stage label & default helper
  const getStageLabel = useCallback((pageId) => {
    if (pageId === 'dashboard') return 'DME Dashboard';
    if (pageId === 'admin') return 'Admin Master';
    const found = APP_STAGES.find(s => s.id === pageId);
    return found ? found.label : pageId;
  }, []);

  // Load only the dataset required by the page the user opened. Technical and
  // Repair records are loaded by their mounted page components; the global
  // Sync button remains the only operation that refreshes every system.
  const loadData = useCallback(async () => {
    try {
      const user = authService.getCurrentUser();
      if (!user) return;
      const makePages = ['dashboard', 'requests', 'assign', 'create', 'introduce', 'mis'];
      const isMakePage = makePages.includes(activePage) && SYSTEMS[0].stages.some(id => authService.canAccessStage(user, id));
      const ownerKey = JSON.stringify([user.username, user.role, user.fullName, user.permissions, user.systemAccess]);
      if (isMakePage && loadedMakeOwner.current === ownerKey) return;
      const data = isMakePage
        ? await dataService.forceSyncFromSheets()
        : { masterOptions: await dataService.getMasterOptions() };

      if (authService.getCurrentUser()?.username !== user.username) return;
      if (data) {
        if (data.requests) loadedMakeOwner.current = ownerKey;
        if (data.requests) {
          setRequests(data.requests);
          setNextRequestNo(dataService.getNextRequestNumber(data.requests));
        }
        if (data.masterOptions) setMasterOptions(data.masterOptions);
        if (data.nextRequestNo) setNextRequestNo(data.nextRequestNo);
        if (data.users && data.users.length > 0) {
          authService.syncUsersFromSheet(data.users);
        }
      }
    } catch (err) {
      console.warn('Background data sync check:', err);
    } finally {
      setIsLoading(false);
    }
  }, [activePage]);

  useEffect(() => {
    if (!currentUser) return undefined;
    const loadTimer = setTimeout(() => { loadData(); }, 0);
    return () => clearTimeout(loadTimer);
  }, [currentUser, loadData]);

  // Manual FMS edits also move requests backward/forward through the app.
  // onEdit() changes the lightweight backend version; normally this call only
  // checks that version and downloads rows only when the sheet actually changed.
  useEffect(() => {
    if (!currentUser) return undefined;
    const makePages = ['dashboard', 'requests', 'assign', 'create', 'introduce', 'mis'];
    const canReadMake = SYSTEMS[0].stages.some(id => authService.canAccessStage(currentUser, id));
    if (!makePages.includes(activePage) || !canReadMake) return undefined;

    let cancelled = false;
    const refreshIfSheetChanged = async (force = false) => {
      const now = Date.now();
      if (sheetSyncInFlight.current || (!force && now - lastSheetSyncCheck.current < 3000)) return;
      sheetSyncInFlight.current = true;
      lastSheetSyncCheck.current = now;
      try {
        const sync = await dataService.checkSync();
        if (cancelled || !sync?.hasChanges || !Array.isArray(sync.requests)) return;
        setRequests(sync.requests);
        setNextRequestNo(dataService.getNextRequestNumber(sync.requests));
        if (sync.masterOptions) setMasterOptions(sync.masterOptions);
        if (sync.users?.length) authService.syncUsersFromSheet(sync.users);
      } catch (err) {
        console.warn('Sheet change check failed:', err);
      } finally {
        sheetSyncInFlight.current = false;
      }
    };

    const initialCheck = setTimeout(() => { refreshIfSheetChanged(); }, 1500);
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') refreshIfSheetChanged();
    }, 15000);
    const onFocus = () => refreshIfSheetChanged(true);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refreshIfSheetChanged(true);
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      cancelled = true;
      clearTimeout(initialCheck);
      clearInterval(interval);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [activePage, currentUser]);

  const [isSyncing, setIsSyncing] = useState(false);

  const handleForceSync = useCallback(async () => {
    try {
      setIsSyncing(true);
      const user = await authService.refreshSession();
      setCurrentUser(previous => JSON.stringify(previous) === JSON.stringify(user) ? previous : user);
      setActivePage(previous => authService.canAccessStage(user, previous) ? previous : getFirstAllowedStage(user));
      const [res] = await Promise.all([
        SYSTEMS[0].stages.some(id => authService.canAccessStage(user,id)) ? dataService.forceSyncFromSheets() : dataService.getMasterOptions().then(masterOptions => ({masterOptions})),
        SYSTEMS[2].stages.some(id => authService.canAccessStage(user,id)) && getRepairMode() !== 'unconfigured' ? repairService.listIssues() : Promise.resolve(),
        (authService.canAccessStage(user,'technical-all') || authService.canAccessStage(user,'technical-new')) ? listTechnicalTickets() : Promise.resolve()
      ]);
      if (res.requests) {
        setRequests(res.requests);
        setNextRequestNo(dataService.getNextRequestNumber(res.requests));
      }
      if (res.masterOptions) {
        setMasterOptions(res.masterOptions);
      }
      if (res.users) {
        authService.syncUsersFromSheet(res.users);
      }
      showToast('Live data synced from Google Sheet!', 'success');
    } catch (err) {
      showToast(`Sync failed: ${err.message}`, 'error');
    } finally {
      setIsSyncing(false);
    }
  }, [showToast]);

  // Derived counts for sidebar and header
  const counts = useMemo(() => {
    const result = {
      totalRequests: requests.length,
      assignPending: 0,
      introducePending: 0,
      createPending: 0,
      misPending: 0
    };

    requests.forEach(r => {
      if (r.currentStage === STAGES.ASSIGN) result.assignPending++;
      if (r.currentStage === STAGES.INTRODUCE) result.introducePending++;
      if (r.introduction?.isCompleted && r.currentStage === STAGES.CREATE) {
        result.createPending++;
      }

      if (r.currentStage === STAGES.UPDATE_MIS) result.misPending++;
    });

    return result;
  }, [requests]);

  // Active reminders in Create System
  const activeReminders = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    requests.forEach(r => {
      if (r.currentStage === STAGES.CREATE && r.introduction?.isCompleted) {
        const due = calculateDueStatus(r.holdExtendTargetDate || r.targetCompletionDate);
        if (due.isOverdue) overdue++;
        else if (due.isDueSoon) dueSoon++;
      }
    });
    return { overdue, dueSoon };
  }, [requests]);

  // Auth Handlers
  const handleLoginSuccess = (user) => {
    // Start from an empty cache: the first screen must only ever contain this user's own data.
    loadedMakeOwner.current = null;
    resetUserCaches();
    setCacheOwner(user.username);
    setRequests([]);
    setCurrentUser(user);
    showToast(`Welcome back, ${user.fullName}!`, 'success');
    // Ensure activePage is permitted
    if (activePage === 'admin' && !authService.isAdmin(user)) {
      setActivePage(getFirstAllowedStage(user));
    } else if (activePage !== 'admin' && !authService.canAccessStage(user, activePage)) {
      setActivePage(getFirstAllowedStage(user));
    }
  };

  const handleLogout = () => {
    loadedMakeOwner.current = null;
    authService.logout();
    resetUserCaches();
    setCacheOwner(null);
    setRequests([]);
    setCurrentUser(null);
    showToast('Signed out of Make System.', 'info');
  };

  useEffect(() => {
    const onExpired = () => {
      loadedMakeOwner.current = null;
      authService.logout();
      resetUserCaches();
      setCacheOwner(null);
      setRequests([]);
      setCurrentUser(null);
      showToast('Session expired. Please log in again.', 'error');
    };
    window.addEventListener('make-system-session-expired', onExpired);
    return () => window.removeEventListener('make-system-session-expired', onExpired);
  }, [showToast]);

  // Handler: Create Request
  const handleCreateRequest = async (formData) => {
    const res = await dataService.createRequest(formData);
    const created = res.newReq || res;
    const updated = res.allRequests || [created, ...requests.filter(item => item.id !== created.id && item.requestNo !== created.requestNo)];
    const nextNo = dataService.getNextRequestNumber(updated);
    setRequests(updated);
    setNextRequestNo(nextNo);
    const targetNo = res.requestNo || res.newReq?.requestNo || 'New';
    showToast(`Request ${targetNo} created successfully! Added to Assign System: Pending.`, 'success');
  };

  // Handler: Assign System Approve
  const handleApproveAssignment = async (requestId, introData) => {
    const res = await dataService.approveIntroduction(requestId, introData);
    const changed = res.updatedReq || res;
    const updated = res.allRequests || requests.map(item => item.id === requestId || item.requestNo === requestId ? { ...item, ...changed } : item);
    setRequests(updated);
    const targetNo = res.requestNo || res.updatedReq?.requestNo || requestId;
    showToast(`Assignment approved for ${targetNo}. Transferred to Create System: Pending.`, 'success');
  };

  // Handler: Update Development Progress
  const handleUpdateProgress = async (requestId, devData) => {
    const res = await dataService.updateDevelopmentProgress(requestId, devData);
    const changed = res.updatedReq || res;
    const updated = res.allRequests || requests.map(item => item.id === requestId || item.requestNo === requestId ? { ...item, ...changed } : item);
    setRequests(updated);
    const targetReq = res.updatedReq || res;

    if (devData.workStatus === WORK_STATUS.COMPLETED) {
      if (targetReq.currentRevisionNo) {
        showToast(`Revision completed (100%) for ${targetReq.requestNo}. Transferred to Introduce System: Pending.`, 'success');
      } else {
        showToast(`Development completed (100%) for ${targetReq.requestNo}. Transferred to Introduce System: Pending.`, 'success');
      }
    } else if (devData.workStatus === WORK_STATUS.ON_HOLD) {
      const dateMsg = devData.extendedTargetDate ? ` (Target date extended to ${devData.extendedTargetDate})` : '';
      showToast(`Request ${targetReq.requestNo} placed On Hold${dateMsg}.`, 'error');
    } else {
      showToast(`Progress updated to ${devData.progressPercent}% for ${targetReq.requestNo}.`, 'success');
    }
  };

  const handleCompleteIntroduction = async (requestId, introData) => {
    const res = await dataService.completeIntroduction(requestId, introData);
    setRequests(res.allRequests);
    showToast('Introduction completed. Transferred to Update in MIS System: Pending.', 'success');
  };

  // Handler: Complete MIS Update
  const handleCompleteMisUpdate = async (requestId, misData) => {
    const res = await dataService.completeMisUpdate(requestId, misData);
    const changed = res.updatedReq || res;
    const updated = res.allRequests || requests.map(item => item.id === requestId || item.requestNo === requestId ? { ...item, ...changed } : item);
    setRequests(updated);
    const targetReq = res.updatedReq || res;
    showToast(`MIS updated for ${targetReq.requestNo}. Request is now Closed!`, 'success');
  };

  // Handler: Reset Sample Data
  const handleResetSampleData = async () => {
    if (window.confirm('Are you sure you want to restore the default sample dataset?')) {
      loadedMakeOwner.current = null;
      await dataService.resetToSampleData();
      await loadData();
      showToast('Sample dataset restored successfully.', 'info');
    }
  };

  // If user is not authenticated, render Floating Soft UI Login Page
  if (!currentUser) {
    return (
      <>
        <LoginPage onLoginSuccess={handleLoginSuccess} />
        {toast && (
          <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 flex flex-col gap-2 pointer-events-none">
            <div className="pointer-events-auto px-4 py-3 bg-white text-slate-800 rounded-2xl shadow-[0_12px_36px_-4px_rgba(15,23,42,0.12)] border border-slate-100 text-xs font-semibold flex items-center gap-3 max-w-md animate-in slide-in-from-bottom-3 duration-200">
              <div className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                toast.type === 'error' ? 'bg-rose-50 text-rose-600 border border-rose-100' :
                toast.type === 'info' ? 'bg-indigo-50 text-indigo-600 border border-indigo-100' :
                'bg-emerald-50 text-emerald-600 border border-emerald-100'
              }`}>
                {toast.type === 'error' ? <AlertTriangle className="w-4 h-4" /> : toast.type === 'info' ? <Info className="w-4 h-4" /> : <CheckCircle2 className="w-4 h-4" />}
              </div>
              <span className="leading-tight text-slate-700 font-medium">{toast.message}</span>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="h-dvh w-full flex bg-[#f6f8fb] overflow-hidden font-sans select-text">
      {/* Sidebar Navigation */}
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        isCollapsed={isSidebarCollapsed && !isMobileOpen}
        counts={counts}
        isMobileOpen={isMobileOpen}
        onCloseMobile={() => setIsMobileOpen(false)}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Main Content Area: Fixed Header + Scrollable Inner Page Container */}
      <div className="flex-1 flex flex-col h-full min-w-0 overflow-hidden">
        <Header
          isSidebarCollapsed={isSidebarCollapsed}
          onToggleSidebar={() => window.matchMedia('(min-width: 1024px)').matches ? setIsSidebarCollapsed(prev => !prev) : setIsMobileOpen(prev => !prev)}
          activeReminders={activeReminders}
          onResetSampleData={handleResetSampleData}
          onNavigateTo={(page) => setActivePage(page)}
          onRefreshData={loadData}
          showToast={showToast}
          currentUser={currentUser}
          onLogout={handleLogout}
          isSyncing={isSyncing}
          onForceSync={handleForceSync}
          onOpenNewRequest={() => setIsNewRequestModalOpen(true)}
        />

        {/* Mobile Fintech Hero Card & 3-System Switcher Hub */}
        <MobileSystemHub
          activePage={activePage}
          onSelectPage={setActivePage}
          counts={counts}
          onOpenNewRequest={() => setIsNewRequestModalOpen(true)}
          currentUser={currentUser}
        />

        {isLoading ? (
          <div className="flex-1 flex items-center justify-center gap-3 text-slate-500 text-sm">
            <span className="w-6 h-6 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <span className="font-semibold">Loading Make System...</span>
          </div>
        ) : (
          <main className="flex-1 min-h-0 overflow-hidden flex flex-col pb-20 lg:pb-0">
            {/* Stage Access Guard / Router */}
            {activePage === 'admin' ? (
              authService.isAdmin(currentUser) ? (
                <AdminMasterPage currentUser={currentUser} showToast={showToast} />
              ) : (
                <AccessDeniedPage
                  stageName="Admin Master"
                  onNavigateAllowed={() => setActivePage(getFirstAllowedStage(currentUser))}
                />
              )
            ) : !authService.canAccessStage(currentUser, activePage) ? (
              <AccessDeniedPage
                stageName={getStageLabel(activePage)}
                onNavigateAllowed={() => setActivePage(getFirstAllowedStage(currentUser))}
              />
            ) : (
              <>
                {activePage === 'dashboard' && (
                  <DashboardPage
                    requests={requests}
                    masterOptions={masterOptions}
                    currentUser={currentUser}
                    onNavigateTo={setActivePage}
                  />
                )}

                {activePage === 'requests' && (
                  <SystemRequestsPage
                    requests={requests}
                    companyOptions={masterOptions.companies}
                    developerOptions={masterOptions.developers}
                    onOpenNewRequest={() => setIsNewRequestModalOpen(true)}
                    onViewDetails={(req) => setDetailsRequest(req)}
                    canCreate={authService.canAccessStage(currentUser, 'requests', 'update')}
                  />
                )}

                {activePage === 'technical-new' && (authService.canAccessStage(currentUser, 'technical-new', 'update') ? <TechnicalHelpPage currentUser={currentUser} companyOptions={masterOptions.companies} onCreated={() => setTechnicalRefreshKey(v => v + 1)} /> : <div className="p-6 text-sm text-slate-500">View only. Submission access is not enabled.</div>)}
                {activePage === 'technical-all' && <TechnicalTicketsPage currentUser={currentUser} refreshKey={technicalRefreshKey} canSubmit={authService.canAccessStage(currentUser, 'technical-all', 'update')} />}
                {['repair-system', 'repair-problem'].includes(activePage) && <RepairRecordsPage key={activePage} stage={activePage === 'repair-problem' ? 'repair' : 'approval'} currentUser={currentUser} onNavigate={setActivePage} developerOptions={masterOptions.developers} />}
                {REPAIR_NAV_ITEMS.filter(item => item.view !== 'records').map(item => activePage === item.id && <RepairSystemPage key={item.id} view={item.view} onNavigate={setActivePage} currentUser={currentUser} companyOptions={masterOptions.companies} />)}

                {activePage === 'assign' && (
                  <AssignSystemPage
                    requests={requests}
                    developerOptions={masterOptions.developers}
                    onApproveAssignment={handleApproveAssignment}
                    onViewDetails={(req) => setDetailsRequest(req)}
                    canApprove={authService.canAccessStage(currentUser, 'assign', 'update')}
                  />
                )}

                {activePage === 'create' && (
                  <CreateSystemPage
                    requests={requests}
                    onUpdateProgress={handleUpdateProgress}
                    onViewDetails={(req) => setDetailsRequest(req)}
                    canEdit={authService.canAccessStage(currentUser, 'create', 'update')}
                  />
                )}


                {activePage === 'introduce' && (
                  <IntroduceSystemPage
                    requests={requests}
                    onCompleteIntroduction={handleCompleteIntroduction}
                    onViewDetails={(req) => setDetailsRequest(req)}
                    canApprove={authService.canAccessStage(currentUser, 'introduce', 'update')}
                  />
                )}

                {activePage === 'mis' && (
                  <UpdateMisSystemPage
                    requests={requests}
                    onSubmitMisUpdate={handleCompleteMisUpdate}
                    onViewDetails={(req) => setDetailsRequest(req)}
                    canEdit={authService.canAccessStage(currentUser, 'mis', 'update')}
                  />
                )}
              </>
            )}
          </main>
        )}
      </div>

      {/* Mobile Floating Navigation Dock (Reference App Style Bottom Bar) */}
      <MobileBottomDock
        activePage={activePage}
        onSelectPage={setActivePage}
        onOpenSidebar={() => setIsMobileOpen(true)}
        currentUser={currentUser}
      />

      {/* Global New System Request Modal */}
      {isNewRequestModalOpen && (
        <NewRequestModal
          isOpen
          onClose={() => setIsNewRequestModalOpen(false)}
          onSubmit={handleCreateRequest}
          companyOptions={masterOptions.companies}
          developerOptions={masterOptions.developers}
          nextRequestNo={nextRequestNo}
        />
      )}

      {/* View Request Details Modal */}
      {visibleRequestDetails && (
        <RequestDetailsModal
          isOpen
          onClose={() => setDetailsRequest(null)}
          request={visibleRequestDetails}
          activePage={activePage}
        />
      )}

      {/* Toast Notification Container */}
      {toast && (
        <div className="fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 flex flex-col gap-2 pointer-events-none">
          <div
            className="pointer-events-auto px-4 py-3 bg-white text-slate-800 rounded-2xl shadow-[0_12px_36px_-4px_rgba(15,23,42,0.12)] border border-slate-100 text-xs font-semibold flex items-center gap-3 max-w-md animate-in slide-in-from-bottom-3 duration-200"
          >
            <div
              className={`w-7 h-7 rounded-xl flex items-center justify-center shrink-0 ${
                toast.type === 'error'
                  ? 'bg-rose-50 text-rose-600 border border-rose-100'
                  : toast.type === 'info'
                  ? 'bg-indigo-50 text-indigo-600 border border-indigo-100'
                  : 'bg-emerald-50 text-emerald-600 border border-emerald-100'
              }`}
            >
              {toast.type === 'error' ? (
                <AlertTriangle className="w-4 h-4" />
              ) : toast.type === 'info' ? (
                <Info className="w-4 h-4" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
            </div>
            <span className="leading-tight text-slate-700 font-medium">{toast.message}</span>
          </div>
        </div>
      )}
    </div>
  );
}
