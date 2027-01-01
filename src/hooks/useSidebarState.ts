import { useCallback, useState } from "react";

const LEFT_SIDEBAR_STORAGE_KEY = "handbook_left_sidebar_open";
const RIGHT_SIDEBAR_STORAGE_KEY = "handbook_right_sidebar_open";

function readStoredBoolean(key: string, defaultValue: boolean): boolean {
  if (typeof window === "undefined") {
    return defaultValue;
  }

  try {
    const stored = window.localStorage.getItem(key);
    if (stored === "true") {
      return true;
    }
    if (stored === "false") {
      return false;
    }
  } catch {
    // Ignore localStorage errors (e.g. incognito/quota)
  }

  return defaultValue;
}

function usePersistedBoolean(
  key: string,
  defaultValue = true,
): [boolean, () => void] {
  const [value, setValue] = useState<boolean>(() =>
    readStoredBoolean(key, defaultValue),
  );

  const toggle = useCallback(() => {
    setValue((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(key, String(next));
      } catch {
        // Ignore localStorage errors (e.g. incognito/quota)
      }
      return next;
    });
  }, [key]);

  return [value, toggle];
}

export function useLeftSidebarState() {
  return usePersistedBoolean(LEFT_SIDEBAR_STORAGE_KEY, true);
}

export function useRightSidebarState() {
  return usePersistedBoolean(RIGHT_SIDEBAR_STORAGE_KEY, true);
}
