import { createContext, useContext } from 'react';

export const InBottomSheetContext = createContext(false);

export function useInBottomSheet(): boolean {
  return useContext(InBottomSheetContext);
}
