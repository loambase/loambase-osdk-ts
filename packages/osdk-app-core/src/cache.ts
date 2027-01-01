type Listener = () => void;

/**
 * 极简按对象名索引的内存订阅缓存（零第三方状态库依赖），
 * Action 执行或审批提交成功后调用 `invalidateObjects([...])` 自动刷新关联查询与指标。
 */
export class LoambaseCache {
  private readonly listenersByObject = new Map<string, Set<Listener>>();
  private readonly globalListeners = new Set<Listener>();
  private version = 0;

  getVersion(): number {
    return this.version;
  }

  subscribe(objectName: string, listener: Listener): () => void {
    let set = this.listenersByObject.get(objectName);
    if (!set) {
      set = new Set();
      this.listenersByObject.set(objectName, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.listenersByObject.delete(objectName);
      }
    };
  }

  subscribeAll(listener: Listener): () => void {
    this.globalListeners.add(listener);
    return () => {
      this.globalListeners.delete(listener);
    };
  }

  invalidateObjects(objectNames: string[]): void {
    this.version += 1;
    const called = new Set<Listener>();
    for (const name of objectNames) {
      if (!name) continue;
      if (name === '*') {
        this.invalidateAll();
        return;
      }
      const set = this.listenersByObject.get(name);
      if (set) {
        for (const fn of set) {
          if (!called.has(fn)) {
            called.add(fn);
            try {
              fn();
            } catch {
              // ignore subscriber errors
            }
          }
        }
      }
    }
    for (const fn of this.globalListeners) {
      if (!called.has(fn)) {
        called.add(fn);
        try {
          fn();
        } catch {
          // ignore
        }
      }
    }
  }

  invalidateAll(): void {
    this.version += 1;
    const called = new Set<Listener>();
    for (const set of this.listenersByObject.values()) {
      for (const fn of set) {
        if (!called.has(fn)) {
          called.add(fn);
          try {
            fn();
          } catch {
            // ignore
          }
        }
      }
    }
    for (const fn of this.globalListeners) {
      if (!called.has(fn)) {
        called.add(fn);
        try {
          fn();
        } catch {
          // ignore
        }
      }
    }
  }
}
