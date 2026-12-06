import type { InboxFile } from '../types/models.ts';

export interface InboxQueueState {
  pendingFiles: InboxFile[];
  totalLoaded: number;
  importedCount: number;
  skippedCount: number;
  hasLoadedOnce: boolean;
}

export const INITIAL_INBOX_QUEUE_STATE: InboxQueueState = {
  pendingFiles: [],
  totalLoaded: 0,
  importedCount: 0,
  skippedCount: 0,
  hasLoadedOnce: false,
};

export function createLoadedInboxQueue(files: readonly InboxFile[]): InboxQueueState {
  return {
    pendingFiles: files.map((f) => ({ ...f })),
    totalLoaded: files.length,
    importedCount: 0,
    skippedCount: 0,
    hasLoadedOnce: true,
  };
}

export function advanceInboxQueue(
  state: InboxQueueState,
  outcome: 'imported' | 'skipped'
): InboxQueueState {
  if (state.pendingFiles.length === 0) {
    return state;
  }
  const [, ...rest] = state.pendingFiles;
  return {
    ...state,
    pendingFiles: rest,
    importedCount:
      outcome === 'imported' ? state.importedCount + 1 : state.importedCount,
    skippedCount:
      outcome === 'skipped' ? state.skippedCount + 1 : state.skippedCount,
  };
}

/**
 * 現在のキュー進行表示（例: `1 / 5 件`、残り件数）を計算する純粋関数
 */
export function getInboxQueueProgress(state: InboxQueueState): {
  currentIndexOneBased: number;
  totalCount: number;
  remainingCount: number;
  processedCount: number;
  progressLabel: string;
  percent: number;
} {
  const remainingCount = state.pendingFiles.length;
  const processedCount = state.importedCount + state.skippedCount;
  const totalCount = Math.max(state.totalLoaded, processedCount + remainingCount);
  const currentIndexOneBased =
    remainingCount > 0
      ? Math.min(totalCount, processedCount + 1)
      : totalCount;
  const percent =
    totalCount > 0 ? Math.min(100, Math.round((processedCount / totalCount) * 100)) : 0;

  return {
    currentIndexOneBased,
    totalCount,
    remainingCount,
    processedCount,
    progressLabel:
      totalCount > 0 ? `${currentIndexOneBased} / ${totalCount} 件` : '0 / 0 件',
    percent,
  };
}
