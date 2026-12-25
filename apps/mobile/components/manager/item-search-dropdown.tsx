import { Check, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Badge, SearchBar, Text } from '@/components/ui';
import { hapticSelection } from '@/lib/haptics';
import type { ManagerStockRow } from '@/lib/manager-helpers';
import { useAppTheme } from '@/lib/theme';

export interface ItemSearchDropdownProps {
  items: readonly ManagerStockRow[];
  placeholder?: string;
  selectedIds?: ReadonlySet<string>;
  getRightLabel?: (item: ManagerStockRow) => string;
  onSelectItem: (item: ManagerStockRow) => void;
}

export function ItemSearchDropdown({
  items,
  placeholder = 'Search item or Hindi name...',
  selectedIds,
  getRightLabel,
  onSelectItem,
}: ItemSearchDropdownProps) {
  const theme = useAppTheme();
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items.slice(0, 40);
    return items
      .filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          (item.name_hindi ?? '').toLowerCase().includes(q) ||
          item.category_name.toLowerCase().includes(q),
      )
      .slice(0, 40);
  }, [items, search]);

  const showList = open || search.trim().length > 0;

  return (
    <View style={styles.wrap}>
      <View style={styles.searchRow}>
        <View style={styles.searchFlex}>
          <SearchBar
            value={search}
            onChangeText={(text) => {
              setSearch(text);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            placeholder={placeholder}
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={showList ? 'Collapse item dropdown' : 'Open item dropdown'}
          onPress={() => {
            hapticSelection();
            setOpen((prev) => !prev);
          }}
          style={({ pressed }) => [
            styles.toggleBtn,
            {
              backgroundColor: theme.tokens.colors.surface,
              borderColor: theme.tokens.colors.border,
              borderRadius: theme.tokens.radii.md,
              opacity: pressed ? 0.75 : 1,
            },
          ]}
        >
          {showList ? (
            <ChevronUp size={18} color={theme.tokens.colors.textSecondary} />
          ) : (
            <ChevronDown size={18} color={theme.tokens.colors.textSecondary} />
          )}
        </Pressable>
      </View>

      {showList ? (
        <View
          style={[
            styles.dropdown,
            {
              backgroundColor: theme.tokens.colors.background,
              borderColor: theme.tokens.colors.border,
              borderRadius: theme.tokens.radii.md,
            },
          ]}
        >
          <View
            style={[
              styles.dropdownHead,
              {
                backgroundColor: theme.tokens.colors.surface,
                borderBottomColor: theme.tokens.colors.border,
              },
            ]}
          >
            <Text variant="caption" tone="secondary">
              {filtered.length} matching {filtered.length === 1 ? 'item' : 'items'}
            </Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setSearch('');
                setOpen(false);
              }}
              hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
            >
              <Text variant="caption" tone="accent" style={{ fontWeight: '600' }}>
                Close
              </Text>
            </Pressable>
          </View>

          {filtered.length === 0 ? (
            <View style={styles.emptyRow}>
              <Text variant="small" tone="secondary">
                No items matching &quot;{search.trim()}&quot;.
              </Text>
            </View>
          ) : (
            <ScrollView
              nestedScrollEnabled
              keyboardShouldPersistTaps="handled"
              style={styles.listScroll}
            >
              {filtered.map((item, idx) => {
                const isSelected = Boolean(selectedIds?.has(item.id));
                const rightLabel = getRightLabel
                  ? getRightLabel(item)
                  : `${item.quantity} ${item.unit_abbr}`;
                return (
                  <Pressable
                    key={item.id}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${item.name}`}
                    onPress={() => {
                      hapticSelection();
                      onSelectItem(item);
                      setSearch('');
                      setOpen(false);
                    }}
                    style={({ pressed }) => [
                      styles.optionRow,
                      idx < filtered.length - 1
                        ? {
                            borderBottomWidth: 1,
                            borderBottomColor: theme.tokens.colors.border,
                          }
                        : undefined,
                      isSelected
                        ? { backgroundColor: theme.tokens.colors.accent.soft }
                        : pressed
                          ? { backgroundColor: theme.tokens.colors.subtle }
                          : undefined,
                    ]}
                  >
                    <View style={styles.optionText}>
                      <Text variant="bodyStrong" numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text variant="caption" tone="secondary" numberOfLines={1}>
                        {item.category_name}
                        {item.name_hindi ? ` · ${item.name_hindi}` : ''}
                      </Text>
                    </View>
                    <View style={styles.optionRight}>
                      <Badge label={rightLabel} tone={isSelected ? 'accent' : 'neutral'} />
                      {isSelected ? (
                        <Check size={15} color={theme.tokens.colors.accent.solid} />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchFlex: { flex: 1 },
  toggleBtn: {
    width: 42,
    height: 40,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dropdown: {
    borderWidth: 1,
    overflow: 'hidden',
  },
  dropdownHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderBottomWidth: 1,
  },
  listScroll: {
    maxHeight: 230,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 10,
  },
  optionText: { flex: 1, gap: 2 },
  optionRight: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  emptyRow: { padding: 14, alignItems: 'center' },
});
