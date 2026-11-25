import { createContext, useContext } from 'react';

export const RecordSectionContext = createContext(null);

export function useRecordSection() {
  return useContext(RecordSectionContext);
}
