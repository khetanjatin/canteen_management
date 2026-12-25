'use client';

import { useMemo, useState, type FormEvent } from 'react';
import { History, Mail, Settings, ShieldAlert } from 'lucide-react';
import {
  StickyUnsavedBar,
  useUnsavedChangesGuard,
} from '@/components/patterns/unsaved-changes-guard';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox, RelativeTimestamp, Switch } from '@/components/ui/controls';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { PageHeader, SettingRow } from '@/components/ui/states';
import { useToast } from '@/components/ui/toast';
import { apiFetch, UnauthorizedError } from '@/lib/api-client';
import {
  SETTINGS_GROUPS,
  toSettingsDraft,
  validateSettingsDraft,
  type SettingsDraftState,
} from '@/lib/settings/groups';
import type { SettingsPayload } from '@/lib/settings/server';
import { cn } from '@/lib/utils';

type SettingsSectionId =
  'time' | 'locking' | 'thresholds' | 'attendance_payroll' | 'backups' | 'mobile' | 'audit';

const SECTION_NAV: readonly { id: SettingsSectionId; label: string }[] = [
  { id: 'time', label: 'Time & Business Day' },
  { id: 'locking', label: 'Locking' },
  { id: 'thresholds', label: 'Thresholds' },
  { id: 'attendance_payroll', label: 'Attendance & Payroll' },
  { id: 'backups', label: 'Backups & SMTP' },
  { id: 'mobile', label: 'Mobile App' },
  { id: 'audit', label: 'Change Audit' },
];

