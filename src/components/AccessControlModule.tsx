import React from 'react';
import { Database, Download, Trash2, Upload } from 'lucide-react';
import type { AuditLogEntry } from '../types/budget';
import { clearDatasetFromIDB, loadDatasetFromIDB, saveDatasetToIDB } from '../utils/indexedDb';

interface DataBackupModuleProps {
  auditLogs: AuditLogEntry[];
  datasetRowCount: number;
  lastRefresh: string;
  onRestoreBackupPayload: () => Promise<void>;
  onClearLocalCache: () => Promise<void>;
  onNotify: (variant: 'success' | 'danger' | 'info', title: string, message: string) => void;
}

export const AccessControlModule: React.FC<DataBackupModuleProps> = ({
  auditLogs,
  datasetRowCount,
  lastRefresh,
  onRestoreBackupPayload,
  onClearLocalCache,
  onNotify,
}) => {
  const handleExportBackup = async () => {
    const payload = await loadDatasetFromIDB();
    if (!payload) {
      onNotify('info', 'No Cached Data', 'Load or sync financial data before exporting a snapshot.');
      return;
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `MagicBus_Budget_Snapshot_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 500);
    onNotify('success', 'Snapshot Exported', 'Cached financial snapshot saved as a local JSON file.');
  };

  const handleImportBackup = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!parsed || !Array.isArray(parsed.allParsedDataset)) {
        throw new Error('Invalid Magic Bus snapshot file format.');
      }
      await saveDatasetToIDB(parsed);
      await onRestoreBackupPayload();
      onNotify('success', 'Snapshot Restored', 'Local browser view restored from snapshot JSON.');
    } catch (err) {
      onNotify('danger', 'Restore Failed', (err as Error).message || 'Could not restore snapshot.');
    } finally {
      e.target.value = '';
    }
  };

  const handleResetCache = async () => {
    await clearDatasetFromIDB();
    await onClearLocalCache();
    onNotify('info', 'Browser Cache Cleared', 'Local IndexedDB dataset cache cleared. Click Refresh Data to re-sync.');
  };

  return (
    <div className="d-flex flex-column gap-3">
      <div className="mb-card p-3 bg-white">
        <div className="d-flex flex-wrap justify-content-between align-items-center gap-3">
          <div>
            <h5 className="fw-bold mb-1 d-flex align-items-center gap-2 text-primary mb-heading">
              <Database size={19} />
              <span>Browser Cache &amp; Local Snapshot Backup</span>
            </h5>
            <div className="text-muted small">
              Public read-only view · {datasetRowCount.toLocaleString('en-IN')} cached row(s) · Last sync:{' '}
              <strong>{lastRefresh}</strong>
            </div>
          </div>

          <div className="d-flex flex-wrap gap-2">
            <button
              type="button"
              className="btn btn-outline-primary btn-sm d-inline-flex align-items-center gap-1"
              onClick={handleExportBackup}
            >
              <Download size={14} />
              <span>Export Snapshot JSON</span>
            </button>
            <label className="btn btn-outline-secondary btn-sm d-inline-flex align-items-center gap-1 mb-0">
              <Upload size={14} />
              <span>Load Snapshot JSON</span>
              <input
                type="file"
                accept="application/json"
                className="d-none"
                onChange={handleImportBackup}
              />
            </label>
            <button
              type="button"
              className="btn btn-outline-danger btn-sm d-inline-flex align-items-center gap-1"
              onClick={handleResetCache}
            >
              <Trash2 size={14} />
              <span>Clear Browser Cache</span>
            </button>
          </div>
        </div>
      </div>

      {/* Session Sync & Activity Log */}
      <div className="mb-card p-3 bg-white">
        <h6 className="fw-bold mb-2 mb-heading">Session Sync &amp; Activity Log</h6>
        <div className="mb-table-scroll" style={{ maxHeight: '340px' }}>
          <table className="table table-sm mb-report-table">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Source</th>
                <th>Event</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {auditLogs.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-center text-muted py-3">
                    No sync events recorded in this session yet.
                  </td>
                </tr>
              ) : (
                auditLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="font-mono-code text-muted">{log.timestamp}</td>
                    <td className="fw-semibold">{log.actor}</td>
                    <td>{log.action}</td>
                    <td className="text-muted">{log.detail}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
