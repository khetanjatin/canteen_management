import { Redirect, useRouter } from 'expo-router';
import { FileSpreadsheet } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Badge,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  ErrorState,
  ListRow,
  Screen,
  SearchBar,
  SectionHeader,
  SkeletonCardList,
  StatTile,
  Text,
} from '@/components/ui';
import {
  useAdminPayrollRunDetailsQuery,
  useAdminPayrollRunsQuery,
} from '@/hooks/use-admin-people-queries';
import { formatInrMoney, useAppTheme } from '@/lib/theme';
import { useAdminCanteen } from '@/providers/admin-canteen-provider';
import { useAuth } from '@/providers/auth-provider';

export default function AdminPayrollScreen() {
  const theme = useAppTheme();
  const router = useRouter();
  const { status, profile } = useAuth();
  const { canteens } = useAdminCanteen();
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  const runsQuery = useAdminPayrollRunsQuery();
  const canteenMap = useMemo(() => new Map(canteens.map((c) => [c.id, c.name])), [canteens]);
  const runs = useMemo(() => runsQuery.data ?? [], [runsQuery.data]);
  const activeRunId = selectedRunId ?? runs[0]?.id ?? '';
  const detailsQuery = useAdminPayrollRunDetailsQuery(activeRunId);

  const details = detailsQuery.data;
  const filteredPayslips = useMemo(() => {
    const list = details?.payslips ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (p) =>
        p.staff_name.toLowerCase().includes(q) ||
        p.employee_code.toLowerCase().includes(q) ||
        p.canteen_name.toLowerCase().includes(q),
    );
  }, [details?.payslips, search]);

  const runOptions = useMemo(
    () =>
      runs.map((run) => ({
        value: run.id,
        label: `${run.month.slice(0, 7)} • ${run.canteen_id ? (canteenMap.get(run.canteen_id) ?? 'Canteen') : 'All'} (${run.status})`,
      })),
    [runs, canteenMap],
  );

  if (status === 'authenticated' && profile && profile.role !== 'super_admin') {
    return <Redirect href="/(admin)" />;
  }

  return (
    <Screen
      header={
        <BackHeader
          title="Payroll Summary"
          subtitle="Read-only monthly statements"
          onBack={() => router.replace('/(admin)')}
        />
      }
      refreshing={runsQuery.isFetching || detailsQuery.isFetching}
      onRefresh={() => {
        void runsQuery.refetch();
        void detailsQuery.refetch();
      }}
    >
      {runsQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : runsQuery.isError ? (
        <ErrorState
          message="Unable to load payroll runs."
          onRetry={() => void runsQuery.refetch()}
        />
      ) : runs.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet size={22} color={theme.colors.textMuted} />}
          title="No Payroll Runs"
          message="Generate a monthly payroll run from the web admin portal first."
        />
      ) : (
        <>
          <ChipRow>
            {runOptions.map((opt) => (
              <Chip
                key={opt.value}
                label={opt.label}
                selected={opt.value === activeRunId}
                onPress={() => setSelectedRunId(opt.value)}
              />
            ))}
          </ChipRow>

          {details && (
            <>
              <Card padding={14} style={styles.card}>
                <View style={styles.rowBetween}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="title">
                      {details.run.month.slice(0, 7)} — {details.run.canteen_name}
                    </Text>
                    <Text variant="small" tone="secondary">
                      {details.summary.payslip_count} payslips • Paid {details.summary.paid_count} /
                      Unpaid {details.summary.unpaid_count}
                    </Text>
                  </View>
                  <Badge
                    label={details.run.status}
                    tone={
                      details.run.status === 'paid'
                        ? 'success'
                        : details.run.status === 'finalized'
                          ? 'warning'
                          : 'neutral'
                    }
                  />
                </View>

                <View style={styles.tilesRow}>
                  <StatTile label="Gross" value={formatInrMoney(details.summary.total_gross_pay)} />
                  <StatTile
                    label="Deductions"
                    value={formatInrMoney(details.summary.total_deductions)}
                    tone="danger"
                  />
                  <StatTile
                    label="Net Pay"
                    value={formatInrMoney(details.summary.total_net_pay)}
                    tone="accent"
                  />
                </View>

                <Text variant="caption" tone="muted" tabular>
                  Employer PF {formatInrMoney(details.summary.total_pf_employer)} • ESI{' '}
                  {formatInrMoney(details.summary.total_esi_employer)} • Adv Rec{' '}
                  {formatInrMoney(details.summary.total_advance_recovery)}
                </Text>

                {details.summary.warnings_count > 0 && (
                  <Text variant="small" tone="warning">
                    {details.summary.warnings_count} staff have unmarked attendance days in this
                    month.
                  </Text>
                )}
              </Card>

              <SearchBar
                value={search}
                onChangeText={setSearch}
                placeholder="Filter payslips by staff, code, or canteen..."
              />

              <SectionHeader title={`Payslips (${filteredPayslips.length})`} />
              <Card padding={0} style={styles.grouped}>
                {filteredPayslips.map((slip, idx) => (
                  <ListRow
                    key={slip.id}
                    padded
                    title={slip.staff_name}
                    subtitle={`${slip.employee_code} • ${slip.canteen_name} • ${slip.present_days}/${slip.month_days}d`}
                    rightValue={formatInrMoney(slip.net_pay)}
                    badge={
                      <Badge
                        label={slip.paid_on ? `Paid ${slip.paid_on}` : 'View slip'}
                        tone={slip.paid_on ? 'success' : 'neutral'}
                      />
                    }
                    chevron
                    divider={idx < filteredPayslips.length - 1}
                    onPress={() =>
                      router.push({
                        pathname: '/(admin)/payslip-detail',
                        params: { payslipId: slip.id },
                      })
                    }
                  />
                ))}
              </Card>
            </>
          )}
        </>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: 10 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  tilesRow: { flexDirection: 'row', gap: 8 },
  grouped: { overflow: 'hidden' },
});