export function SettingsPanel({ initialData }: { initialData: SettingsPayload }) {
  const toast = useToast();
  const [savedSnapshot, setSavedSnapshot] = useState<SettingsPayload>(initialData);
  const [draft, setDraft] = useState<SettingsDraftState>(() =>
    toSettingsDraft(initialData.settings),
  );
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('time');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [testRecipient, setTestRecipient] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);

  const baselineDraft = useMemo(
    () => toSettingsDraft(savedSnapshot.settings),
    [savedSnapshot.settings],
  );
  const isDirty = useMemo(
    () => JSON.stringify(draft) !== JSON.stringify(baselineDraft),
    [draft, baselineDraft],
  );

  useUnsavedChangesGuard(isDirty);

  function updateField<K extends keyof SettingsDraftState>(key: K, value: SettingsDraftState[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (fieldErrors[key as string]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key as string];
        return next;
      });
    }
  }

  function handleReset() {
    setDraft(toSettingsDraft(savedSnapshot.settings));
    setFieldErrors({});
    setSaveError(null);
  }

  async function saveSettings() {
    setSaveError(null);
    const validated = validateSettingsDraft(draft);
    if (!validated.ok) {
      setFieldErrors(validated.fieldErrors);
      setSaveError(validated.summary);
      toast.error('Fix validation errors', validated.summary);
      return;
    }

    setFieldErrors({});
    setSaving(true);
    try {
      const response = await apiFetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validated.data),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        result?: { updated_keys?: string[]; secret_updated?: boolean };
        data?: SettingsPayload;
      };

      if (!response.ok || !payload.data) {
        setSaveError(payload.error ?? 'Failed to save settings.');
        toast.error('Save failed', payload.error ?? 'Failed to save settings.');
        return;
      }

      setSavedSnapshot(payload.data);
      setDraft(toSettingsDraft(payload.data.settings));

      const changedKeys = payload.result?.updated_keys ?? [];
      toast.success(
        'Settings saved',
        changedKeys.length > 0
          ? `Updated: ${changedKeys.join(', ')}`
          : 'No values changed since last save.',
      );
    } catch (err) {
      if (err instanceof UnauthorizedError) return;
      setSaveError('Unable to reach server while saving settings.');
      toast.error('Network error', 'Unable to reach server while saving settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await saveSettings();
  }

  async function handleSendTestEmail() {
    setTestingEmail(true);
    try {
      const trimmed = testRecipient.trim();
      const response = await apiFetch('/api/settings/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(trimmed ? { recipient: trimmed } : {}),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        message_id?: string | null;
        error?: string;
      };

      if (!response.ok) {
        toast.error('Test email failed', payload.error ?? 'Check SMTP settings.');
        return;
      }

      toast.success(
        'Test email dispatched',
        payload.message_id ? `Message ID: ${payload.message_id}` : undefined,
      );
    } catch (err) {
      if (!(err instanceof UnauthorizedError)) {
        toast.error('Network error', 'Unable to dispatch test email.');
      }
    } finally {
      setTestingEmail(false);
    }
  }

  const [timeGroup, lockingGroup, backupsGroup, thresholdsGroup, attendanceGroup, mobileGroup] =
    SETTINGS_GROUPS;

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Settings"
        icon={<Settings className="size-4" aria-hidden="true" />}
        description="Super Admin configuration validated with Zod. Secrets remain write-only and every change is audited."
        meta={isDirty ? <Badge variant="warning">Unsaved changes</Badge> : undefined}
      />

      {saveError ? (
        <div
          role="alert"
          className="bg-status-danger-soft text-status-danger-text flex items-center gap-2 rounded-ds-md border border-[#FECACA] px-4 py-3 text-body"
        >
          <ShieldAlert className="size-4 shrink-0" />
          <span>{saveError}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Left Sub-Nav */}
        <nav aria-label="Settings sections" className="w-full shrink-0 lg:w-56">
          <div className="sticky top-16 flex flex-row gap-1 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible">
            {SECTION_NAV.map((sec) => {
              const active = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => setActiveSection(sec.id)}
                  className={cn(
                    'rounded-ds px-3 py-1.5 text-left text-body font-medium whitespace-nowrap transition-colors duration-fast focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30',
                    active
                      ? 'border-l-2 border-l-brand bg-brand-soft text-brand-text font-semibold'
                      : 'text-ink-secondary hover:bg-brand-soft/50 hover:text-ink-primary',
                  )}
                >
                  {sec.label}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Form Content */}
        <form id="settings-form" onSubmit={handleSubmit} className="min-w-0 flex-1 space-y-6">
          {activeSection === 'time' && timeGroup ? (
            <Card>
              <CardHeader>
                <CardTitle>{timeGroup.title}</CardTitle>
                <CardDescription>{timeGroup.description}</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-hairline py-2">
                <SettingRow
                  htmlFor="timezone"
                  label="Business Timezone (IANA)"
                  description="All business day cutoffs, attendance timestamps, and worker schedules follow this timezone."
                  error={fieldErrors.timezone}
                >
                  <Input
                    id="timezone"
                    value={draft.timezone}
                    onChange={(e) => updateField('timezone', e.target.value)}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="business_day_cutoff_hours"
                  label="Cutoff Hours (0–23)"
                  description="Hours after midnight belonging to the previous business date."
                  error={fieldErrors.business_day_cutoff_hours}
                >
                  <Input
                    id="business_day_cutoff_hours"
                    type="number"
                    min={0}
                    max={23}
                    className="tabular-nums"
                    value={draft.business_day_cutoff_hours}
                    onChange={(e) =>
                      updateField('business_day_cutoff_hours', Number(e.target.value))
                    }
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="history_default_days"
                  label="History Default Window (Days)"
                  description="Default day lookback on stock and sales reports."
                  error={fieldErrors.history_default_days}
                >
                  <Input
                    id="history_default_days"
                    type="number"
                    min={1}
                    className="tabular-nums"
                    value={draft.history_default_days}
                    onChange={(e) => updateField('history_default_days', Number(e.target.value))}
                  />
                </SettingRow>
              </CardContent>
            </Card>
          ) : null}

          {activeSection === 'locking' && lockingGroup ? (
            <Card>
              <CardHeader>
                <CardTitle>{lockingGroup.title}</CardTitle>
                <CardDescription>{lockingGroup.description}</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-hairline py-2">
                <SettingRow
                  htmlFor="auto_unlock_enabled"
                  label="Daily Auto-Unlock"
                  description="Automatically unlock locked canteens at the configured local time."
                >
                  <div className="flex justify-end">
                    <Switch
                      id="auto_unlock_enabled"
                      checked={draft.auto_unlock_enabled}
                      onCheckedChange={(v) => updateField('auto_unlock_enabled', v)}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  htmlFor="auto_unlock_time"
                  label="Auto-Unlock Time (HH:MM)"
                  description="24-hour local schedule checked every minute by the worker."
                  error={fieldErrors.auto_unlock_time}
                >
                  <Input
                    id="auto_unlock_time"
                    placeholder="02:00"
                    className="tabular-nums"
                    value={draft.auto_unlock_time}
                    onChange={(e) => updateField('auto_unlock_time', e.target.value)}
                  />
                </SettingRow>
              </CardContent>
            </Card>
          ) : null}

          {activeSection === 'thresholds' && thresholdsGroup ? (
            <Card>
              <CardHeader>
                <CardTitle>{thresholdsGroup.title}</CardTitle>
                <CardDescription>{thresholdsGroup.description}</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-hairline py-2">
                <SettingRow
                  htmlFor="payment_tolerance"
                  label="Payment Split Tolerance (₹)"
                  description="Maximum allowed rounding mismatch between item total and cash+online+other split."
                  error={fieldErrors.payment_tolerance}
                >
                  <Input
                    id="payment_tolerance"
                    type="number"
                    step="0.01"
                    min={0}
                    className="tabular-nums"
                    value={draft.payment_tolerance}
                    onChange={(e) => updateField('payment_tolerance', Number(e.target.value))}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="low_stock_threshold"
                  label="Low-Stock Threshold"
                  description="Standard tracked items at or below this quantity show a Low Stock warning."
                  error={fieldErrors.low_stock_threshold}
                >
                  <Input
                    id="low_stock_threshold"
                    type="number"
                    min={0}
                    className="tabular-nums"
                    value={draft.low_stock_threshold}
                    onChange={(e) => updateField('low_stock_threshold', Number(e.target.value))}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="critical_stock_threshold"
                  label="Critical Stock Threshold"
                  description="Must be less than or equal to Low-Stock Threshold."
                  error={fieldErrors.critical_stock_threshold}
                >
                  <Input
                    id="critical_stock_threshold"
                    type="number"
                    min={0}
                    className="tabular-nums"
                    value={draft.critical_stock_threshold}
                    onChange={(e) =>
                      updateField('critical_stock_threshold', Number(e.target.value))
                    }
                  />
                </SettingRow>
              </CardContent>
            </Card>
          ) : null}

          {activeSection === 'attendance_payroll' && attendanceGroup ? (
            <Card>
              <CardHeader>
                <CardTitle>{attendanceGroup.title}</CardTitle>
                <CardDescription>{attendanceGroup.description}</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-hairline py-2">
                <SettingRow
                  htmlFor="attendance_edit_window_days"
                  label="Manager Edit Window (Days)"
                  description="How many past days managers can edit attendance from mobile."
                  error={fieldErrors.attendance_edit_window_days}
                >
                  <Input
                    id="attendance_edit_window_days"
                    type="number"
                    min={0}
                    className="tabular-nums"
                    value={draft.attendance_edit_window_days}
                    onChange={(e) =>
                      updateField('attendance_edit_window_days', Number(e.target.value))
                    }
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="late_grace_minutes"
                  label="Late Grace Minutes"
                  description="Minutes past shift start before late arrival is counted."
                  error={fieldErrors.late_grace_minutes}
                >
                  <Input
                    id="late_grace_minutes"
                    type="number"
                    min={0}
                    className="tabular-nums"
                    value={draft.late_grace_minutes}
                    onChange={(e) => updateField('late_grace_minutes', Number(e.target.value))}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="payroll_unmarked_attendance_mode"
                  label="Payroll Finalize Attendance Check"
                  description="Block finalization when unmarked attendance exists, or allow with warnings."
                  error={fieldErrors.payroll_unmarked_attendance_mode}
                >
                  <Select
                    id="payroll_unmarked_attendance_mode"
                    value={draft.payroll_unmarked_attendance_mode}
                    onChange={(e) =>
                      updateField(
                        'payroll_unmarked_attendance_mode',
                        e.target.value as 'block' | 'warn',
                      )
                    }
                  >
                    <option value="block">Block finalization (strict)</option>
                    <option value="warn">Warn only</option>
                  </Select>
                </SettingRow>
              </CardContent>
            </Card>
          ) : null}

          {activeSection === 'backups' && backupsGroup ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle>{backupsGroup.title}</CardTitle>
                    <CardDescription>{backupsGroup.description}</CardDescription>
                  </div>
                  <Badge variant={savedSnapshot.smtpPasswordConfigured ? 'success' : 'secondary'}>
                    {savedSnapshot.smtpPasswordConfigured
                      ? 'SMTP password saved (write-only)'
                      : 'SMTP password unset'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="divide-y divide-hairline py-2">
                <SettingRow
                  htmlFor="backup_enabled"
                  label="Scheduled Daily Backups"
                  description="Exports tables to ZIP, uploads to Storage, and emails recipients."
                >
                  <div className="flex justify-end">
                    <Switch
                      id="backup_enabled"
                      checked={draft.backup_enabled}
                      onCheckedChange={(v) => updateField('backup_enabled', v)}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  htmlFor="require_second_super_admin_for_clear"
                  label="Two-Admin Clear-Data Approval"
                  description="Require a second super_admin approval plus confirmation token for clear-all."
                >
                  <div className="flex justify-end">
                    <Switch
                      id="require_second_super_admin_for_clear"
                      checked={draft.require_second_super_admin_for_clear}
                      onCheckedChange={(v) =>
                        updateField('require_second_super_admin_for_clear', v)
                      }
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  htmlFor="backup_time"
                  label="Daily Backup Time (HH:MM)"
                  error={fieldErrors.backup_time}
                >
                  <Input
                    id="backup_time"
                    className="tabular-nums"
                    value={draft.backup_time}
                    onChange={(e) => updateField('backup_time', e.target.value)}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="backup_retention_days"
                  label="Retention Period (Days)"
                  error={fieldErrors.backup_retention_days}
                >
                  <Input
                    id="backup_retention_days"
                    type="number"
                    min={1}
                    className="tabular-nums"
                    value={draft.backup_retention_days}
                    onChange={(e) => updateField('backup_retention_days', Number(e.target.value))}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="backup_recipients"
                  label="Email Recipients"
                  description="Comma-separated list of recipient email addresses."
                  error={fieldErrors.backup_recipients}
                >
                  <Input
                    id="backup_recipients"
                    placeholder="ops@example.com, audit@example.com"
                    value={draft.recipientsText}
                    onChange={(e) => updateField('recipientsText', e.target.value)}
                  />
                </SettingRow>
                <SettingRow htmlFor="smtp_host" label="SMTP Host" error={fieldErrors.smtp_host}>
                  <Input
                    id="smtp_host"
                    value={draft.smtp_host}
                    onChange={(e) => updateField('smtp_host', e.target.value)}
                  />
                </SettingRow>
                <SettingRow htmlFor="smtp_port" label="SMTP Port" error={fieldErrors.smtp_port}>
                  <Input
                    id="smtp_port"
                    type="number"
                    min={1}
                    max={65535}
                    className="tabular-nums"
                    value={draft.smtp_port}
                    onChange={(e) => updateField('smtp_port', Number(e.target.value))}
                  />
                </SettingRow>
                <SettingRow htmlFor="smtp_user" label="SMTP Username" error={fieldErrors.smtp_user}>
                  <Input
                    id="smtp_user"
                    value={draft.smtp_user}
                    onChange={(e) => updateField('smtp_user', e.target.value)}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="smtp_password"
                  label="SMTP Password (Write-Only)"
                  description="Leave blank to keep the existing encrypted password."
                  error={fieldErrors.smtp_password}
                >
                  <Input
                    id="smtp_password"
                    type="password"
                    autoComplete="new-password"
                    placeholder={
                      savedSnapshot.smtpPasswordConfigured
                        ? '•••••••• (unchanged)'
                        : 'Enter password'
                    }
                    value={draft.smtpPasswordInput}
                    onChange={(e) => updateField('smtpPasswordInput', e.target.value)}
                  />
                </SettingRow>

                <div className="bg-surface mt-2 flex flex-col gap-3 rounded-ds-md border border-hairline p-4 sm:flex-row sm:items-end">
                  <div className="flex-1 space-y-1">
                    <label
                      htmlFor="test_email_recipient"
                      className="block text-small font-medium text-ink-primary"
                    >
                      Send Test Email
                    </label>
                    <Input
                      id="test_email_recipient"
                      type="email"
                      placeholder="Defaults to saved backup recipients"
                      value={testRecipient}
                      onChange={(e) => setTestRecipient(e.target.value)}
                      disabled={testingEmail}
                    />
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="md"
                    loading={testingEmail}
                    onClick={() => void handleSendTestEmail()}
                  >
                    <Mail className="size-4" aria-hidden="true" />
                    <span>Send test email</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : null}

          {activeSection === 'mobile' && mobileGroup ? (
            <Card>
              <CardHeader>
                <CardTitle>{mobileGroup.title}</CardTitle>
                <CardDescription>{mobileGroup.description}</CardDescription>
              </CardHeader>
              <CardContent className="divide-y divide-hairline py-2">
                <SettingRow
                  htmlFor="mobile_min_version"
                  label="Minimum Required Version"
                  description="Clients older than this semver see a force-update screen."
                  error={fieldErrors.mobile_min_version}
                >
                  <Input
                    id="mobile_min_version"
                    className="tabular-nums"
                    value={draft.mobile_min_version}
                    onChange={(e) => updateField('mobile_min_version', e.target.value)}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="mobile_current_version"
                  label="Current Latest Version"
                  description="Shows an optional update notice on newer available releases."
                  error={fieldErrors.mobile_current_version}
                >
                  <Input
                    id="mobile_current_version"
                    className="tabular-nums"
                    value={draft.mobile_current_version}
                    onChange={(e) => updateField('mobile_current_version', e.target.value)}
                  />
                </SettingRow>
                <SettingRow
                  htmlFor="biometric_login_enabled"
                  label="Biometric Quick Unlock"
                  description="Allow Fingerprint / Face ID unlock on mobile devices."
                  error={fieldErrors.biometric_login_enabled}
                >
                  <div className="flex justify-end">
                    <Switch
                      id="biometric_login_enabled"
                      checked={draft.biometric_login_enabled}
                      onCheckedChange={(v) => updateField('biometric_login_enabled', v)}
                    />
                  </div>
                </SettingRow>
                <SettingRow
                  htmlFor="biometric_lock_timeout_minutes"
                  label="Background Lock Timeout (Minutes)"
                  description="Require biometrics after N minutes in background (0 = always lock on resume)."
                  error={fieldErrors.biometric_lock_timeout_minutes}
                >
                  <Input
                    id="biometric_lock_timeout_minutes"
                    type="number"
                    min={0}
                    max={1440}
                    className="tabular-nums"
                    value={draft.biometric_lock_timeout_minutes}
                    onChange={(e) =>
                      updateField('biometric_lock_timeout_minutes', Number(e.target.value))
                    }
                  />
                </SettingRow>
                <SettingRow
                  label="Allowed Roles for Biometrics"
                  description="Select which mobile roles may enroll biometric quick unlock."
                  error={fieldErrors.biometric_allowed_roles}
                >
                  <div className="flex flex-wrap justify-end gap-4">
                    {(['manager', 'admin', 'super_admin'] as const).map((role) => {
                      const checked = draft.biometric_allowed_roles.includes(role);
                      return (
                        <Checkbox
                          key={role}
                          id={`bio_role_${role}`}
                          label={
                            role === 'super_admin'
                              ? 'Super Admin'
                              : role === 'admin'
                                ? 'Admin'
                                : 'Manager'
                          }
                          checked={checked}
                          onCheckedChange={(isChecked) => {
                            const next = isChecked
                              ? Array.from(new Set([...draft.biometric_allowed_roles, role]))
                              : draft.biometric_allowed_roles.filter((r) => r !== role);
                            updateField('biometric_allowed_roles', next);
                          }}
                        />
                      );
                    })}
                  </div>
                </SettingRow>
              </CardContent>
            </Card>
          ) : null}

          {activeSection === 'audit' ? (
            <Card>
              <CardHeader>
                <div className="flex items-center gap-2">
                  <History className="size-4 text-ink-muted" aria-hidden="true" />
                  <CardTitle>Settings Change Audit</CardTitle>
                </div>
                <CardDescription>
                  Recorded automatically by database triggers. Encrypted secrets stay redacted.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {savedSnapshot.audit.length === 0 ? (
                  <p className="text-small text-ink-muted">No settings changes logged yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-body">
                      <thead>
                        <tr className="border-b border-hairline text-caption uppercase text-ink-muted">
                          <th className="py-2 pr-4 font-medium">When</th>
                          <th className="py-2 pr-4 font-medium">Who</th>
                          <th className="py-2 pr-4 font-medium">Key</th>
                          <th className="py-2 pr-4 font-medium">Previous</th>
                          <th className="py-2 font-medium">New</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-hairline">
                        {savedSnapshot.audit.map((entry) => (
                          <tr key={entry.id} className="hover:bg-surface/60">
                            <td className="py-2.5 pr-4 whitespace-nowrap">
                              <RelativeTimestamp
                                iso={entry.at}
                                timezone={savedSnapshot.settings.timezone}
                              />
                            </td>
                            <td className="py-2.5 pr-4 whitespace-nowrap">{entry.actorLabel}</td>
                            <td className="py-2.5 pr-4 font-mono text-small">{entry.key}</td>
                            <td className="py-2.5 pr-4 font-mono text-small text-ink-muted">
                              {entry.oldValue}
                            </td>
                            <td className="py-2.5 font-mono text-small text-ink-primary">
                              {entry.newValue}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : null}

          <StickyUnsavedBar
            dirty={isDirty}
            saving={saving}
            summaryText="You have modified system settings"
            onDiscard={handleReset}
            onSave={() => void saveSettings()}
          />
        </form>
      </div>
    </div>
  );
}
