import { StyleSheet, View } from 'react-native';
import { Badge, Card, Text } from '@/components/ui';
import type { AdvanceOverviewItem } from '@/hooks/use-admin-people-queries';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

export function StaffAdvancesCard({ advances }: { advances: readonly AdvanceOverviewItem[] }) {
  const theme = useAppTheme();
  const totalOutstanding = advances.reduce((sum, a) => sum + Number(a.outstanding_amount || 0), 0);

  return (
    <Card padding={14} style={styles.card}>
      <View style={styles.rowBetween}>
        <Text variant="bodyStrong">Salary Advances ({advances.length})</Text>
        <Badge
          label={`Due ${formatInrMoney(totalOutstanding)}`}
          tone={totalOutstanding > 0 ? 'warning' : 'success'}
        />
      </View>

      {advances.length === 0 ? (
        <Text variant="small" tone="muted">
          No salary advances recorded for this staff member.
        </Text>
      ) : (
        advances.map((adv) => (
          <View key={adv.id} style={[styles.advBox, { borderColor: theme.colors.border }]}>
            <View style={styles.rowBetween}>
              <Text variant="bodyStrong" tabular>
                {formatInrMoney(adv.amount)} • {formatDisplayDate(adv.given_on)}
              </Text>
              <Badge
                label={
                  adv.outstanding_amount > 0
                    ? `${formatInrMoney(adv.outstanding_amount)} due`
                    : 'Settled'
                }
                tone={adv.outstanding_amount > 0 ? 'warning' : 'success'}
              />
            </View>
            <Text variant="small" tone="secondary" tabular>
              Recovery {formatInrMoney(adv.recovery_per_month)}/mo • Recovered{' '}
              {formatInrMoney(adv.recovered_amount)}
              {adv.remaining_installments > 0 ? ` • ~${adv.remaining_installments} inst. left` : ''}
            </Text>
            {adv.note && (
              <Text variant="small" tone="secondary">
                Note: {adv.note}
              </Text>
            )}
            {adv.recoveries.length > 0 && (
              <Text variant="caption" tone="muted">
                Recoveries:{' '}
                {adv.recoveries
                  .map((r) => `${r.month.slice(0, 7)} (${formatInrMoney(r.amount)})`)
                  .join(', ')}
              </Text>
            )}
          </View>
        ))
      )}
    </Card>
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
  advBox: { borderTopWidth: 1, paddingTop: 10, gap: 4 },
});
