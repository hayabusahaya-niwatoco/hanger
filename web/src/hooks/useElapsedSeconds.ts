import { useEffect, useState } from 'react';

/**
 * 非同期通信実行中に 0.1 秒刻みで経過秒数（0.0s）を更新するカスタムフック
 */
export function useElapsedSeconds(isRunning: boolean): number {
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  useEffect(() => {
    if (!isRunning) {
      setElapsedSeconds(0);
      return undefined;
    }

    const startedAt = performance.now();
    setElapsedSeconds(0);

    const timerId = window.setInterval(() => {
      const sec = (performance.now() - startedAt) / 1000;
      setElapsedSeconds(sec);
    }, 100);

    return () => {
      window.clearInterval(timerId);
    };
  }, [isRunning]);

  return elapsedSeconds;
}
