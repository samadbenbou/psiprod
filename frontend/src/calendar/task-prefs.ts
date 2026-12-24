const KEY = "psi_tasks";

/** What the Tasks page shows when it opens: only my tasks, and the finished ones. Kept on this device. */
export type TaskPrefs = { mine: boolean; done: boolean };

export function taskPrefs(): TaskPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}") as Partial<TaskPrefs> | null;
    return { mine: v?.mine === true, done: v?.done === true };
  } catch {
    return { mine: false, done: false };
  }
}

export function saveTaskPrefs(v: TaskPrefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    /* private mode */
  }
}
