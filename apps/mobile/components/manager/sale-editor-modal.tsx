import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import type { Canteen, SaleWithItems } from '@gla-canteen/shared';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Chip,
  ChipRow,
  IconButton,
  Input,
  SearchBar,
  Stepper,
  Text,
  useToast,
} from '@/components/ui';
import { useSaveSaleMutation } from '@/hooks/use-manager-queries';
import {
  computeEffectiveAvailableStock,
  computeSaleTotalsAndSplit,
  type EditableSaleLine,
  type ManagerStockRow,
} from '@/lib/manager-helpers';
import { formatInrMoney, useAppTheme } from '@/lib/theme';
import { useAuth } from '@/providers/auth-provider';
import { SalePaymentReconciler } from './sale-payment-reconciler';

export function SaleEditorModal({
  visible,
  canteen,
  existingTodaySale,
  yesterdayNextAdjustment,
  yesterdayNextReason,
  stockItems,
  paymentTolerance,
  onClose,
}: {
  visible: boolean;
  canteen: Canteen | null | undefined;
  existingTodaySale: SaleWithItems | null;
  yesterdayNextAdjustment: number;
  yesterdayNextReason: string | null;
  stockItems: readonly ManagerStockRow[];
  paymentTolerance: number;
  onClose: () => void;
}) {
  const theme = useAppTheme();
  const toast = useToast();
  const { refreshProfile } = useAuth();
  const saveSale = useSaveSaleMutation(canteen?.id ?? '');

  const [lines, setLines] = useState<EditableSaleLine[]>(() =>
    existingTodaySale
      ? existingTodaySale.items.map((it) => {
          const meta = stockItems.find((s) => s.id === it.item_id);
          return {
            item_id: it.item_id,
            item_name: meta?.name ?? it.item_id.slice(0, 8),
            unit_abbr: meta?.unit_abbr ?? 'unit',
            stock_mode: meta?.stock_mode ?? 'standard',
            quantity: Number(it.quantity),
            unit_price: Number(it.unit_price),
          };
        })
      : [],
  );
  const [cashText, setCashText] = useState(() =>
    existingTodaySale ? String(existingTodaySale.cash_amount) : '0',
  );
  const [onlineText, setOnlineText] = useState(() =>
    existingTodaySale ? String(existingTodaySale.online_amount) : '0',
  );
  const [otherText, setOtherText] = useState(() =>
    existingTodaySale ? String(existingTodaySale.other_amount) : '0',
  );
  const [description, setDescription] = useState(() => existingTodaySale?.description ?? '');
  const [search, setSearch] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const stockMap = new Map(stockItems.map((i) => [i.id, i]));
  const existingQtyByItem = new Map(
    (existingTodaySale?.items ?? []).map((it) => [it.item_id, Number(it.quantity)]),
  );

  const prevAdj = existingTodaySale
    ? Number(existingTodaySale.previous_day_adjustment)
    : yesterdayNextAdjustment;
  const prevReason = existingTodaySale
    ? existingTodaySale.previous_day_reason
    : yesterdayNextReason;

  const totals = computeSaleTotalsAndSplit({
    lines,
    prevAdjustment: prevAdj,
    cash: Number(cashText || '0'),
    online: Number(onlineText || '0'),
    other: Number(otherText || '0'),
    tolerance: paymentTolerance,
  });

  const filteredCatalog = stockItems.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      (item.name_hindi ?? '').toLowerCase().includes(q) ||
      item.category_name.toLowerCase().includes(q)
    );
  });

  const stockViolations = lines.filter((line) => {
    const st = stockMap.get(line.item_id);
    const maxAvail = computeEffectiveAvailableStock({
      currentStock: st?.quantity ?? 0,
      existingSaleQty: existingQtyByItem.get(line.item_id) ?? 0,
      stockMode: line.stock_mode,
      trackStock: Boolean(canteen?.track_stock),
    });
    return maxAvail !== null && line.quantity > maxAvail;
  });

  function addOrIncrementItem(item: ManagerStockRow) {
    setLines((prev) => {
      const existing = prev.find((l) => l.item_id === item.id);
      if (existing) {
        return prev.map((l) => (l.item_id === item.id ? { ...l, quantity: l.quantity + 1 } : l));
      }
      return [
        ...prev,
        {
          item_id: item.id,
          item_name: item.name,
          unit_abbr: item.unit_abbr,
          stock_mode: item.stock_mode,
          quantity: 1,
          unit_price: item.mrp,
        },
      ];
    });
  }

  function updateLineQty(itemId: string, qty: number) {
    setLines((prev) => prev.map((l) => (l.item_id === itemId ? { ...l, quantity: qty } : l)));
  }

  async function handleSave() {
    if (!canteen) return;
    setErrorMsg(null);
    if (!totals.isSplitValid) {
      setErrorMsg(
        `Payment split (${formatInrMoney(totals.paidTotal)}) must match Net Sale Total (${formatInrMoney(totals.saleTotal)}).`,
      );
      return;
    }
    try {
      await saveSale.mutateAsync({
        p_canteen_id: canteen.id,
        p_items: lines.map((l) => ({
          item_id: l.item_id,
          quantity: l.quantity,
          unit_price: l.unit_price,
        })),
        p_cash: Number(cashText || '0'),
        p_online: Number(onlineText || '0'),
        p_other: Number(otherText || '0'),
        p_description: description.trim() || null,
        p_prev_adjustment: existingTodaySale
          ? Number(existingTodaySale.previous_day_adjustment)
          : null,
        p_prev_reason: prevReason ?? null,
      });
      toast.success('Sale saved', `${formatInrMoney(totals.saleTotal)}`);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save sale.';
      if (msg.toLowerCase().includes('not authorized')) {
        await refreshProfile();
        const refreshedMsg =
          'Your assigned canteen changed on the server. Profile refreshed — please check the canteen and save again.';
        setErrorMsg(refreshedMsg);
        toast.error('Canteen updated', refreshedMsg);
        onClose();
        return;
      }
      setErrorMsg(msg);
      toast.error('Save failed', msg);
    }
  }

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title={existingTodaySale ? "Edit Today's Sale" : "Create Today's Sale"}
      subtitle={canteen?.name}
      snapPoints={['92%']}
      footer={
        <View style={styles.footer}>
          <Button
            title="Cancel"
            variant="secondary"
            onPress={onClose}
            style={{ flex: 1 }}
            disabled={saveSale.isPending}
          />
          <Button
            title={`Save Sale · ${formatInrMoney(totals.saleTotal)}`}
            size="primary"
            disabled={stockViolations.length > 0 || !totals.isSplitValid}
            loading={saveSale.isPending}
            onPress={() => void handleSave()}
            style={{ flex: 2 }}
          />
        </View>
      }
    >
      {errorMsg ? (
        <View
          style={[
            styles.errBox,
            { backgroundColor: theme.tokens.colors.danger.soft, borderColor: '#FECACA' },
          ]}
        >
          <Text variant="small" tone="danger">
            {errorMsg}
          </Text>
        </View>
      ) : null}

      <SearchBar
        value={search}
        onChangeText={setSearch}
        placeholder="Search item or Hindi name..."
      />

      <ChipRow>
        {filteredCatalog.slice(0, 20).map((item) => {
          const avail = computeEffectiveAvailableStock({
            currentStock: item.quantity,
            existingSaleQty: existingQtyByItem.get(item.id) ?? 0,
            stockMode: item.stock_mode,
            trackStock: Boolean(canteen?.track_stock),
          });
          return (
            <Chip
              key={item.id}
              label={`+ ${item.name} (${avail === null ? 'METER' : avail})`}
              selected={lines.some((l) => l.item_id === item.id)}
              onPress={() => addOrIncrementItem(item)}
            />
          );
        })}
      </ChipRow>

      {lines.map((line) => {
        const st = stockMap.get(line.item_id);
        const maxAvail = computeEffectiveAvailableStock({
          currentStock: st?.quantity ?? 0,
          existingSaleQty: existingQtyByItem.get(line.item_id) ?? 0,
          stockMode: line.stock_mode,
          trackStock: Boolean(canteen?.track_stock),
        });
        const exceeds = maxAvail !== null && line.quantity > maxAvail;
        const lineTotal = line.quantity * line.unit_price;

        return (
          <Card
            key={line.item_id}
            padding={12}
            style={exceeds ? { borderColor: theme.tokens.colors.danger.solid } : undefined}
          >
            <View style={styles.lineTop}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{line.item_name}</Text>
                <Text variant="caption" tone="secondary" tabular>
                  {formatInrMoney(line.unit_price)} / {line.unit_abbr}
                  {maxAvail !== null ? ` · max ${maxAvail}` : ' · meter'}
                </Text>
              </View>
              <Badge
                label={formatInrMoney(lineTotal)}
                tone={line.stock_mode === 'meter' ? 'info' : exceeds ? 'danger' : 'neutral'}
              />
            </View>

            <View style={styles.qtyRow}>
              <Stepper
                label={line.item_name}
                value={line.quantity}
                unit={line.unit_abbr}
                min={0.5}
                step={1}
                onChange={(next) => updateLineQty(line.item_id, next)}
              />
              <IconButton
                accessibilityLabel={`Remove ${line.item_name}`}
                onPress={() => setLines((prev) => prev.filter((x) => x.item_id !== line.item_id))}
                icon={<Trash2 size={16} color={theme.tokens.colors.danger.text} />}
              />
            </View>

            {exceeds ? (
              <Text variant="caption" tone="danger">
                Requested ({line.quantity}) exceeds effective stock ({maxAvail}).
              </Text>
            ) : null}
          </Card>
        );
      })}

      <SalePaymentReconciler
        itemsSubtotal={totals.itemsSubtotal}
        prevAdjustment={prevAdj}
        prevReason={prevReason}
        saleTotal={totals.saleTotal}
        paidTotal={totals.paidTotal}
        remainingDiff={totals.remainingDiff}
        isSplitValid={totals.isSplitValid}
        tolerance={paymentTolerance}
        cashText={cashText}
        onlineText={onlineText}
        otherText={otherText}
        onChangeCash={setCashText}
        onChangeOnline={setOnlineText}
        onChangeOther={setOtherText}
      />

      <Input
        label="Sale Note / Description"
        value={description}
        onChangeText={setDescription}
        placeholder="Optional remarks..."
      />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  errBox: { borderWidth: 1, padding: 10, borderRadius: 8 },
  lineTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  qtyRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  footer: { flexDirection: 'row', gap: 8 },
});
