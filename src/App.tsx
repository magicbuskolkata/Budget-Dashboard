import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cloud,
  Database,
  Download,
  FileSpreadsheet,
  FolderOpen,
  HelpCircle,
  Layers,
  LayoutDashboard,
  Lock,
  LockOpen,
  Menu,
  PieChart,
  RefreshCw,
  Scale,
  TrendingUp,
  Upload,
  WifiOff,
  X,
} from 'lucide-react';
import {
  THEME_PALETTES,
  type AuditLogEntry,
  type BudgetDateMeta,
  type BudgetRow,
  type ColorTheme,
  type FilterState,
  type FunderProjectMeta,
  type StoredDatasetPayload,
  type ToastNotice,
} from './types/budget';
import {
  buildDashboardAggregate,
  computeProcessedRows,
  createDefaultFilterState,
  filterDataset,
  getActiveSelectedMonths,
} from './utils/budgetEngine';
import { isValidExcelFile, processExcelFiles } from './utils/excelParser';
import { loadDatasetFromIDB, saveDatasetToIDB } from './utils/indexedDb';
import {
  AUTO_REFRESH_INTERVAL_MS,
  DEFAULT_APPS_SCRIPT_URL,
  DEFAULT_GDRIVE_FOLDER_ID,
  downloadDriveExcelFilesViaAppsScript,
  fetchDriveManifestViaAppsScript,
  formatSyncDateTime,
  isManifestIdentical,
  testAppsScriptGateway,
} from './utils/googleDrive';
import {
  DEFAULT_APPS_SCRIPT_VERSION,
  DEVELOPER_CREDIT_NAME,
  sanitizeActiveModule,
  type ExtendedModuleId,
} from './utils/restrictedAccess';
import type { EmailPayload } from './utils/exportUtils';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { MainDashboard } from './components/MainDashboard';
import { ProjectSummaryReport } from './components/reports/ProjectSummaryReport';
import { ProjectStatusReport } from './components/reports/ProjectStatusReport';
import { BudgetAnalysisReport } from './components/reports/BudgetAnalysisReport';
import { PipStatementReport } from './components/reports/PipStatementReport';
import { BroadCategoryReport } from './components/reports/BroadCategoryReport';
import { MonthlySpendingTrendReport } from './components/reports/MonthlySpendingTrendReport';
import { ManagementReport } from './components/reports/ManagementReport';
import { BudgetVsActualReport } from './components/reports/BudgetVsActualReport';
import { AccessControlModule } from './components/AccessControlModule';
import { EmailExportModal } from './components/EmailExportModal';
import { HelpModal } from './components/HelpModal';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';
import { RestrictedAccessModal } from './components/RestrictedAccessModal';

const PUBLIC_NAV_ITEMS: Array<{
  section: string;
  items: Array<{ id: ExtendedModuleId; label: string; icon: React.ReactNode }>;
}> = [
  {
    section: 'Workspace',
    items: [{ id: 'dashboard', label: 'Main Dashboard', icon: <LayoutDashboard size={17} /> }],
  },
  {
    section: 'Project Portfolio',
    items: [
      { id: 'project-summary', label: 'Project Summary', icon: <Briefcase size={17} /> },
      { id: 'project-status', label: 'Project Status', icon: <Activity size={17} /> },
    ],
  },
  {
    section: 'Detailed Analysis',
    items: [
      { id: 'budget-analysis', label: 'Budget Analysis', icon: <BarChart3 size={17} /> },
      { id: 'pip-statement', label: 'PIP Statement', icon: <FileSpreadsheet size={17} /> },
      { id: 'broad-category', label: 'Broad Category Analysis', icon: <Layers size={17} /> },
      { id: 'monthly-trend', label: 'Monthly Spending Trend', icon: <TrendingUp size={17} /> },
    ],
  },
  {
    section: 'Executive Reports',
    items: [
      { id: 'management-report', label: 'Management Report', icon: <PieChart size={17} /> },
      { id: 'budget-vs-actual', label: 'Budget vs Actual Report', icon: <Scale size={17} /> },
    ],
  },
];

const RESTRICTED_NAV_GROUP: {
  section: string;
  items: Array<{ id: ExtendedModuleId; label: string; icon: React.ReactNode }>;
} = {
  section: 'System & Sync',
  items: [
    { id: 'load-workbooks', label: 'Data Sources & Sync', icon: <Cloud size={17} /> },
    { id: 'data-sync', label: 'Snapshot Backup & Logs', icon: <Database size={17} /> },
  ],
};

