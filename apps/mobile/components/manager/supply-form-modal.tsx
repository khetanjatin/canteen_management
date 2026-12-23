import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Trash2 } from 'lucide-react-native';
import type { Canteen } from '@gla-canteen/shared';
import {
  Badge,
  BottomSheet,
  Button,
  Card,
  Chip,
  ChipRow,
  IconButton,
  ListRow,
  SearchBar,
  Stepper,
  Text,
  useToast,
} from '@/components/ui';
import { useCreateSupplyMutation } from '@/hooks/use-manager-queries';
import {
  computeSupplyValidationHint,
  type CatalogItemView,
  type ManagerStockRow,
} from '@/lib/manager-helpers';
import { useAppTheme } from '@/lib/theme';

interface DraftSupplyItem {
  item: CatalogItemView;
  quantity: number;
}

export function SupplyFormModal({
  visible,
  toCanteen,
  canteens,
  stockItems,
  onlyMainSource = false,
  onClose,
}: {
  visible: boolean;
  toCanteen: Canteen | null | undefined;
  canteens: readonly Canteen[];
  stockItems: readonly ManagerStockRow[];
  onlyMainSource?: boolean;
  onClose: () => void;
}) {
  const theme = useAppTheme();
  const toast = useToast();
  const sources = canteens.filter(
    (c) => c.id !== toCanteen?.id && c.is_active && (!onlyMainSource || c.type === 'main'),
  );
  const defaultSourceId = sources.find((c) => c.type === 'main')?.id ?? sources[0]?.id ?? '';

  const [fromCanteenId, setFromCanteenId] = useState(defaultSourceId);
  const [search, setSearch] = useState('');
  const [selectedItemId, setSelectedItemId] = useState(stockItems[0]?.id ?? '');
  const [qty, setQty] = useState(1);
  const [cart, setCart] = useState<DraftSupplyItem[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const createSupply = useCreateSupplyMutation(toCanteen?.id ?? '');
  const activeFromId = fromCanteenId || defaultSourceId;

  const filteredItems = stockItems.filter((item) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      item.name.toLowerCase().includes(q) ||
      (item.name_hindi ?? '').toLowerCase().includes(q) ||
      item.category_name.toLowerCase().includes(q)
    );
  });

  const activeItem =
    stockItems.find((i) => i.id === selectedItemId) ?? filteredItems[0] ?? stockItems[0] ?? null;

  const validation = activeItem
    ? computeSupplyValidationHint({
        quantity: qty,
        currentStock: activeItem.quantity,
        stockMode: activeItem.stock_mode,
        trackStock: Boolean(toCanteen?.track_stock),
      })
    : { valid: false, warning: 'Select an item.' };

  function handleAddLine() {
    setErrorMsg(null);
    if (!activeItem || !validation.valid) {
      setErrorMsg(validation.warning ?? 'Enter a valid non-zero quantity.');
      return;
    }
    setCart((prev) => [...prev, { item: activeItem, quantity: qty }]);
    setQty(1);
  }

  async function handleSubmit() {
    if (!toCanteen || !activeFromId || cart.length === 0) return;
    setErrorMsg(null);
    try {
      await createSupply.mutateAsync({
        p_from: activeFromId,
        p_to: toCanteen.id,
        p_items: cart.map((c) => ({
          item_id: c.item.id,
          quantity: c.quantity,
        })),
      });
      toast.success('Supply recorded', `${cart.length} line item(s) saved.`);
      setCart([]);
      setSearch('');
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Supply submission rejected.';
      setErrorMsg(msg);
      toast.error('Supply rejected', msg);
    }
  }

  return (
    <BottomSheet
      open={visible}
      onClose={onClose}
      title="Create / Append Supply"
      subtitle={`To ${toCanteen?.name ?? 'Canteen'} · Append-only ledger`}
      snapPoints={['92%']}
      footer={
        <View style={styles.footer}>
          <Button
            title="Cancel"
            variant="secondary"
            onPress={onClose}
            style={{ flex: 1 }}
            disabled={createSupply.isPending}
          />
          <Button
            title={`Submit Supply (${cart.length})`}
            size="primary"
            disabled={cart.length === 0 || !activeFromId}
            loading={createSupply.isPending}
            onPress={() => void handleSubmit()}
            style={{ flex: 2 }}
          />
        </View>
      }
    >
      <View
        style={[
          styles.ruleBox,
          {
            backgroundColor: theme.tokens.colors.warning.soft,
            borderColor: '#FDE68A',
            borderRadius: theme.tokens.radii.md,
          },
        ]}
      >
        <Text variant="caption" tone="warning" style={{ fontWeight: '600' }}>
          NEGATIVE CORRECTION RULES
        </Text>
        <Text variant="small" tone="secondary">
          Step below 0 (e.g. -2) for excess supply corrections. Standard stock cannot fall below 0.
        </Text>
      </View>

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

      <Text variant="small" tone="secondary">
        Source Canteen
      </Text>
      <ChipRow>
        {sources.map((src) => (
          <Chip
            key={src.id}
            label={src.name}
            selected={src.id === activeFromId}
            onPress={() => setFromCanteenId(src.id)}
          />
        ))}
      </ChipRow>

      <SearchBar value={search} onChangeText={setSearch} placeholder="Search catalog item..." />

      <ChipRow>
        {filteredItems.slice(0, 20).map((item) => (
          <Chip
            key={item.id}
            label={`${item.name} (${item.quantity})`}
            selected={item.id === activeItem?.id}
            onPress={() => setSelectedItemId(item.id)}
          />
        ))}
      </ChipRow>

      {activeItem ? (
        <Card padding={14}>
          <View style={styles.itemHead}>
            <Text variant="bodyStrong" style={{ flex: 1 }}>
              {activeItem.name}
            </Text>
            <Badge label={`Stock: ${activeItem.quantity} ${activeItem.unit_abbr}`} />
          </View>

          <View style={styles.qtyField}>
            <Text variant="small" tone="secondary">
              Quantity (+ supply / - corr.)
            </Text>
            <Stepper
              label={activeItem.name}
              value={qty}
              allowNegative
              unit={activeItem.unit_abbr}
              onChange={setQty}
            />
          </View>

          {qty < 0 ? <Badge label="Negative correction entry" tone="warning" /> : null}

          {validation.warning ? (
            <Text variant="caption" tone="danger">
              {validation.warning}
            </Text>
          ) : null}

          <Button title="Add Line to Supply" variant="secondary" onPress={handleAddLine} />
        </Card>
      ) : null}

      {cart.length > 0 ? (
        <Card padding={14}>
          <Text variant="title">Lines Ready ({cart.length})</Text>
          {cart.map((c, idx) => (
            <View
              key={`${c.item.id}:${idx}`}
              style={[
                styles.cartRow,
                idx < cart.length - 1
                  ? { borderBottomWidth: 1, borderBottomColor: theme.tokens.colors.border }
                  : undefined,
              ]}
            >
              <View style={{ flex: 1 }}>
                <ListRow
                  title={c.item.name}
                  subtitle={`${c.quantity > 0 ? `+${c.quantity}` : c.quantity} ${c.item.unit_abbr}`}
                  badge={c.quantity < 0 ? <Badge label="Correction" tone="warning" /> : undefined}
                />
              </View>
              <IconButton
                accessibilityLabel={`Remove ${c.item.name}`}
                onPress={() => setCart((p) => p.filter((_, i) => i !== idx))}
                icon={<Trash2 size={15} color={theme.tokens.colors.danger.text} />}
              />
            </View>
          ))}
        </Card>
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  ruleBox: { borderWidth: 1, padding: 10, gap: 4 },
  errBox: { borderWidth: 1, padding: 10, borderRadius: 8 },
  itemHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  qtyField: {
    gap: 6,
  },
  cartRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  footer: { flexDirection: 'row', gap: 8 },
});
