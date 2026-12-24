import { createContext, useContext } from 'react';
import type { InputIssue } from '../../models/types';

export const InputIssueContext = createContext<InputIssue | undefined>(undefined);

export function useFieldIssue(id: string) {
  const issue = useContext(InputIssueContext);
  return issue?.field === id ? issue.message : undefined;
}
