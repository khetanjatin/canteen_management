'use client';

import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Download,
  Mail,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { z } from 'zod';
import { useAuth } from '@/components/auth/auth-provider';
import { Badge, StatusBadge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CopyableId, RelativeTimestamp, Switch } from '@/components/ui/controls';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { PaginationControls } from '@/components/ui/pagination-controls';
import { EmptyState, FormField, PageHeader, Stepper } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import type { BackupsDashboardPayload, ClearDataRequestView } from '@/lib/backups/server';
import { shiftIsoDateDays } from '@/lib/workspace/server-time';

function formatBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes)) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

interface RestoreDryRunResult {
  tables: string[];
  row_counts: Record<string, number>;
  confirmation_token: string;
  expires_at: string;
}

interface RestoreUploadPayload {
  fileName: string;
  backup_base64?: string;
  payload?: unknown;
}

interface PurgeDryRunResult {
  cutoff_date: string;
  preview: Record<string, number | string>;
  confirmation_token: string;
  expires_at: string;
}

export function BackupsPanel({ initialData }: { initialData: BackupsDashboardPayload }) {
  const { profile } = useAuth();
  const toast = useToast();

  const [data, setData] = useState<BackupsDashboardPayload>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [runningBackup, setRunningBackup] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const [recipients, setRecipients] = useState<string[]>(initialData.recipients);
  const [newRecipient, setNewRecipient] = useState('');
  const [savingRecipients, setSavingRecipients] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreStep, setRestoreStep] = useState<1 | 2 | 3>(1);
  const [restoreUpload, setRestoreUpload] = useState<RestoreUploadPayload | null>(null);
  const [restoreDryRun, setRestoreDryRun] = useState<RestoreDryRunResult | null>(null);
  const [restoreTokenInput, setRestoreTokenInput] = useState('');
  const [restoreBusy, setRestoreBusy] = useState(false);

  const [purgeCutoffDate, setPurgeCutoffDate] = useState(() =>
    shiftIsoDateDays(initialData.serverBusinessDate, -90),
  );
  const [purgeDryRun, setPurgeDryRun] = useState<PurgeDryRunResult | null>(null);
  const [purgeTokenInput, setPurgeTokenInput] = useState('');
  const [purgeDialogOpen, setPurgeDialogOpen] = useState(false);
  const [purgeBusy, setPurgeBusy] = useState(false);

  const [savingPolicy, setSavingPolicy] = useState(false);
  const [clearReason, setClearReason] = useState('');
  const [clearBusy, setClearBusy] = useState(false);
  const [clearTokenDialog, setClearTokenDialog] = useState<{
    request: ClearDataRequestView;
    token: string;
    expiresAt: string;
  } | null>(null);
  const [clearTokenInput, setClearTokenInput] = useState('');
  const [clearPhraseInput, setClearPhraseInput] = useState('');

  async function refreshDashboard(page = data.runsPagination.page) {
    setRefreshing(true);
    try {
      const response = await apiFetch(`/api/backups?page=${page}`);
      const payload = (await response.json().catch(() => ({}))) as BackupsDashboardPayload & {
        error?: string;
      };
      if (!response.ok) {
        toast.error('Failed to load backups dashboard', payload.error);
        return;
      }
      setData(payload);
      setRecipients(payload.recipients);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to refresh backup data.');
      }
    } finally {
      setRefreshing(false);
    }
  }

  async function handleRunNow() {
    setRunningBackup(true);
    try {
      const response = await apiFetch('/api/backups/run-now', { method: 'POST' });
      const payload = (await response.json().catch(() => ({}))) as {
        id?: string;
        size_bytes?: number;
        emailed?: boolean;
        error?: string;
      };

      if (!response.ok) {
        toast.error('Manual backup failed', payload.error ?? 'Worker rejected request.');
        await refreshDashboard(1);
        return;
      }

      toast.success(
        'Backup completed',
        `Archive ${formatBytes(payload.size_bytes ?? null)}${payload.emailed ? ' · Emailed recipients' : ''}`,
      );
      await refreshDashboard(1);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Backup failed', 'Unable to contact worker service.');
      }
    } finally {
      setRunningBackup(false);
    }
  }

  async function handleDownload(runId?: string) {
    const key = runId ?? 'latest';
    setDownloadingId(key);
    try {
      const url = runId
        ? `/api/backups/download?runId=${encodeURIComponent(runId)}`
        : '/api/backups/download';
      const response = await apiFetch(url);
      if (!response.ok) {
        const errPayload = (await response.json().catch(() => ({}))) as { error?: string };
        toast.error('Download failed', errPayload.error ?? 'Archive not available.');
        return;
      }

      const blob = await response.blob();
      const disposition = response.headers.get('content-disposition') ?? '';
      const filenameMatch = /filename="([^"]+)"/.exec(disposition);
      const filename = filenameMatch?.[1] ?? 'canteen-backup.zip';

      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(objectUrl);
      toast.success('Backup downloaded', filename);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Download failed', 'Network error.');
      }
    } finally {
      setDownloadingId(null);
    }
  }

  async function persistRecipients(nextRecipients: string[], successMessage: string) {
    const previous = recipients;
    setRecipients(nextRecipients);
    setSavingRecipients(true);
    try {
      const response = await apiFetch('/api/backups/recipients', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ backup_recipients: nextRecipients }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        backup_recipients?: string[];
        error?: string;
      };
      if (!response.ok) {
        setRecipients(previous);
        toast.error('Failed saving recipients', payload.error);
        return;
      }
      setRecipients(payload.backup_recipients ?? nextRecipients);
      toast.success(successMessage);
    } catch (err) {
      setRecipients(previous);
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Failed saving recipients', 'Network error.');
      }
    } finally {
      setSavingRecipients(false);
    }
  }

  function handleAddRecipient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const candidate = newRecipient.trim().toLowerCase();
    const valid = z.string().email().safeParse(candidate);
    if (!valid.success) {
      toast.error('Invalid email', 'Enter a valid email address.');
      return;
    }
    if (recipients.includes(candidate)) {
      toast.info('Already listed', `${candidate} is already in backup recipients.`);
      return;
    }
    setNewRecipient('');
    void persistRecipients([...recipients, candidate], `Added ${candidate}`);
  }

  function handleRemoveRecipient(email: string) {
    void persistRecipients(
      recipients.filter((r) => r !== email),
      `Removed ${email}`,
    );
  }

  async function handleSendTestEmail() {
    setSendingTestEmail(true);
    try {
      const response = await apiFetch('/api/settings/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        message_id?: string;
        error?: string;
      };
      if (!response.ok) {
        toast.error('Test email failed', payload.error);
        return;
      }
      toast.success(
        'Test email sent',
        payload.message_id ? `ID: ${payload.message_id}` : undefined,
      );
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Test email failed', 'Unable to reach worker.');
      }
    } finally {
      setSendingTestEmail(false);
    }
  }

  function resetRestoreWizard() {
    setRestoreStep(1);
    setRestoreUpload(null);
    setRestoreDryRun(null);
    setRestoreTokenInput('');
  }

  async function handleBackupFileSelected(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const text = await file.text();
        const jsonObj = JSON.parse(text) as unknown;
        setRestoreUpload({ fileName: file.name, payload: jsonObj });
      } else {
        const buf = await file.arrayBuffer();
        setRestoreUpload({ fileName: file.name, backup_base64: arrayBufferToBase64(buf) });
      }
      setRestoreDryRun(null);
      setRestoreTokenInput('');
      setRestoreStep(1);
    } catch {
      toast.error('Invalid file', 'Could not parse backup file.');
    }
  }

  async function handleRestoreDryRun() {
    if (!restoreUpload) return;
    setRestoreBusy(true);
    try {
      const response = await apiFetch('/api/backups/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          restoreUpload.backup_base64
            ? { backup_base64: restoreUpload.backup_base64 }
            : { payload: restoreUpload.payload },
        ),
      });
      const payload = (await response.json().catch(() => ({}))) as RestoreDryRunResult & {
        error?: string;
      };
      if (!response.ok || !payload.confirmation_token) {
        toast.error('Validation failed', payload.error ?? 'Backup payload is invalid.');
        return;
      }

      setRestoreDryRun(payload);
      setRestoreStep(2);
      toast.success('Backup validated', 'Review dry-run table counts and proceed to confirmation.');
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Validation failed', 'Network error.');
      }
    } finally {
      setRestoreBusy(false);
    }
  }

  async function handleExecuteRestore(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!restoreUpload || !restoreDryRun) return;

    if (restoreTokenInput.trim() !== restoreDryRun.confirmation_token) {
      toast.error(
        'Confirmation token mismatch',
        'Type the exact server-issued confirmation token shown in Step 2.',
      );
      return;
    }

    setRestoreBusy(true);
    try {
      const response = await apiFetch('/api/backups/restore', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(restoreUpload.backup_base64
            ? { backup_base64: restoreUpload.backup_base64 }
            : { payload: restoreUpload.payload }),
          confirmation_token: restoreTokenInput.trim(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Restore failed', payload.error);
        return;
      }

      toast.success('Backup restored', 'Snapshot applied inside a single database transaction.');
      setRestoreOpen(false);
      resetRestoreWizard();
      await refreshDashboard(1);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Restore failed', 'Network error.');
      }
    } finally {
      setRestoreBusy(false);
    }
  }

  async function handlePurgeDryRun() {
    setPurgeBusy(true);
    try {
      const response = await apiFetch('/api/backups/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cutoff_date: purgeCutoffDate }),
      });
      const payload = (await response.json().catch(() => ({}))) as PurgeDryRunResult & {
        error?: string;
      };
      if (!response.ok || !payload.confirmation_token) {
        toast.error('Purge preview failed', payload.error);
        return;
      }

      setPurgeDryRun({
        cutoff_date: purgeCutoffDate,
        preview: payload.preview,
        confirmation_token: payload.confirmation_token,
        expires_at: payload.expires_at,
      });
      setPurgeTokenInput('');
      setPurgeDialogOpen(true);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Purge preview failed', 'Network error.');
      }
    } finally {
      setPurgeBusy(false);
    }
  }

  async function handleExecutePurge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!purgeDryRun) return;
    if (purgeTokenInput.trim() !== purgeDryRun.confirmation_token) {
      toast.error('Token mismatch', 'Enter the exact server-issued purge confirmation token.');
      return;
    }

    setPurgeBusy(true);
    try {
      const response = await apiFetch('/api/backups/purge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cutoff_date: purgeDryRun.cutoff_date,
          confirmation_token: purgeTokenInput.trim(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Purge failed', payload.error);
        return;
      }

      toast.success('Old data purged', `Cutoff before ${purgeDryRun.cutoff_date}`);
      setPurgeDialogOpen(false);
      setPurgeDryRun(null);
      await refreshDashboard(1);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Purge failed', 'Network error.');
      }
    } finally {
      setPurgeBusy(false);
    }
  }

  async function handleToggleRequireSecondAdmin(nextValue: boolean) {
    const prevValue = data.requireSecondSuperAdminForClear;
    setData((prev) => ({ ...prev, requireSecondSuperAdminForClear: nextValue }));
    setSavingPolicy(true);

    try {
      const response = await apiFetch('/api/backups/recipients', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ require_second_super_admin_for_clear: nextValue }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setData((prev) => ({ ...prev, requireSecondSuperAdminForClear: prevValue }));
        toast.error('Could not update approval setting', payload.error);
        return;
      }
      toast.success(
        nextValue
          ? 'Second super_admin approval required'
          : 'Single super_admin token mode enabled',
      );
    } catch (err) {
      setData((prev) => ({ ...prev, requireSecondSuperAdminForClear: prevValue }));
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Update failed', 'Network error.');
      }
    } finally {
      setSavingPolicy(false);
    }
  }

  async function handleInitiateClearRequest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setClearBusy(true);
    try {
      const response = await apiFetch('/api/backups/clear-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'request', reason: clearReason }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        request?: ClearDataRequestView;
        confirmation_token?: string;
        token_expires_at?: string;
        error?: string;
      };
      if (!response.ok || !payload.request) {
        toast.error('Failed creating clear request', payload.error);
        return;
      }

      setClearReason('');
      await refreshDashboard();

      if (payload.confirmation_token && payload.token_expires_at) {
        setClearTokenInput('');
        setClearPhraseInput('');
        setClearTokenDialog({
          request: payload.request,
          token: payload.confirmation_token,
          expiresAt: payload.token_expires_at,
        });
      } else {
        toast.info(
          'Awaiting second super_admin approval',
          'Another super_admin must approve this request before execution.',
        );
      }
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Request failed', 'Network error.');
      }
    } finally {
      setClearBusy(false);
    }
  }

  async function handleApproveClearRequest(requestId: string) {
    setClearBusy(true);
    try {
      const response = await apiFetch('/api/backups/clear-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'approve', request_id: requestId }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Approval failed', payload.error);
        return;
      }
      toast.success('Request approved', 'Now issue a confirmation token to execute.');
      await refreshDashboard();
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Approval failed', 'Network error.');
      }
    } finally {
      setClearBusy(false);
    }
  }

  async function handleIssueClearToken(reqItem: ClearDataRequestView) {
    setClearBusy(true);
    try {
      const response = await apiFetch('/api/backups/clear-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'issue_token', request_id: reqItem.id }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        confirmation_token?: string;
        token_expires_at?: string;
        error?: string;
      };
      if (!response.ok || !payload.confirmation_token || !payload.token_expires_at) {
        toast.error('Could not issue token', payload.error);
        return;
      }

      setClearTokenInput('');
      setClearPhraseInput('');
      setClearTokenDialog({
        request: reqItem,
        token: payload.confirmation_token,
        expiresAt: payload.token_expires_at,
      });
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Could not issue token', 'Network error.');
      }
    } finally {
      setClearBusy(false);
    }
  }

  async function handleExecuteClearAll(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!clearTokenDialog) return;

    if (clearPhraseInput.trim() !== 'CLEAR ALL DATA') {
      toast.error('Phrase mismatch', 'Type CLEAR ALL DATA exactly to confirm.');
      return;
    }
    if (clearTokenInput.trim() !== clearTokenDialog.token) {
      toast.error('Token mismatch', 'Enter the exact server-issued confirmation token.');
      return;
    }

    setClearBusy(true);
    try {
      const response = await apiFetch('/api/backups/clear-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'execute',
          request_id: clearTokenDialog.request.id,
          confirmation_token: clearTokenInput.trim(),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        toast.error('Clear-all execution failed', payload.error);
        return;
      }

      toast.success('Operational data cleared', 'Audit entry recorded in audit_log.');
      setClearTokenDialog(null);
      await refreshDashboard(1);
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Clear-all failed', 'Network error.');
      }
    } finally {
      setClearBusy(false);
    }
  }

  const totalCollectionRows = data.collectionStats.reduce(
    (acc, item) => acc + Number(item.row_count || 0),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Backups & Data Operations"
        description={`Scheduled backups (${data.backupEnabled ? `daily at ${data.backupTime}` : 'paused'}, retain ${data.backupRetentionDays}d), 3-step transactional restore, purge, and table stats.`}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              disabled={refreshing}
              onClick={() => void refreshDashboard()}
            >
              <RefreshCw
                className={`size-4 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={!data.latestSuccessfulRun || downloadingId !== null}
              onClick={() => void handleDownload()}
            >
              <Download className="size-4" aria-hidden="true" />
              <span>{downloadingId === 'latest' ? 'Downloading...' : 'Download latest'}</span>
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                resetRestoreWizard();
                setRestoreOpen(true);
              }}
            >
              <Upload className="size-4" aria-hidden="true" />
              <span>Restore Snapshot</span>
            </Button>
            <Button type="button" loading={runningBackup} onClick={() => void handleRunNow()}>
              <Play className="size-4" aria-hidden="true" />
              <span>{runningBackup ? 'Running backup...' : 'Run now'}</span>
            </Button>
          </>
        }
      />

      {/* Timeline of Backup Runs */}
      <Card>
        <CardHeader>
          <CardTitle>Backup Run Timeline</CardTitle>
          <CardDescription>
            Recorded runs from <code>backup_runs</code> stored privately in local backup storage.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {data.runs.length === 0 ? (
            <EmptyState
              icon={<Database className="size-5" />}
              title="No backup runs yet"
              description='Click "Run now" to create your first zip archive snapshot.'
              action={
                <Button size="sm" onClick={() => void handleRunNow()}>
                  <Play className="size-3.5" />
                  <span>Run now</span>
                </Button>
              }
            />
          ) : (
            <ol className="relative space-y-3 border-l border-hairline pl-5">
              {data.runs.map((run) => {
                const statusKey =
                  run.status === 'success'
                    ? 'success'
                    : run.status === 'failed'
                      ? 'failed'
                      : 'running';
                const dotColor =
                  run.status === 'success'
                    ? 'bg-status-success-solid'
                    : run.status === 'failed'
                      ? 'bg-status-danger-solid'
                      : 'bg-status-info-solid';

                return (
                  <li
                    key={run.id}
                    className="relative rounded-ds-md border border-hairline bg-canvas p-3.5"
                  >
                    <span
                      className={`absolute top-5 -left-[25px] size-2.5 rounded-ds-full ring-4 ring-canvas ${dotColor}`}
                      aria-hidden="true"
                    />
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={statusKey} />
                          <Badge variant="outline">{run.trigger}</Badge>
                          <span className="text-small font-medium tabular-nums text-ink-primary">
                            {formatBytes(run.size_bytes)}
                          </span>
                          <span className="text-caption text-ink-muted">
                            by {run.triggered_by_label}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-caption text-ink-muted">
                          <RelativeTimestamp iso={run.started_at} timezone={data.timezone} />
                          {run.error ? (
                            <span className="text-status-danger-text">{run.error}</span>
                          ) : run.storage_path ? (
                            <span className="truncate font-mono">{run.storage_path}</span>
                          ) : null}
                        </div>
                      </div>

                      {run.status === 'success' && run.storage_path ? (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={downloadingId !== null}
                          onClick={() => void handleDownload(run.id)}
                        >
                          <Download className="size-3.5" aria-hidden="true" />
                          <span>{downloadingId === run.id ? 'Downloading...' : 'ZIP'}</span>
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}

          <PaginationControls
            pagination={data.runsPagination}
            loading={refreshing}
            onPageChange={(nextPage) => void refreshDashboard(nextPage)}
          />
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Email Recipients Management */}
        <Card>
          <CardHeader>
            <CardTitle>Backup Email Recipients</CardTitle>
            <CardDescription>
              Manage recipients who receive backup ZIP archives and failure alerts.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleAddRecipient} className="flex gap-2">
              <Input
                type="email"
                placeholder="ops@glacanteen.edu"
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                disabled={savingRecipients}
              />
              <Button type="submit" loading={savingRecipients}>
                <Plus className="size-4" aria-hidden="true" />
                <span>Add</span>
              </Button>
            </form>

            {recipients.length === 0 ? (
              <p className="rounded-ds-md border border-hairline py-6 text-center text-small text-ink-muted">
                No email recipients configured yet.
              </p>
            ) : (
              <ul className="divide-y divide-hairline rounded-ds-md border border-hairline">
                {recipients.map((email) => (
                  <li
                    key={email}
                    className="flex items-center justify-between px-3 py-2 text-small"
                  >
                    <span className="font-mono text-ink-primary">{email}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={savingRecipients}
                      onClick={() => handleRemoveRecipient(email)}
                    >
                      <Trash2 className="size-3.5 text-status-danger-text" aria-hidden="true" />
                      <span>Remove</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex justify-end border-t border-hairline pt-3">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={sendingTestEmail}
                disabled={recipients.length === 0}
                onClick={() => void handleSendTestEmail()}
              >
                <Mail className="size-4" aria-hidden="true" />
                <span>{sendingTestEmail ? 'Sending...' : 'Send test email to recipients'}</span>
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Purge Old Data */}
        <Card>
          <CardHeader>
            <CardTitle>Purge Old Data</CardTitle>
            <CardDescription>
              Remove historical stock movements/history, resolved alerts, audit logs, and backup run
              records strictly before the chosen cutoff business date.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <FormField
              label="Cutoff Business Date (delete records < date)"
              htmlFor="purge_cutoff_date"
              hint={`Server business date today: ${data.serverBusinessDate}. Execution requires a server-issued one-time token.`}
            >
              <div className="flex gap-2">
                <DatePicker
                  id="purge_cutoff_date"
                  value={purgeCutoffDate}
                  max={data.serverBusinessDate}
                  onChange={setPurgeCutoffDate}
                />
                <Button
                  type="button"
                  variant="danger"
                  loading={purgeBusy}
                  onClick={() => void handlePurgeDryRun()}
                >
                  <span>{purgeBusy ? 'Previewing...' : 'Preview Dry Run'}</span>
                </Button>
              </div>
            </FormField>
          </CardContent>
        </Card>
      </div>

      {/* Collection Stats */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Database className="size-4 text-ink-muted" aria-hidden="true" />
              <CardTitle>Collection Statistics</CardTitle>
            </div>
            <Badge variant="secondary" className="tabular-nums">
              {totalCollectionRows.toLocaleString()} total rows
            </Badge>
          </div>
          <CardDescription>
            Live row counts across all {data.collectionStats.length} database tables.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5">
            {data.collectionStats.map((stat) => (
              <div
                key={stat.table_name}
                className="flex items-center justify-between rounded-ds border border-hairline bg-surface px-3 py-2 text-caption"
              >
                <span className="truncate font-mono text-ink-secondary">{stat.table_name}</span>
                <span className="font-mono font-semibold tabular-nums text-ink-primary">
                  {stat.row_count}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card className="border-status-danger-soft">
        <CardHeader>
          <div className="flex items-center gap-2 text-status-danger-text">
            <ShieldAlert className="size-5" aria-hidden="true" />
            <CardTitle>Danger Zone: Clear All Operational Data</CardTitle>
          </div>
          <CardDescription>
            Deletes operational records while keeping user accounts, canteens, catalog, and settings
            intact. Protected by one-time token confirmation and configurable second super admin
            approval.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center justify-between gap-3 rounded-ds-md border border-hairline px-3.5 py-3">
            <div>
              <p className="text-body font-medium text-ink-primary">
                Require Second Super Admin Approval
              </p>
              <p className="text-caption text-ink-muted">
                Another distinct <code>super_admin</code> must approve a wipe request before any
                confirmation token can be issued.
              </p>
            </div>
            <Switch
              id="toggle_second_super_admin"
              disabled={savingPolicy}
              checked={data.requireSecondSuperAdminForClear}
              onCheckedChange={(checked) => void handleToggleRequireSecondAdmin(checked)}
              aria-label="Require Second Super Admin Approval"
            />
          </div>

          <form onSubmit={handleInitiateClearRequest} className="flex flex-col gap-3 sm:flex-row">
            <Input
              placeholder="Reason for clearing operational data (e.g. Pre-go-live reset)..."
              value={clearReason}
              onChange={(e) => setClearReason(e.target.value)}
              minLength={3}
              required
            />
            <Button type="submit" variant="danger" loading={clearBusy}>
              <AlertTriangle className="size-4" aria-hidden="true" />
              <span>
                {data.requireSecondSuperAdminForClear
                  ? 'Request Clear-All Approval'
                  : 'Start Token-Gated Clear'}
              </span>
            </Button>
          </form>

          {data.clearRequests.length > 0 ? (
            <div className="overflow-x-auto rounded-ds-md border border-hairline">
              <table className="w-full text-left text-small">
                <thead className="bg-surface border-b border-hairline text-caption uppercase text-ink-secondary">
                  <tr>
                    <th className="px-3 py-2 font-medium">Created</th>
                    <th className="px-3 py-2 font-medium">Requested By</th>
                    <th className="px-3 py-2 font-medium">Approved By</th>
                    <th className="px-3 py-2 font-medium">Reason</th>
                    <th className="px-3 py-2 font-medium">Status</th>
                    <th className="px-3 py-2 text-right font-medium">Workflow Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {data.clearRequests.map((reqItem) => {
                    const canApprove =
                      reqItem.status === 'pending_approval' && reqItem.requested_by !== profile.id;
                    const canIssueToken =
                      reqItem.status === 'approved' &&
                      (!reqItem.require_second_admin ||
                        (Boolean(reqItem.approved_by) &&
                          reqItem.approved_by !== reqItem.requested_by));

                    return (
                      <tr key={reqItem.id}>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          <RelativeTimestamp iso={reqItem.created_at} timezone={data.timezone} />
                        </td>
                        <td className="px-3 py-2.5 text-ink-primary">
                          {reqItem.requested_by_label}
                        </td>
                        <td className="px-3 py-2.5 text-ink-secondary">
                          {reqItem.approved_by_label ?? 'Pending'}
                        </td>
                        <td className="px-3 py-2.5 text-ink-primary">{reqItem.reason}</td>
                        <td className="px-3 py-2.5">
                          <StatusBadge
                            status={
                              reqItem.status === 'executed'
                                ? 'success'
                                : reqItem.status === 'pending_approval'
                                  ? 'pending'
                                  : 'critical'
                            }
                            label={reqItem.status}
                          />
                        </td>
                        <td className="px-3 py-2.5 text-right">
                          {canApprove ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="secondary"
                              disabled={clearBusy}
                              onClick={() => void handleApproveClearRequest(reqItem.id)}
                            >
                              <CheckCircle2 className="size-3.5" aria-hidden="true" />
                              <span>Approve as 2nd Admin</span>
                            </Button>
                          ) : reqItem.status === 'pending_approval' ? (
                            <span className="text-caption text-ink-muted">
                              Waiting for another super_admin
                            </span>
                          ) : canIssueToken ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="danger"
                              disabled={clearBusy}
                              onClick={() => void handleIssueClearToken(reqItem)}
                            >
                              <span>Confirm &amp; Execute</span>
                            </Button>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* 3-Step Restore Dialog */}
      <Dialog
        open={restoreOpen}
        onOpenChange={(open) => {
          setRestoreOpen(open);
          if (!open) resetRestoreWizard();
        }}
      >
        <DialogContent className="max-w-xl" onClose={() => setRestoreOpen(false)}>
          <DialogHeader>
            <DialogTitle>Restore Backup Snapshot</DialogTitle>
            <DialogDescription>
              Follow the 3-step validated workflow before mutating database tables.
            </DialogDescription>
            <div className="pt-2">
              <Stepper
                currentStepIndex={restoreStep - 1}
                steps={[
                  { id: 'upload', label: 'Upload Archive' },
                  { id: 'dryrun', label: 'Dry-Run Preview' },
                  { id: 'confirm', label: 'Token Confirmation' },
                ]}
              />
            </div>
          </DialogHeader>

          {restoreStep === 1 ? (
            <>
              <DialogBody>
                <FormField label="Backup Archive (.zip or .json)" htmlFor="restore_file_input">
                  <Input
                    id="restore_file_input"
                    type="file"
                    accept=".zip,.json,application/zip,application/json"
                    onChange={(e) => void handleBackupFileSelected(e)}
                  />
                </FormField>
                {restoreUpload ? (
                  <p className="text-small text-status-success-text">
                    Loaded file: <strong>{restoreUpload.fileName}</strong>
                  </p>
                ) : null}
              </DialogBody>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setRestoreOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  disabled={!restoreUpload}
                  loading={restoreBusy}
                  onClick={() => void handleRestoreDryRun()}
                >
                  {restoreBusy ? 'Validating...' : 'Validate & Run Dry-Run'}
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {restoreStep === 2 && restoreDryRun ? (
            <>
              <DialogBody>
                <div className="rounded-ds-md border border-hairline p-3 text-caption">
                  <p className="mb-2 font-semibold uppercase text-ink-secondary">
                    Dry-Run Table Counts
                  </p>
                  <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto">
                    {restoreDryRun.tables.map((table) => (
                      <div
                        key={table}
                        className="flex justify-between border-b border-hairline py-1 pr-2"
                      >
                        <span className="font-mono text-ink-secondary">{table}</span>
                        <span className="font-mono font-semibold tabular-nums text-ink-primary">
                          {restoreDryRun.row_counts[table] ?? 0}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-surface space-y-1.5 rounded-ds-md border border-hairline p-3 text-caption">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Server Confirmation Token</span>
                    <RelativeTimestamp iso={restoreDryRun.expires_at} timezone={data.timezone} />
                  </div>
                  <CopyableId value={restoreDryRun.confirmation_token} />
                </div>
              </DialogBody>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setRestoreStep(1)}>
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Back</span>
                </Button>
                <Button type="button" onClick={() => setRestoreStep(3)}>
                  Continue to Confirmation
                </Button>
              </DialogFooter>
            </>
          ) : null}

          {restoreStep === 3 && restoreDryRun ? (
            <form onSubmit={handleExecuteRestore}>
              <DialogBody>
                <div className="bg-surface space-y-1.5 rounded-ds-md border border-hairline p-3 text-caption">
                  <p className="text-ink-secondary">Server-issued confirmation token:</p>
                  <CopyableId value={restoreDryRun.confirmation_token} />
                </div>
                <FormField label="Type Confirmation Token" htmlFor="restore_confirm_token" required>
                  <Input
                    id="restore_confirm_token"
                    placeholder="Paste or type exact confirmation token"
                    value={restoreTokenInput}
                    onChange={(e) => setRestoreTokenInput(e.target.value)}
                    required
                  />
                </FormField>
              </DialogBody>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setRestoreStep(2)}>
                  Back
                </Button>
                <Button type="submit" variant="danger" loading={restoreBusy}>
                  {restoreBusy ? 'Restoring...' : 'Execute Restore'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Purge Confirmation Dialog */}
      <Dialog open={purgeDialogOpen} onOpenChange={setPurgeDialogOpen}>
        <DialogContent onClose={() => setPurgeDialogOpen(false)}>
          <DialogHeader>
            <DialogTitle>Confirm Purge Before {purgeDryRun?.cutoff_date}</DialogTitle>
            <DialogDescription>
              Review the dry-run deletion counts and enter the server-issued confirmation token.
            </DialogDescription>
          </DialogHeader>
          {purgeDryRun ? (
            <form onSubmit={handleExecutePurge}>
              <DialogBody>
                <div className="rounded-ds-md border border-hairline p-3 text-caption">
                  <div className="grid grid-cols-2 gap-1.5">
                    {Object.entries(purgeDryRun.preview).map(([k, v]) => (
                      <div
                        key={k}
                        className="flex justify-between border-b border-hairline py-1 pr-2"
                      >
                        <span className="font-mono text-ink-secondary">{k}</span>
                        <span className="font-mono font-semibold tabular-nums text-ink-primary">
                          {String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-surface space-y-1.5 rounded-ds-md border border-hairline p-3 text-caption">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Server Confirmation Token</span>
                    <RelativeTimestamp iso={purgeDryRun.expires_at} timezone={data.timezone} />
                  </div>
                  <CopyableId value={purgeDryRun.confirmation_token} />
                </div>
                <FormField label="Type Confirmation Token" htmlFor="purge_confirm_token" required>
                  <Input
                    id="purge_confirm_token"
                    value={purgeTokenInput}
                    onChange={(e) => setPurgeTokenInput(e.target.value)}
                    required
                  />
                </FormField>
              </DialogBody>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setPurgeDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger" loading={purgeBusy}>
                  {purgeBusy ? 'Purging...' : 'Confirm & Purge'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Clear All Data Final Token Dialog */}
      <Dialog
        open={Boolean(clearTokenDialog)}
        onOpenChange={(open) => !open && setClearTokenDialog(null)}
      >
        <DialogContent className="max-w-xl" onClose={() => setClearTokenDialog(null)}>
          <DialogHeader>
            <DialogTitle>Confirm Clear All Operational Data</DialogTitle>
            <DialogDescription>
              Dry-run impact preview and server-issued one-time token verification.
            </DialogDescription>
          </DialogHeader>
          {clearTokenDialog ? (
            <form onSubmit={handleExecuteClearAll}>
              <DialogBody>
                <div className="rounded-ds-md border border-hairline p-3 text-caption">
                  <p className="mb-1.5 font-semibold uppercase text-ink-secondary">
                    Dry-Run Rows to Delete
                  </p>
                  <div className="grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto">
                    {Object.entries(
                      (clearTokenDialog.request.dry_run_counts ?? {}) as Record<string, unknown>,
                    ).map(([tbl, cnt]) => (
                      <div
                        key={tbl}
                        className="flex justify-between border-b border-hairline py-1 pr-2"
                      >
                        <span className="font-mono text-ink-secondary">{tbl}</span>
                        <span className="font-mono font-semibold tabular-nums text-ink-primary">
                          {String(cnt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-surface space-y-1.5 rounded-ds-md border border-hairline p-3 text-caption">
                  <div className="flex items-center justify-between">
                    <span className="text-ink-secondary">Server Confirmation Token</span>
                    <RelativeTimestamp iso={clearTokenDialog.expiresAt} timezone={data.timezone} />
                  </div>
                  <CopyableId value={clearTokenDialog.token} />
                </div>
                <FormField label='Type "CLEAR ALL DATA"' htmlFor="clear_phrase_input" required>
                  <Input
                    id="clear_phrase_input"
                    placeholder="CLEAR ALL DATA"
                    value={clearPhraseInput}
                    onChange={(e) => setClearPhraseInput(e.target.value)}
                    required
                  />
                </FormField>
                <FormField label="Type Confirmation Token" htmlFor="clear_token_input" required>
                  <Input
                    id="clear_token_input"
                    placeholder="Paste exact server-issued confirmation token"
                    value={clearTokenInput}
                    onChange={(e) => setClearTokenInput(e.target.value)}
                    required
                  />
                </FormField>
              </DialogBody>
              <DialogFooter>
                <Button type="button" variant="secondary" onClick={() => setClearTokenDialog(null)}>
                  Cancel
                </Button>
                <Button type="submit" variant="danger" loading={clearBusy}>
                  {clearBusy ? 'Clearing...' : 'Execute Clear All Data'}
                </Button>
              </DialogFooter>
            </form>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
