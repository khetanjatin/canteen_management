import { FileText } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  Screen,
  SkeletonCardList,
  StatTile,
  Text,
} from '@/components/ui';
import { useMyPayslipsQuery } from '@/hooks/use-attendance-queries';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

export default function MyPayslipsScreen() {
  const theme = useAppTheme();
  const payslipsQuery = useMyPayslipsQuery();
  const payslips = payslipsQuery.data ?? [];

  return (
    <Screen
      safeBottom
      header={<BackHeader title="My Payslips" subtitle="Monthly salary statements" />}
      refreshing={payslipsQuery.isFetching}
      onRefresh={() => void payslipsQuery.refetch()}
    >
      {payslipsQuery.isLoading ? (
        <SkeletonCardList count={3} />
      ) : payslipsQuery.isError ? (
        <ErrorState
          message={
            payslipsQuery.error instanceof Error
              ? payslipsQuery.error.message
              : 'Unable to load payslips.'
          }
          onRetry={() => void payslipsQuery.refetch()}
        />
      ) : payslips.length === 0 ? (
        <EmptyState
          icon={<FileText size={22} color={theme.colors.textMuted} />}
          title="No Payslips Available"
          message="Finalized and paid salary slips linked to your staff account will show up here."
        />
      ) : (
        payslips.map((slip) => (
          <Card key={slip.id} padding={14} style={styles.card}>
            <View style={styles.rowBetween}>
              <View style={styles.headerLeft}>
                <Text variant="title">{slip.month.slice(0, 7)}</Text>
                <Text variant="small" tone="secondary">
                  {slip.canteen_name} • {slip.present_days}/{slip.month_days} payable days
                </Text>
              </View>
              <Badge
                label={slip.paid_on ? `Paid ${formatDisplayDate(slip.paid_on)}` : slip.run_status}
                tone={slip.paid_on ? 'success' : 'accent'}
              />
            </View>

            <View style={styles.tileRow}>
              <StatTile label="Gross" value={formatInrMoney(slip.gross_pay)} />
              <StatTile label="Net Pay" value={formatInrMoney(slip.net_pay)} tone="accent" />
            </View>

            <View style={[styles.breakdownBox, { borderTopColor: theme.colors.border }]}>
              <LineRow label="Base Pay" value={Number(slip.base_pay)} />
              {Number(slip.overtime_pay) > 0 && (
                <LineRow label="Overtime Pay" value={Number(slip.overtime_pay)} />
              )}
              {slip.lines
                .filter((l) => l.kind === 'earning')
                .map((l) => (
                  <LineRow key={l.id} label={`+ ${l.label}`} value={Number(l.amount)} />
                ))}
              {Number(slip.pf_employee) > 0 && (
                <LineRow label="PF (Employee)" value={-Number(slip.pf_employee)} tone="danger" />
              )}
              {Number(slip.esi_employee) > 0 && (
                <LineRow label="ESI (Employee)" value={-Number(slip.esi_employee)} tone="danger" />
              )}
              {Number(slip.advance_recovery) > 0 && (
                <LineRow
                  label="Advance Recovery"
                  value={-Number(slip.advance_recovery)}
                  tone="danger"
                />
              )}
              {Number(slip.other_deductions) > 0 && (
                <LineRow
                  label="Other Deductions"
                  value={-Number(slip.other_deductions)}
                  tone="danger"
                />
              )}
              {slip.lines
                .filter((l) => l.kind === 'deduction')
                .map((l) => (
                  <LineRow
                    key={l.id}
                    label={`- ${l.label}`}
                    value={-Number(l.amount)}
                    tone="danger"
                  />
                ))}
            </View>
          </Card>
        ))
      )}
    </Screen>
  );
}

function LineRow({
  label,
  value,
  tone = 'secondary',
}: {
  label: string;
  value: number;
  tone?: 'secondary' | 'danger';
}) {
  const formatted = `${value < 0 ? '-' : ''}${formatInrMoney(Math.abs(value))}`;
  return (
    <View style={styles.lineRow}>
      <Text variant="small" tone={tone}>
        {label}
      </Text>
      <Text variant="small" tabular tone={tone} style={{ fontWeight: '600' }}>
        {formatted}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 12 },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  headerLeft: { flex: 1, gap: 2 },
  tileRow: { flexDirection: 'row', gap: 10 },
  breakdownBox: {
    borderTopWidth: 1,
    paddingTop: 10,
    gap: 6,
  },
  lineRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
});
