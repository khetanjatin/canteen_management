import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Canteen } from '@gla-canteen/shared';
import { CanteenPickerSheet } from '@/components/admin/canteen-picker-sheet';
import { useCanteensQuery } from '@/hooks/use-canteen-queries';
import { getDefaultAdminCanteenId } from '@/lib/admin-helpers';

interface AdminCanteenContextValue {
  canteens: Canteen[];
  selectedCanteenId: string | null;
  selectedCanteen: Canteen | null;
  setSelectedCanteenId: (canteenId: string) => void;
  openPicker: () => void;
  isFetching: boolean;
  refetchCanteens: () => Promise<unknown>;
}

const AdminCanteenContext = createContext<AdminCanteenContextValue | null>(null);

export function AdminCanteenProvider({ children }: { children: ReactNode }) {
  const canteensQuery = useCanteensQuery();
  const [explicitCanteenId, setExplicitCanteenId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const value = useMemo<AdminCanteenContextValue>(() => {
    const canteens = canteensQuery.data ?? [];
    const fallbackId = getDefaultAdminCanteenId(canteens);
    const resolvedId =
      explicitCanteenId && canteens.some((c) => c.id === explicitCanteenId)
        ? explicitCanteenId
        : fallbackId;
    const selectedCanteen = canteens.find((c) => c.id === resolvedId) ?? null;

    return {
      canteens,
      selectedCanteenId: resolvedId,
      selectedCanteen,
      setSelectedCanteenId: setExplicitCanteenId,
      openPicker: () => setPickerOpen(true),
      isFetching: canteensQuery.isFetching,
      refetchCanteens: canteensQuery.refetch,
    };
  }, [canteensQuery.data, canteensQuery.isFetching, canteensQuery.refetch, explicitCanteenId]);

  return (
    <AdminCanteenContext.Provider value={value}>
      {children}
      <CanteenPickerSheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        canteens={value.canteens}
        selectedCanteenId={value.selectedCanteenId}
        onSelectCanteen={value.setSelectedCanteenId}
      />
    </AdminCanteenContext.Provider>
  );
}

export function useAdminCanteen(): AdminCanteenContextValue {
  const ctx = useContext(AdminCanteenContext);
  if (!ctx) {
    throw new Error('useAdminCanteen must be used inside AdminCanteenProvider');
  }
  return ctx;
}