export const App: React.FC = () => {
  const [activeModule, setActiveModule] = useState<ExtendedModuleId>('dashboard');
  const [restrictedUnlocked, setRestrictedUnlocked] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [pendingRestrictedTarget, setPendingRestrictedTarget] = useState<ExtendedModuleId | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [appsScriptVersion, setAppsScriptVersion] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('mb_apps_script_version_v1');
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // ignore storage errors
    }
    return DEFAULT_APPS_SCRIPT_VERSION;
  });
  const [developerName, setDeveloperName] = useState<string>(DEVELOPER_CREDIT_NAME);
  const [colorTheme, setColorTheme] = useState<ColorTheme>(() => {
    try {
      const saved = localStorage.getItem('mb_color_theme_v3');
      if (saved && saved in THEME_PALETTES) return saved as ColorTheme;
    } catch {
      // ignore storage errors
    }
    return 'ocean';
  });

  // Dataset state
  const [allParsedDataset, setAllParsedDataset] = useState<BudgetRow[]>([]);
  const [funderDataset, setFunderDataset] = useState<BudgetRow[]>([]);
  const [monthColumns, setMonthColumns] = useState<string[]>([]);
  const [funderProjectMapping, setFunderProjectMapping] = useState<Map<string, FunderProjectMeta>>(
    () => new Map(),
  );
  const [budgetProjectDateMapping, setBudgetProjectDateMapping] = useState<
    Map<string, BudgetDateMeta>
  >(() => new Map());
  const [activeProjectIds, setActiveProjectIds] = useState<string[]>([]);
  const [showingAllProjects, setShowingAllProjects] = useState(true);
  const [driveManifest, setDriveManifest] = useState<StoredDatasetPayload['driveFileManifest']>(
    null,
  );
  const [sourceInfo, setSourceInfo] = useState({
    sourceLabel: 'Google Drive (Apps Script)',
    folderName: `Folder ${DEFAULT_GDRIVE_FOLDER_ID.substring(0, 8)}...`,
    connectionStatus: 'Initializing...',
    lastRefresh: '—',
    fileCount: '0',
    isError: false,
  });
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);
  const [nextAutoSyncLabel, setNextAutoSyncLabel] = useState<string>(() =>
    formatSyncDateTime(new Date(Date.now() + AUTO_REFRESH_INTERVAL_MS)),
  );
  const [gatewayHealth, setGatewayHealth] = useState<{
    checked: boolean;
    ok: boolean;
    message: string;
  }>({ checked: false, ok: false, message: '' });

  // Loading & Modals
  const [loadingProgress, setLoadingProgress] = useState<{
    active: boolean;
    percent: number;
    status: string;
    title: string;
  }>({ active: false, percent: 0, status: '', title: '' });
  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [emailPayload, setEmailPayload] = useState<EmailPayload | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);

  // Session Sync / Activity Logs (read-only viewer events)
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  // Dashboard-ONLY Smart Filters state (never shared with other report sections)
  const [dashboardFilters, setDashboardFilters] = useState<FilterState>(() =>
    createDefaultFilterState([]),
  );

  // PWA & Connectivity
  const isOnline = useOnlineStatus();
  const { canInstall, showIosGuide, setShowIosGuide, triggerInstall } = usePWAInstall();

  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  // Refs to prevent race conditions / duplicate simultaneous refreshes
  const refreshInFlightRef = useRef(false);
  const lastSyncAttemptAtRef = useRef(0);
  const driveManifestRef = useRef<StoredDatasetPayload['driveFileManifest']>(null);
  const rowCountRef = useRef(0);

  useEffect(() => {
    driveManifestRef.current = driveManifest;
  }, [driveManifest]);

  useEffect(() => {
    rowCountRef.current = allParsedDataset.length;
  }, [allParsedDataset.length]);

  useEffect(() => {
    setActiveModule((current) => sanitizeActiveModule(current, restrictedUnlocked));
  }, [restrictedUnlocked]);

  const updateAppScriptMetadata = useCallback((version?: string, developer?: string) => {
    if (version && version.trim()) {
      const cleanVer = version.trim();
      setAppsScriptVersion(cleanVer);
      try {
        localStorage.setItem('mb_apps_script_version_v1', cleanVer);
      } catch {
        // ignore storage errors
      }
    }
    if (developer && developer.trim()) {
      setDeveloperName(developer.trim());
    }
  }, []);

  const addToast = useCallback(
    (variant: ToastNotice['variant'], title: string, message: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev, { id, variant, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    [],
  );

  const appendLog = useCallback((source: string, event: string, detail: string) => {
    setAuditLogs((prev) => [
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleString('en-IN'),
        actor: source,
        action: event,
        detail,
      },
      ...prev.slice(0, 99),
    ]);
  }, []);

  useEffect(() => {
    document.documentElement.setAttribute('data-mb-theme', colorTheme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', THEME_PALETTES[colorTheme].metaThemeColor);
    }
    try {
      localStorage.setItem('mb_color_theme_v3', colorTheme);
    } catch {
      // ignore
    }
  }, [colorTheme]);

  const applyStoredPayload = useCallback((payload: StoredDatasetPayload) => {
    const allRows = payload.allParsedDataset || [];
    const listedRows = payload.funderDataset || [];
    const months = payload.monthColumns || [];
    const fMap = new Map(payload.funderProjectMapping || []);
    const bMap = new Map(payload.budgetProjectDateMapping || []);

    if (bMap.size === 0) {
      allRows.forEach((row) => {
        const pId = String(row['Project Id'] || '').trim();
        const start = row['Projected Start Date'];
        const end = row['Projected End Date'];
        if (pId && (start || end) && !bMap.has(pId)) {
          bMap.set(pId, {
            startDate: start || '',
            endDate: end || '',
            sourceFile: 'cached dataset',
          });
        }
      });
    }

    driveManifestRef.current = payload.driveFileManifest || null;
    rowCountRef.current = allRows.length;

    setAllParsedDataset(allRows);
    setFunderDataset(listedRows);
    setMonthColumns(months);
    setActiveProjectIds(payload.activeProjectIds || []);
    setFunderProjectMapping(fMap);
    setBudgetProjectDateMapping(bMap);
    setShowingAllProjects(
      payload.showingAllProjects !== undefined ? payload.showingAllProjects : true,
    );
    setDriveManifest(payload.driveFileManifest || null);
    setDashboardFilters(createDefaultFilterState(months));
    if (payload.appsScriptVersion) {
      updateAppScriptMetadata(payload.appsScriptVersion, payload.appsScriptDeveloper);
    }
    setSourceInfo({
      sourceLabel: payload.driveFileManifest ? 'Google Drive (Apps Script)' : 'Local File Snapshot',
      folderName: payload.folderName || 'IndexedDB Cache',
      connectionStatus: 'Loaded (Cached)',
      lastRefresh: payload.lastRefresh || 'Restored',
      fileCount: payload.fileCount || 'Cached',
      isError: false,
    });
  }, [updateAppScriptMetadata]);

  const restoreFromIDB = useCallback(async () => {
    const stored = await loadDatasetFromIDB();
    if (stored && stored.allParsedDataset && stored.allParsedDataset.length > 0) {
      applyStoredPayload(stored);
      return stored;
    }
    return null;
  }, [applyStoredPayload]);

  // Public raw dataset (no role-based or user-based restrictions)
  const rawDataset = useMemo(() => {
    return showingAllProjects ? allParsedDataset : funderDataset;
  }, [showingAllProjects, allParsedDataset, funderDataset]);

  // Main Dashboard filtered & processed data (controlled ONLY by dashboardFilters)
  const dashboardActiveMonths = useMemo(
    () =>
      getActiveSelectedMonths(
        monthColumns,
        dashboardFilters.monthFrom,
        dashboardFilters.monthTo,
      ),
    [monthColumns, dashboardFilters.monthFrom, dashboardFilters.monthTo],
  );

  const dashboardFilteredRows = useMemo(
    () =>
      filterDataset(
        rawDataset,
        dashboardFilters,
        budgetProjectDateMapping,
        funderProjectMapping,
      ),
    [rawDataset, dashboardFilters, budgetProjectDateMapping, funderProjectMapping],
  );

  const allProcessedRows = useMemo(
    () => computeProcessedRows(rawDataset, monthColumns),
    [rawDataset, monthColumns],
  );

  const dashboardProcessedRows = useMemo(
    () => computeProcessedRows(dashboardFilteredRows, dashboardActiveMonths),
    [dashboardFilteredRows, dashboardActiveMonths],
  );

  const dashboardAggregate = useMemo(
    () => buildDashboardAggregate(dashboardFilteredRows, dashboardActiveMonths),
    [dashboardFilteredRows, dashboardActiveMonths],
  );

  const handleIngestFiles = useCallback(
    async (
      files: File[],
      folderName: string,
      sourceLabel: 'Google Drive (Apps Script)' | 'Local Drive',
      manifest: StoredDatasetPayload['driveFileManifest'] = null,
      options?: {
        silentToast?: boolean;
        syncDetail?: string;
        showProgressModal?: boolean;
        appsScriptVersion?: string;
        appsScriptDeveloper?: string;
      },
    ) => {
      const showProgress = options?.showProgressModal !== false;
      try {
        if (showProgress) {
          setLoadingProgress({
            active: true,
            percent: 78,
            status: 'Consolidating Excel workbooks...',
            title: 'Processing Financial Workbooks',
          });
        }
        const rawPayload = await processExcelFiles(files, {
          folderName,
          driveFileManifest: manifest,
          onProgress: (percent, status) => {
            if (showProgress) {
              setLoadingProgress((prev) => ({
                ...prev,
                percent: Math.max(prev.percent, Math.round(75 + percent * 0.25)),
                status,
              }));
            }
          },
        });
        const payload: StoredDatasetPayload = {
          ...rawPayload,
          appsScriptVersion: options?.appsScriptVersion || appsScriptVersion,
          appsScriptDeveloper: options?.appsScriptDeveloper || developerName,
        };
        await saveDatasetToIDB(payload);
        applyStoredPayload(payload);
        setLastSyncError(null);
        setSourceInfo({
          sourceLabel,
          folderName,
          connectionStatus:
            sourceLabel === 'Google Drive (Apps Script)' ? 'Synced (Live)' : 'Loaded (Local)',
          lastRefresh: payload.lastRefresh,
          fileCount: payload.fileCount,
          isError: false,
        });
        appendLog(
          sourceLabel,
          'Dataset Updated',
          options?.syncDetail ||
            `Processed ${payload.allParsedDataset.length} rows from ${files.length} Excel file(s).`,
        );
        if (!options?.silentToast) {
          addToast(
            'success',
            sourceLabel === 'Google Drive (Apps Script)' ? 'Drive Data Synced' : 'Data Refreshed',
            `Loaded ${payload.allParsedDataset.length.toLocaleString('en-IN')} records from ${files.length} Excel file(s).`,
          );
        }
      } catch (err) {
        const msg = (err as Error).message || 'Unable to process Excel files.';
        setLastSyncError(msg);
        setSourceInfo((prev) => ({
          ...prev,
          sourceLabel,
          connectionStatus: 'Processing Error',
          isError: true,
        }));
        addToast('danger', 'Load Failed', msg);
      } finally {
        if (showProgress) {
          setLoadingProgress({ active: false, percent: 0, status: '', title: '' });
        }
      }
    },
    [applyStoredPayload, appendLog, addToast, appsScriptVersion, developerName],
  );

  /**
   * Public Google Drive sync through Google Apps Script Web App (ZERO visitor OAuth/login)
   */
  const syncFromAppsScript = useCallback(
    async (options: { isAuto?: boolean; bypassCache?: boolean } = {}) => {
      if (refreshInFlightRef.current) {
        if (!options.isAuto) {
          addToast('info', 'Refresh In Progress', 'A data sync operation is already running.');
        }
        return;
      }

      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const hasCache = rowCountRef.current > 0;
        const offlineMsg = hasCache
          ? 'Network unavailable. Displaying your latest cached dataset.'
          : 'Network unavailable and no cached dataset is stored yet. Reconnect and click Refresh Data.';
        setLastSyncError(offlineMsg);
        setSourceInfo((prev) => ({
          ...prev,
          connectionStatus: hasCache ? 'Offline (Cached Data)' : 'Offline',
          isError: !hasCache,
        }));
        if (!options.isAuto) {
          addToast('warning', 'Offline', offlineMsg);
        }
        return;
      }

      refreshInFlightRef.current = true;
      lastSyncAttemptAtRef.current = Date.now();
      setIsSyncing(true);
      const showModalProgress = !options.isAuto || rowCountRef.current === 0;

      try {
        setSourceInfo((prev) => ({
          ...prev,
          sourceLabel: 'Google Drive (Apps Script)',
          connectionStatus: 'Checking Drive...',
          isError: false,
        }));

        if (showModalProgress) {
          setLoadingProgress({
            active: true,
            percent: 8,
            status: 'Checking Google Drive Excel manifest via Apps Script...',
            title: 'Syncing Financial Data',
          });
        }

        const {
          manifest,
          folderName,
          appsScriptVersion: liveVersion,
          appsScriptDeveloper: liveDeveloper,
        } = await fetchDriveManifestViaAppsScript({
          bypassCache: options.bypassCache !== false,
        });

        updateAppScriptMetadata(liveVersion, liveDeveloper);
        setNextAutoSyncLabel(formatSyncDateTime(new Date(Date.now() + AUTO_REFRESH_INTERVAL_MS)));

        if (manifest.length === 0) {
          throw new Error(
            `No Excel files (.xlsx/.xls/.xlsm) were found in Google Drive folder ${DEFAULT_GDRIVE_FOLDER_ID}.`,
          );
        }

        if (
          isManifestIdentical(manifest, driveManifestRef.current) &&
          rowCountRef.current > 0
        ) {
          const syncTime = formatSyncDateTime(new Date());
          const stored = await loadDatasetFromIDB();
          if (stored) {
            await saveDatasetToIDB({
              ...stored,
              lastRefresh: syncTime,
              appsScriptVersion: liveVersion || stored.appsScriptVersion,
              appsScriptDeveloper: liveDeveloper || stored.appsScriptDeveloper,
            });
          }
          setLastSyncError(null);
          if (showModalProgress) {
            setLoadingProgress({ active: false, percent: 0, status: '', title: '' });
          }
          setSourceInfo((prev) => ({
            ...prev,
            sourceLabel: 'Google Drive (Apps Script)',
            folderName,
            connectionStatus: 'Synced (Live)',
            lastRefresh: syncTime,
            fileCount: String(manifest.length),
            isError: false,
          }));
          appendLog(
            'Apps Script',
            'Manifest Checked',
            `All ${manifest.length} Excel file(s) unchanged; kept cached dataset.`,
          );
          if (!options.isAuto) {
            addToast(
              'info',
              'Already Up to Date',
              `All ${manifest.length} Google Drive workbook(s) are up to date.`,
            );
          }
          return;
        }

        if (showModalProgress) {
          setLoadingProgress({
            active: true,
            percent: 15,
            status: `Downloading changed workbooks (${manifest.length} file(s) in folder)...`,
            title: 'Syncing Financial Data',
          });
        }

        const { files, downloadedCount, cachedHitCount } =
          await downloadDriveExcelFilesViaAppsScript(manifest, (percent, status) => {
            if (showModalProgress) {
              setLoadingProgress((prev) => ({ ...prev, active: true, percent, status }));
            }
          });

        const hadExistingDataset = rowCountRef.current > 0;
        await handleIngestFiles(
          files,
          folderName,
          'Google Drive (Apps Script)',
          manifest,
          {
            silentToast: Boolean(options.isAuto) && !hadExistingDataset,
            showProgressModal: showModalProgress,
            appsScriptVersion: liveVersion,
            appsScriptDeveloper: liveDeveloper,
            syncDetail: `Auto-synced ${manifest.length} file(s): ${downloadedCount} updated/downloaded, ${cachedHitCount} from cache.`,
          },
        );
      } catch (err) {
        if (showModalProgress) {
          setLoadingProgress({ active: false, percent: 0, status: '', title: '' });
        }
        const msg = (err as Error).message || 'Unable to sync data from Google Apps Script.';
        const hasCache = rowCountRef.current > 0;
        setLastSyncError(msg);
        setSourceInfo((prev) => ({
          ...prev,
          sourceLabel: 'Google Drive (Apps Script)',
          connectionStatus: hasCache ? 'Cached (Sync Issue)' : 'Sync Error',
          isError: true,
        }));
        appendLog('Apps Script', 'Sync Failed', msg);
        if (!options.isAuto || !hasCache) {
          addToast('warning', 'Google Drive Sync', msg);
        }
      } finally {
        refreshInFlightRef.current = false;
        setIsSyncing(false);
        setNextAutoSyncLabel(formatSyncDateTime(new Date(Date.now() + AUTO_REFRESH_INTERVAL_MS)));
      }
    },
    [addToast, appendLog, handleIngestFiles, updateAppScriptMetadata],
  );

  // Initial mount: restore IndexedDB cache immediately, then live-fetch from Apps Script (nocache=1)
  useEffect(() => {
    let mounted = true;
    (async () => {
      await restoreFromIDB();
      if (!mounted) return;
      await syncFromAppsScript({ isAuto: true, bypassCache: true });
    })();
    return () => {
      mounted = false;
    };
  }, [restoreFromIDB, syncFromAppsScript]);

  // Live automatic background check every 60 seconds while page is visible
  useEffect(() => {
    const timer = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        syncFromAppsScript({ isAuto: true, bypassCache: true });
      }
    }, AUTO_REFRESH_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [syncFromAppsScript]);

  // Instant re-check when returning to the browser tab or window regains focus (20s cooldown)
  useEffect(() => {
    const handleFocusOrVisibility = () => {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (Date.now() - lastSyncAttemptAtRef.current < 20_000) return;
      syncFromAppsScript({ isAuto: true, bypassCache: true });
    };
    window.addEventListener('focus', handleFocusOrVisibility);
    document.addEventListener('visibilitychange', handleFocusOrVisibility);
    return () => {
      window.removeEventListener('focus', handleFocusOrVisibility);
      document.removeEventListener('visibilitychange', handleFocusOrVisibility);
    };
  }, [syncFromAppsScript]);

  // Re-sync cleanly if visitor comes back online after losing connection
  useEffect(() => {
    const handleOnline = () => {
      syncFromAppsScript({ isAuto: true, bypassCache: true });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [syncFromAppsScript]);

  const handleTestGateway = async () => {
    setGatewayHealth({ checked: false, ok: false, message: 'Testing Apps Script gateway...' });
    try {
      const health = await testAppsScriptGateway();
      updateAppScriptMetadata(health.version, health.developer);
      setGatewayHealth({
        checked: true,
        ok: true,
        message: `Connected (v${health.version || appsScriptVersion} · ${
          health.folderName || DEFAULT_GDRIVE_FOLDER_ID
        } · ${health.excelFileCount ?? 0} Excel file(s) visible)`,
      });
    } catch (err) {
      setGatewayHealth({
        checked: true,
        ok: false,
        message: (err as Error).message || 'Gateway check failed.',
      });
    }
  };

  const handleLocalFilesSelected = (e: React.ChangeEvent<HTMLInputElement>, isFolder: boolean) => {
    const allFiles = Array.from(e.target.files || []);
    e.target.value = '';
    if (!allFiles.length) return;
    const valid = allFiles.filter(isValidExcelFile);
    if (!valid.length) {
      addToast('danger', 'No Excel Files', 'No valid .xlsx, .xls, or .xlsm files were found.');
      return;
    }
    const firstPath = (allFiles[0] as File & { webkitRelativePath?: string }).webkitRelativePath;
    const folderName =
      isFolder && firstPath ? firstPath.split('/')[0] : `Uploaded (${valid.length} files)`;
    handleIngestFiles(valid, folderName, 'Local Drive', null);
  };

  const handleToggleProjectView = async () => {
    const nextShowAll = !showingAllProjects;
    setShowingAllProjects(nextShowAll);
    setDashboardFilters(createDefaultFilterState(monthColumns));
    const stored = await loadDatasetFromIDB();
    if (stored) {
      await saveDatasetToIDB({ ...stored, showingAllProjects: nextShowAll });
    }
    appendLog(
      'Dashboard',
      'Project Scope Changed',
      nextShowAll ? 'Switched to Show All Projects' : 'Switched to Listed Active Projects only',
    );
  };

  const handleClearLocalCache = async () => {
    driveManifestRef.current = null;
    rowCountRef.current = 0;
    setAllParsedDataset([]);
    setFunderDataset([]);
    setMonthColumns([]);
    setActiveProjectIds([]);
    setFunderProjectMapping(new Map());
    setBudgetProjectDateMapping(new Map());
    setDriveManifest(null);
    setDashboardFilters(createDefaultFilterState([]));
    setSourceInfo({
      sourceLabel: 'Google Drive (Apps Script)',
      folderName: `Folder ${DEFAULT_GDRIVE_FOLDER_ID.substring(0, 8)}...`,
      connectionStatus: 'Cache Cleared (Click Refresh Data)',
      lastRefresh: '—',
      fileCount: '0',
      isError: false,
    });
  };

  const activeNavLabel =
    [...PUBLIC_NAV_ITEMS, ...(restrictedUnlocked ? [RESTRICTED_NAV_GROUP] : [])]
      .flatMap((s) => s.items)
      .find((i) => i.id === activeModule)?.label || 'Main Dashboard';

  const handleOpenRestrictedPrompt = (targetModule: ExtendedModuleId = 'load-workbooks') => {
    setPendingRestrictedTarget(targetModule);
    setPasswordModalOpen(true);
    setMobileMenuOpen(false);
  };

  return (
    <div className="mb-app-shell">
      {/* Mobile Drawer Backdrop */}
      {mobileMenuOpen && (
        <div
          className="mb-sidebar-backdrop d-lg-none"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Collapsible Sidebar */}
      <aside
        className={`mb-sidebar mb-no-print ${sidebarCollapsed ? 'collapsed' : ''} ${
          mobileMenuOpen ? 'mobile-open' : ''
        }`}
      >
        <div className="mb-sidebar-brand d-flex align-items-center justify-content-between gap-2">
          <div className="d-flex align-items-center gap-2 overflow-hidden">
            <img
              src={`${import.meta.env.BASE_URL}icon.svg`}
              alt="Magic Bus Logo"
              width={32}
              height={32}
              className="rounded flex-shrink-0"
            />
            {!sidebarCollapsed && (
              <div className="text-truncate">
                <div className="fw-bold text-white" style={{ fontSize: '0.86rem', lineHeight: 1.15 }}>
                  Magic Bus
                </div>
                <div style={{ fontSize: '0.67rem', color: 'rgba(255, 255, 255, 0.72)' }}>
                  Budget Monitoring
                </div>
              </div>
            )}
          </div>
          <button
            type="button"
            className="btn btn-sm btn-link text-light p-1 d-none d-lg-inline-flex"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {sidebarCollapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
          <button
            type="button"
            className="btn btn-sm btn-link text-light p-1 d-lg-none"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="mb-sidebar-nav" aria-label="Primary modules">
          {PUBLIC_NAV_ITEMS.map((group) => (
            <div key={group.section} className="mb-2">
              {!sidebarCollapsed && <div className="mb-nav-section-label">{group.section}</div>}
              {group.items.map((item) => {
                const isActive = activeModule === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`mb-nav-item ${isActive ? 'active' : ''}`}
                    title={sidebarCollapsed ? item.label : undefined}
                    onClick={() => {
                      setActiveModule(item.id);
                      setMobileMenuOpen(false);
                    }}
                  >
                    <span className="flex-shrink-0">{item.icon}</span>
                    {!sidebarCollapsed && <span className="text-truncate">{item.label}</span>}
                  </button>
                );
              })}
            </div>
          ))}

          {/* Last Menu Section: Hidden Password-Protected Sync & Backup Controls */}
          <div className="mb-2 pt-2 border-top border-secondary border-opacity-25">
            {!sidebarCollapsed && (
              <div className="mb-nav-section-label">
                {restrictedUnlocked ? RESTRICTED_NAV_GROUP.section : 'Restricted Menu'}
              </div>
            )}

            {!restrictedUnlocked ? (
              <button
                type="button"
                className="mb-nav-item"
                title={sidebarCollapsed ? 'Admin Access' : undefined}
                onClick={() => handleOpenRestrictedPrompt('load-workbooks')}
              >
                <span className="flex-shrink-0">
                  <Lock size={17} />
                </span>
                {!sidebarCollapsed && <span className="text-truncate">Admin Access</span>}
              </button>
            ) : (
              <>
                {RESTRICTED_NAV_GROUP.items.map((item) => {
                  const isActive = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`mb-nav-item ${isActive ? 'active' : ''}`}
                      title={sidebarCollapsed ? item.label : undefined}
                      onClick={() => {
                        setActiveModule(item.id);
                        setMobileMenuOpen(false);
                      }}
                    >
                      <span className="flex-shrink-0">{item.icon}</span>
                      {!sidebarCollapsed && <span className="text-truncate">{item.label}</span>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className="mb-nav-item"
                  title={sidebarCollapsed ? 'Lock Admin Menu' : undefined}
                  onClick={() => {
                    setRestrictedUnlocked(false);
                    setActiveModule((cur) => sanitizeActiveModule(cur, false));
                    setMobileMenuOpen(false);
                  }}
                >
                  <span className="flex-shrink-0">
                    <LockOpen size={17} />
                  </span>
                  {!sidebarCollapsed && <span className="text-truncate">Lock Admin Menu</span>}
                </button>
              </>
            )}
          </div>
        </nav>

        <div className="p-2 border-top border-secondary border-opacity-25">
          <div
            className={`px-2 py-2 mb-1 d-flex ${
              sidebarCollapsed ? 'flex-column align-items-center gap-1' : 'align-items-center justify-content-between'
            }`}
          >
            {!sidebarCollapsed && (
              <span
                className="text-uppercase fw-bold"
                style={{ fontSize: '0.66rem', letterSpacing: '0.05em', color: '#94a3b8' }}
              >
                Color Theme
              </span>
            )}
            <div className={`d-flex ${sidebarCollapsed ? 'flex-column' : ''} gap-2`} role="group" aria-label="Color theme">
              {(Object.keys(THEME_PALETTES) as ColorTheme[]).map((key) => {
                const theme = THEME_PALETTES[key];
                const isSelected = colorTheme === key;
                return (
                  <button
                    key={key}
                    type="button"
                    className={`mb-theme-dot ${isSelected ? 'active' : ''}`}
                    style={{ backgroundColor: theme.swatch }}
                    onClick={() => setColorTheme(key)}
                    title={theme.label}
                    aria-label={`Switch theme to ${theme.label}`}
                    aria-pressed={isSelected}
                  />
                );
              })}
            </div>
          </div>

          <button
            type="button"
            className="mb-nav-item"
            onClick={() => {
              setHelpOpen(true);
              setMobileMenuOpen(false);
            }}
          >
            <HelpCircle size={17} className="flex-shrink-0" />
            {!sidebarCollapsed && <span>Help &amp; Documentation</span>}
          </button>

          {!sidebarCollapsed ? (
            <div
              className="mt-2 px-2 py-2 rounded"
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.06)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                fontSize: '0.72rem',
                color: 'rgba(255, 255, 255, 0.85)',
              }}
            >
              <div className="text-truncate">
                <span style={{ color: 'rgba(255, 255, 255, 0.62)' }}>Developer: </span>
                <span className="fw-semibold text-white">{developerName}</span>
              </div>
              <div className="mt-1 d-flex align-items-center justify-content-between">
                <span style={{ color: 'rgba(255, 255, 255, 0.62)' }}>Version</span>
                <span className="font-mono-code fw-semibold text-white">{appsScriptVersion}</span>
              </div>
            </div>
          ) : (
            <div
              className="text-center mt-2 font-mono-code"
              style={{ fontSize: '0.65rem', color: 'rgba(255, 255, 255, 0.72)' }}
              title={`Developer: ${developerName} · Version: ${appsScriptVersion}`}
            >
              v{appsScriptVersion}
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="mb-main-column">
        {/* Top Navigation & Data Sync Bar */}
        <header className="mb-topbar px-3 py-2">
          <div className="d-flex flex-wrap align-items-center justify-content-between gap-2">
            <div className="d-flex align-items-center gap-2">
              <button
                type="button"
                className="btn btn-outline-secondary btn-sm d-lg-none"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
              >
                <Menu size={17} />
              </button>
              <div>
                <div className="fw-bold text-primary mb-heading" style={{ fontSize: '0.96rem' }}>
                  Magic Bus Budget Monitoring System
                </div>
                <nav aria-label="breadcrumb">
                  <ol className="breadcrumb mb-0" style={{ fontSize: '0.72rem' }}>
                    <li className="breadcrumb-item text-muted">Magic Bus India Foundation</li>
                    <li className="breadcrumb-item active fw-semibold text-dark" aria-current="page">
                      {activeNavLabel}
                    </li>
                  </ol>
                </nav>
              </div>
            </div>

            <div className="d-flex flex-wrap align-items-center gap-2">
              {!isOnline && (
                <span className="badge bg-warning text-dark d-inline-flex align-items-center gap-1 py-1 px-2">
                  <WifiOff size={13} />
                  <span>Offline (Cached Data)</span>
                </span>
              )}

              {canInstall && (
                <button
                  type="button"
                  className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                  onClick={triggerInstall}
                >
                  <Download size={14} />
                  <span className="d-none d-sm-inline">Install App</span>
                </button>
              )}

              {/* Public Refresh Data Button (No Google Sign-In Required) */}
              <button
                type="button"
                className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
                onClick={() => syncFromAppsScript({ isAuto: false, bypassCache: true })}
                disabled={isSyncing || loadingProgress.active}
                title="Refresh financial workbooks from Google Drive via public Apps Script gateway"
              >
                <RefreshCw size={14} className={isSyncing || loadingProgress.active ? 'spin' : ''} />
                <span>{isSyncing ? 'Refreshing...' : 'Refresh Data'}</span>
              </button>

              {restrictedUnlocked && (
                <button
                  type="button"
                  className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                  onClick={() => setActiveModule('load-workbooks')}
                  title="Inspect Apps Script sync status or load local Excel snapshots"
                >
                  <Cloud size={14} />
                  <span className="d-none d-md-inline">Sync Info</span>
                </button>
              )}

              {allParsedDataset.length > 0 && (
                <button
                  type="button"
                  className={`btn btn-sm ${
                    showingAllProjects ? 'btn-outline-warning text-dark' : 'btn-warning text-dark fw-semibold'
                  }`}
                  onClick={handleToggleProjectView}
                >
                  {showingAllProjects ? 'Show Listed Projects' : 'Show All Projects'}
                </button>
              )}
            </div>
          </div>

          {/* Compact Source Info Strip */}
          <div
            className="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-2 pt-1 border-top text-muted"
            style={{ fontSize: '0.73rem' }}
          >
            <div className="d-flex flex-wrap align-items-center gap-3">
              <span className="d-inline-flex align-items-center gap-1">
                <Cloud size={13} className="text-primary" />
                <strong>Source:</strong> {sourceInfo.sourceLabel}
              </span>
              <span>
                <strong>Status:</strong>{' '}
                <span className={sourceInfo.isError ? 'text-danger fw-semibold' : 'text-success fw-semibold'}>
                  {sourceInfo.connectionStatus}
                </span>
              </span>
              <span>
                <strong>Rows:</strong> <span className="tabular-nums">{rawDataset.length}</span>
              </span>
              <span>
                <strong>Listed Active IDs:</strong>{' '}
                <span className="tabular-nums">{activeProjectIds.length}</span>
              </span>
            </div>
            <div className="d-flex flex-wrap align-items-center gap-3">
              <span>
                <strong>Last Sync:</strong> {sourceInfo.lastRefresh}
              </span>
              <span className="d-none d-md-inline">Auto-sync: Live (1m)</span>
            </div>
          </div>

          {/* Hidden Local File Inputs (offline/preview fallback testing) */}
          <input
            ref={folderInputRef}
            type="file"
            className="d-none"
            webkitdirectory=""
            multiple
            onChange={(e) => handleLocalFilesSelected(e, true)}
          />
          <input
            ref={filesInputRef}
            type="file"
            className="d-none"
            accept=".xlsx,.xls,.xlsm"
            multiple
            onChange={(e) => handleLocalFilesSelected(e, false)}
          />
        </header>

        {/* Main Workspace */}
        <main className="mb-workspace">
          {lastSyncError && activeModule !== 'load-workbooks' && (
            <div
              className="alert alert-warning d-flex flex-wrap align-items-center justify-content-between gap-2 mb-3 py-2 px-3 small"
              role="alert"
            >
              <div className="d-flex align-items-center gap-2">
                <AlertTriangle size={16} className="flex-shrink-0 text-warning" />
                <span>
                  <strong>Data Sync Notice:</strong> {lastSyncError}
                </span>
              </div>
              <div className="d-flex align-items-center gap-2">
                {restrictedUnlocked && (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-dark py-0 px-2"
                    onClick={() => setActiveModule('load-workbooks')}
                  >
                    View Sync Details
                  </button>
                )}
                <button
                  type="button"
                  className="btn-close btn-sm"
                  aria-label="Dismiss notice"
                  onClick={() => setLastSyncError(null)}
                />
              </div>
            </div>
          )}

          {restrictedUnlocked && activeModule === 'load-workbooks' && (
            <div className="d-flex flex-column gap-3">
              <div className="mb-card p-4 bg-white">
                <div className="d-flex flex-wrap align-items-center justify-content-between gap-3">
                  <div>
                    <h5 className="fw-bold text-primary mb-1 mb-heading">
                      Data Sources &amp; Public Auto-Sync
                    </h5>
                    <p className="text-muted small mb-0">
                      Financial workbooks (<code>Funder List.xlsx</code> and <code>Budget Vs Actual*.xlsx</code>)
                      automatically load from Google Drive via the public Apps Script Web App gateway without visitor
                      sign-in, and check for Excel changes automatically every 1 minute.
                    </p>
                  </div>
                  <div className="d-flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm d-inline-flex align-items-center gap-1"
                      onClick={() => syncFromAppsScript({ isAuto: false, bypassCache: true })}
                      disabled={isSyncing || loadingProgress.active}
                    >
                      <RefreshCw size={14} className={isSyncing || loadingProgress.active ? 'spin' : ''} />
                      <span>{isSyncing ? 'Refreshing...' : 'Refresh Data Now'}</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
                      onClick={handleTestGateway}
                    >
                      <CheckCircle2 size={14} />
                      <span>Test Apps Script Gateway</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                      onClick={() => folderInputRef.current?.click()}
                    >
                      <FolderOpen size={14} />
                      <span>Select Local Folder</span>
                    </button>
                    <button
                      type="button"
                      className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1"
                      onClick={() => filesInputRef.current?.click()}
                    >
                      <Upload size={14} />
                      <span>Upload Excel Files</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="row g-3">
                <div className="col-12 col-md-6 col-lg-3">
                  <div className="mb-kpi-card">
                    <div className="mb-kpi-label">Active Data Source</div>
                    <div className="fw-bold mt-1 text-dark">{sourceInfo.sourceLabel}</div>
                    <div className="text-muted small text-truncate mt-1">{sourceInfo.folderName}</div>
                  </div>
                </div>
                <div className="col-12 col-md-6 col-lg-3">
                  <div className="mb-kpi-card">
                    <div className="mb-kpi-label">Sync Status</div>
                    <div
                      className={`fw-bold mt-1 ${
                        sourceInfo.isError ? 'text-danger' : 'text-success'
                      }`}
                    >
                      {sourceInfo.connectionStatus}
                    </div>
                    <div className="text-muted small mt-1">Last sync: {sourceInfo.lastRefresh}</div>
                  </div>
                </div>
                <div className="col-12 col-md-6 col-lg-3">
                  <div className="mb-kpi-card">
                    <div className="mb-kpi-label">Loaded Budget Rows</div>
                    <div className="mb-kpi-value tabular-nums mt-1 text-primary">
                      {rawDataset.length.toLocaleString('en-IN')}
                    </div>
                    <div className="text-muted small mt-1">
                      {monthColumns.length} reporting month(s) detected
                    </div>
                  </div>
                </div>
                <div className="col-12 col-md-6 col-lg-3">
                  <div className="mb-kpi-card">
                    <div className="mb-kpi-label">Auto-Refresh Schedule</div>
                    <div className="fw-bold mt-1 text-dark">Every 1 Minute (Live)</div>
                    <div className="text-muted small mt-1">Next check: {nextAutoSyncLabel}</div>
                  </div>
                </div>
              </div>

              {/* Apps Script Gateway Status & File Manifest */}
              <div className="mb-card p-4 bg-white">
                <h6 className="fw-bold text-dark mb-3 mb-heading">
                  Google Apps Script Gateway &amp; Excel Manifest
                </h6>

                {lastSyncError && (
                  <div className="alert alert-danger py-2 px-3 small mb-3" role="alert">
                    <strong>Sync Error:</strong> {lastSyncError}
                  </div>
                )}

                {gatewayHealth.checked && (
                  <div
                    className={`alert ${gatewayHealth.ok ? 'alert-success' : 'alert-warning'} py-2 px-3 small mb-3`}
                    role="status"
                  >
                    <strong>Gateway Test:</strong> {gatewayHealth.message}
                  </div>
                )}

                <div className="table-responsive mb-3">
                  <table className="table table-sm table-bordered align-middle mb-0 small">
                    <tbody>
                      <tr>
                        <th className="bg-light" style={{ width: '240px' }}>
                          Apps Script Web App URL
                        </th>
                        <td className="text-break">
                          <code className="user-select-all">{DEFAULT_APPS_SCRIPT_URL}</code>
                        </td>
                      </tr>
                      <tr>
                        <th className="bg-light">Google Drive Folder ID</th>
                        <td>
                          <code className="user-select-all">{DEFAULT_GDRIVE_FOLDER_ID}</code>
                        </td>
                      </tr>
                      <tr>
                        <th className="bg-light">Visitor Authentication</th>
                        <td>
                          <span className="text-success fw-semibold">
                            Public Read-Only (No Google Sign-In Required)
                          </span>
                        </td>
                      </tr>
                      <tr>
                        <th className="bg-light">IndexedDB Smart Caching</th>
                        <td>
                          Unchanged Excel files are loaded from browser cache; newly added, modified, and deleted
                          files are reconciled automatically via file IDs and modified timestamps.
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <h6 className="fw-bold text-dark mb-2 small text-uppercase">
                  Synced Google Drive Excel Workbooks ({driveManifest?.length || 0})
                </h6>
                <div className="mb-table-scroll" style={{ maxHeight: '260px' }}>
                  <table className="table table-sm mb-report-table">
                    <thead>
                      <tr>
                        <th>Filename</th>
                        <th>Drive File ID</th>
                        <th className="text-end">Size</th>
                        <th>Last Modified</th>
                      </tr>
                    </thead>
                    <tbody>
                      {!driveManifest || driveManifest.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="text-center text-muted py-3">
                            No Apps Script Drive manifest synced yet.
                          </td>
                        </tr>
                      ) : (
                        driveManifest.map((file) => (
                          <tr key={file.id}>
                            <td className="fw-semibold">{file.name}</td>
                            <td className="font-mono-code text-muted">{file.id}</td>
                            <td className="text-end tabular-nums">
                              {(Number(file.size || 0) / 1024).toFixed(1)} KB
                            </td>
                            <td className="text-muted">
                              {file.modifiedTime
                                ? new Date(file.modifiedTime).toLocaleString('en-IN')
                                : '—'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeModule === 'dashboard' && (
            <MainDashboard
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              filterState={dashboardFilters}
              onFilterChange={setDashboardFilters}
              onFilterReset={() => setDashboardFilters(createDefaultFilterState(monthColumns))}
              activeMonths={dashboardActiveMonths}
              processedRows={dashboardProcessedRows}
              aggregate={dashboardAggregate}
              showingAllProjects={showingAllProjects}
              colorTheme={colorTheme}
            />
          )}

          {activeModule === 'project-summary' && (
            <ProjectSummaryReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
            />
          )}

          {activeModule === 'project-status' && (
            <ProjectStatusReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
            />
          )}

          {activeModule === 'budget-analysis' && (
            <BudgetAnalysisReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
              heading="Budget Analysis & Line-Item Breakdown"
            />
          )}

          {activeModule === 'pip-statement' && (
            <PipStatementReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
            />
          )}

          {activeModule === 'broad-category' && (
            <BroadCategoryReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
            />
          )}

          {activeModule === 'monthly-trend' && (
            <MonthlySpendingTrendReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
              colorTheme={colorTheme}
            />
          )}

          {activeModule === 'management-report' && (
            <ManagementReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
            />
          )}

          {activeModule === 'budget-vs-actual' && (
            <BudgetVsActualReport
              dataset={rawDataset}
              monthColumns={monthColumns}
              budgetProjectDateMapping={budgetProjectDateMapping}
              funderProjectMapping={funderProjectMapping}
              onEmailExport={setEmailPayload}
            />
          )}

          {restrictedUnlocked && activeModule === 'data-sync' && (
            <AccessControlModule
              auditLogs={auditLogs}
              datasetRowCount={allParsedDataset.length}
              lastRefresh={sourceInfo.lastRefresh}
              onRestoreBackupPayload={async () => {
                await restoreFromIDB();
              }}
              onClearLocalCache={handleClearLocalCache}
              onNotify={addToast}
            />
          )}
        </main>

        {/* Footer */}
        <footer className="mb-app-footer px-4 py-3 border-top bg-white text-muted small d-flex flex-wrap justify-content-between align-items-center gap-2">
          <div>
            <strong>Magic Bus India Foundation</strong> · Budget Monitoring System · Developer:{' '}
            <strong className="text-dark">{developerName}</strong> · Version:{' '}
            <strong className="text-dark font-mono-code">{appsScriptVersion}</strong>
          </div>
          <div className="d-flex gap-3">
            <a href={`${import.meta.env.BASE_URL}privacy.html`} className="text-decoration-none text-secondary">
              Privacy Policy
            </a>
            <a href={`${import.meta.env.BASE_URL}terms.html`} className="text-decoration-none text-secondary">
              Terms of Service
            </a>
          </div>
        </footer>
      </div>

      {/* Budget AI Assistant Floating Drawer */}
      <AiAssistantDrawer
        allRows={allProcessedRows}
        dashboardRows={dashboardProcessedRows}
        monthColumns={monthColumns}
        dashboardActiveMonths={dashboardActiveMonths}
        showingAllProjects={showingAllProjects}
        activeLabel={activeNavLabel}
      />

      {/* Email Export Modal */}
      <EmailExportModal payload={emailPayload} onClose={() => setEmailPayload(null)} />

      {/* Help Modal */}
      <HelpModal
        open={helpOpen}
        onClose={() => setHelpOpen(false)}
        developerName={developerName}
        appVersion={appsScriptVersion}
      />

      {/* Password Unlock Modal for Hidden System/Sync Menus */}
      <RestrictedAccessModal
        open={passwordModalOpen}
        onClose={() => {
          setPasswordModalOpen(false);
          setPendingRestrictedTarget(null);
        }}
        onUnlocked={() => {
          setRestrictedUnlocked(true);
          setPasswordModalOpen(false);
          setActiveModule(pendingRestrictedTarget || 'load-workbooks');
          setPendingRestrictedTarget(null);
          appendLog('Admin', 'Restricted Menu Unlocked', 'Unlocked Data Sources & Sync and Snapshot Backup & Logs.');
          addToast('success', 'Access Granted', 'Admin sync & backup menus unlocked in the last sidebar menu.');
        }}
      />

      {/* iOS PWA Install Guide Modal */}
      {showIosGuide && (
        <div
          className="modal d-block"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1095 }}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg">
              <div className="modal-header py-2 px-3 bg-primary text-white">
                <h6 className="modal-title fw-bold mb-0">Install on iPhone / iPad</h6>
                <button
                  type="button"
                  className="btn btn-sm btn-link text-white p-0"
                  onClick={() => setShowIosGuide(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body p-3 small">
                <ol className="mb-0">
                  <li>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Tap <strong>Add</strong> to install Magic Bus Budget Monitoring System as an app.</li>
                </ol>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Upload / Sync Progress Modal */}
      {loadingProgress.active && (
        <div
          className="modal d-block"
          style={{ backgroundColor: 'rgba(15, 23, 42, 0.55)', zIndex: 1100 }}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-dialog modal-dialog-centered">
            <div className="modal-content border-0 shadow-lg p-3">
              <h6 className="fw-bold text-primary mb-2">{loadingProgress.title}</h6>
              <div className="progress mb-2" style={{ height: '18px' }}>
                <div
                  className="progress-bar progress-bar-striped progress-bar-animated fw-semibold"
                  style={{ width: `${loadingProgress.percent}%` }}
                >
                  {loadingProgress.percent}%
                </div>
              </div>
              <div className="small text-muted">{loadingProgress.status}</div>
            </div>
          </div>
        </div>
      )}

      {/* Toast Stack */}
      {toasts.length > 0 && (
        <div
          className="position-fixed p-3 d-flex flex-column gap-2"
          style={{ top: '68px', right: '14px', zIndex: 1110, maxWidth: '360px' }}
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={`alert alert-${t.variant} shadow-sm py-2 px-3 mb-0 d-flex justify-content-between align-items-start gap-2`}
              role="alert"
            >
              <div className="small">
                <div className="fw-bold">{t.title}</div>
                <div>{t.message}</div>
              </div>
              <button
                type="button"
                className="btn-close btn-sm"
                aria-label="Close"
                onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default App;
