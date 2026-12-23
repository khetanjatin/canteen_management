import { Check, Inbox, Plus, RefreshCw } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BackHeader } from '@/components/layout/mobile-headers';
import {
  Avatar,
  Badge,
  BottomSheet,
  Button,
  Card,
  Chip,
  ChipRow,
  ConfirmSheet,
  DatePillStrip,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  ListRow,
  LockBanner,
  Screen,
  SearchBar,
  SectionHeader,
  SegmentedControl,
  Skeleton,
  StatTile,
  Stepper,
  StickyActionBar,
  Text,
  useToast,
} from '@/components/ui';
import { formatDisplayDate, formatInrMoney, useAppTheme } from '@/lib/theme';

export default function MobileDesignPreviewScreen() {
  const theme = useAppTheme();
  const toast = useToast();
  const [segment, setSegment] = useState<'P' | 'A' | 'L'>('P');
  const [chip, setChip] = useState('all');
  const [search, setSearch] = useState('');
  const [note, setNote] = useState('');
  const [qty, setQty] = useState(4);
  const [date, setDate] = useState('2026-12-21');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  return (
    <Screen
      safeBottom
      header={<BackHeader title="Design System" subtitle="Shared tokens & UI primitives" />}
      footer={
        <StickyActionBar safeBottom>
          <Button
            title="Primary Sticky Action"
            variant="primary"
            size="primary"
            icon={<Check size={16} color="#FFFFFF" />}
            onPress={() => toast.success('Sticky action triggered!')}
          />
        </StickyActionBar>
      }
    >
      <SectionHeader title="Tokens & Typography" />
      <Card padding={14} style={styles.section}>
        <Text variant="display" tabular>
          {formatInrMoney(12450.5)}
        </Text>
        <Text variant="heading">Heading 20 / SemiBold</Text>
        <Text variant="title">Title 16 / SemiBold</Text>
        <Text variant="bodyStrong">Body Strong 14 / SemiBold</Text>
        <Text variant="body" tone="secondary">
          Body 14 • Hairline borders ({formatDisplayDate(date)})
        </Text>
        <Text variant="small" tone="muted">
          Small 12 • Accent {theme.tokens.colors.accent.solid}
        </Text>
        <Text variant="caption" tone="muted">
          CAPTION 11 • TABULAR FIGURES
        </Text>
      </Card>

      <SectionHeader title="Badges, Avatar & LockBanner" />
      <Card padding={14} style={styles.section}>
        <View style={styles.rowWrap}>
          <Avatar name="Jatin Sharma" size={36} />
          <Badge label="Verified" tone="success" />
          <Badge label="Low Stock" tone="warning" />
          <Badge label="Critical" tone="danger" />
          <Badge label="Info" tone="info" />
          <Badge label="Locked" tone="locked" />
        </View>
        <LockBanner reason="Sample end-of-day audit lock" />
      </Card>

      <SectionHeader title="Buttons, Stepper & Segmented" />
      <Card padding={14} style={styles.section}>
        <View style={styles.rowWrap}>
          <Button
            title="Primary"
            variant="primary"
            size="compact"
            onPress={() => toast.success('Saved!')}
          />
          <Button
            title="Secondary"
            variant="secondary"
            size="compact"
            onPress={() => toast.info('Info toast')}
          />
          <Button title="Ghost" variant="ghost" size="compact" onPress={() => setSheetOpen(true)} />
          <Button
            title="Danger"
            variant="danger"
            size="compact"
            onPress={() => setConfirmOpen(true)}
          />
          <IconButton
            icon={<Plus size={18} color={theme.colors.textPrimary} />}
            variant="secondary"
            accessibilityLabel="Add sample"
            onPress={() => toast.info('Icon action')}
          />
        </View>
        <SegmentedControl
          compact
          options={[
            { value: 'P', label: 'Present' },
            { value: 'A', label: 'Absent' },
            { value: 'L', label: 'Leave' },
          ]}
          value={segment}
          onChange={setSegment}
        />
        <ChipRow>
          <Chip label="All" count={12} selected={chip === 'all'} onPress={() => setChip('all')} />
          <Chip label="Low" count={3} selected={chip === 'low'} onPress={() => setChip('low')} />
          <Chip label="Meter" selected={chip === 'meter'} onPress={() => setChip('meter')} />
        </ChipRow>
        <View style={styles.rowBetween}>
          <Text variant="bodyStrong">Stepper</Text>
          <Stepper value={qty} min={0} step={1} onChange={setQty} />
        </View>
      </Card>

      <SectionHeader title="Inputs, Date Strip & Tiles" />
      <Card padding={14} style={styles.section}>
        <SearchBar value={search} onChangeText={setSearch} placeholder="Search items..." />
        <Input
          label="Note"
          value={note}
          onChangeText={setNote}
          placeholder="Optional note..."
          hint="40px hairline input"
        />
        <DatePillStrip
          dates={['2026-12-21', '2026-12-20', '2026-12-19']}
          selectedDate={date}
          todayDate="2026-12-21"
          onSelectDate={setDate}
        />
        <View style={styles.tiles}>
          <StatTile label="Cash" value={formatInrMoney(4250)} />
          <StatTile label="Online" value={formatInrMoney(8200.5)} tone="accent" />
        </View>
      </Card>

      <SectionHeader title="ListRow, States & Sheets" />
      <Card padding={0} style={styles.grouped}>
        <ListRow
          padded
          title="Open BottomSheet"
          rightValue={formatInrMoney(450)}
          badge={<Badge label="Sheet" tone="accent" />}
          chevron
          divider
          onPress={() => setSheetOpen(true)}
        />
        <ListRow
          padded
          title="Trigger ConfirmSheet"
          subtitle="Replaces Alert"
          rightValue="Danger"
          chevron
          onPress={() => setConfirmOpen(true)}
        />
      </Card>
      <Card padding={14} style={styles.section}>
        <Skeleton height={14} width="60%" />
        <Skeleton height={12} width="90%" />
      </Card>
      <EmptyState
        icon={<Inbox size={20} color={theme.colors.textMuted} />}
        title="EmptyState"
        message="Zero items in this filter."
        actionTitle="Toast"
        onAction={() => toast.info('Clicked')}
      />
      <ErrorState
        message="Recoverable ErrorState with Retry."
        onRetry={() => toast.success('Retried')}
      />

      <BottomSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title="Sample BottomSheet"
        snapPoints={['40%']}
        footer={
          <Button
            title="Done"
            variant="primary"
            size="compact"
            icon={<RefreshCw size={14} color="#FFFFFF" />}
            onPress={() => setSheetOpen(false)}
          />
        }
      >
        <Text variant="body" tone="secondary">
          BottomSheet modal primitive ready.
        </Text>
      </BottomSheet>
      <ConfirmSheet
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title="Confirm Action"
        message="Destructive confirmation sheet."
        confirmVariant="danger"
        reasonLabel="Reason (optional)"
        onConfirm={() => {
          toast.success('Confirmed!');
          setConfirmOpen(false);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  rowWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  tiles: { flexDirection: 'row', gap: 8 },
  grouped: { overflow: 'hidden' },
});
