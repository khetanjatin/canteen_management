import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import type { Canteen } from '@gla-canteen/shared';
import { CanteenPickerSheet } from '@/components/admin/canteen-picker-sheet';
import { useCanteensQuery } from '@/hooks/use-canteen-queries';
import { getDefaultAdminCanteenId } from '@/lib/admin-helpers';
import { useAuth } from '@/providers/auth-provider';

interface AdminCanteenContextValue {
  canteens: Canteen[];
  selectedCanteenId: string | null;
  selectedCanteen: Canteen | null;
  canSwitchCanteen: boolean;
  setSelectedCanteenId: (canteenId: string) => void;
  openPicker: () => void;
  isFetching: boolean;
  refetchCanteens: () => Promise<unknown>;
}

const AdminCanteenContext = createContext<AdminCanteenContextValue | null>(null);

export function AdminCanteenProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth();
  const canteensQuery = useCanteensQuery();
  const [explicitCanteenId, setExplicitCanteenId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);

  const canSwitchCanteen = profile?.role !== 'manager' || !profile?.canteen_id;

  const value = useMemo<AdminCanteenContextValue>(() => {
    const canteens = canteensQuery.data ?? [];
    const resolvedId =
      profile?.role === 'manager' && profile.canteen_id
        ? profile.canteen_id
        : explicitCanteenId && canteens.some((c) => c.id === explicitCanteenId)
          ? explicitCanteenId
          : getDefaultAdminCanteenId(canteens);
    const selectedCanteen = canteens.find((c) => c.id === resolvedId) ?? null;

    return {
      canteens,
      selectedCanteenId: resolvedId,
      selectedCanteen,
      canSwitchCanteen,
      setSelectedCanteenId: setExplicitCanteenId,
      openPicker: () => setPickerOpen(true),
      isFetching: canteensQuery.isFetching,
      refetchCanteens: canteensQuery.refetch,
    };
  }, [
    canSwitchCanteen,
    canteensQuery.data,
    canteensQuery.isFetching,
    canteensQuery.refetch,
    explicitCanteenId,
    profile,
  ]);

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
