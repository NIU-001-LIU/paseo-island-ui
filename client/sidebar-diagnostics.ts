const toggle = '[data-testid="workspace-explorer-toggle"]';
const storageKey = "island-paseo:sidebar-lag";
const enabledKey = "island-paseo:sidebar-lag-enabled";
const lagMs = 50;
const windowMs = 650;
const layoutRegions = '[data-testid="workspace-tabs-row"], [data-testid="workspace-explorer-sidebar"], [data-testid="agent-chat-scroll"]';

type Frame = PerformanceEntry & {
  blockingDuration?: number;
  renderStart?: number;
  styleAndLayoutStart?: number;
  styleDuration?: number;
  layoutDuration?: number;
  scripts?: readonly {
    duration: number;
    forcedStyleAndLayoutDuration: number;
    invokerType: string;
    sourceURL: string;
    sourceFunctionName: string;
    sourceCharPosition: number;
  }[];
};

function frameReport(frame: Frame, start: number) {
  const scripts = frame.scripts ?? [];
  return {
    offsetMs: Math.round(frame.startTime - start),
    durationMs: Math.round(frame.duration),
    blockingMs: Math.round(frame.blockingDuration ?? frame.duration),
    renderMs: frame.renderStart ? Math.round(frame.startTime + frame.duration - frame.renderStart) : null,
    layoutAndPaintMs: frame.styleAndLayoutStart ? Math.round(frame.startTime + frame.duration - frame.styleAndLayoutStart) : null,
    styleMs: frame.styleDuration === undefined ? null : Math.round(frame.styleDuration),
    layoutMs: frame.layoutDuration === undefined ? null : Math.round(frame.layoutDuration),
    forcedLayoutMs: Math.round(scripts.reduce((sum, script) => sum + (script.forcedStyleAndLayoutDuration ?? 0), 0)),
    scripts: [...scripts].sort((a, b) => b.duration - a.duration).slice(0, 4).map((script) => ({
      durationMs: Math.round(script.duration),
      forcedLayoutMs: Math.round((script.forcedStyleAndLayoutDuration ?? 0)),
      invokerType: /^[a-z-]{1,32}$/.test(script.invokerType) ? script.invokerType : null,
      // Keep bundle names and symbol positions only, without URLs or DOM attributes.
      bundle: /(?:^|\/)([\w.-]{1,128}\.m?js)(?:[?#]|$)/.exec(script.sourceURL)?.[1] ?? null,
      function: /^[\w$]{1,64}$/.test(script.sourceFunctionName) ? script.sourceFunctionName : null,
      position: script.sourceCharPosition,
    })),
  };
}

type LayoutRead = { offsetMs: number; durationMs: number; region: string | null; stack: string[] };

// Some Electron frames report no script attribution. Time synchronous layout reads only during this click.
function watchLayoutReads(start: number, reads: LayoutRead[]): () => void {
  const original = Element.prototype.getBoundingClientRect;
  function measured(this: Element) {
    const before = performance.now();
    const bounds = original.call(this);
    const duration = performance.now() - before;
    if (duration >= 8 && reads.length < 4) {
      const stack = [...(new Error().stack ?? "").matchAll(/\b([\w.-]+\.m?js:\d+:\d+)\b/g)].slice(0, 5).map((entry) => entry[1]!);
      reads.push({ offsetMs: Math.round(before - start), durationMs: Math.round(duration),
        region: this.closest(layoutRegions)?.getAttribute("data-testid") ?? null, stack });
    }
    return bounds;
  }
  Element.prototype.getBoundingClientRect = measured;
  return () => {
    if (Element.prototype.getBoundingClientRect === measured) Element.prototype.getBoundingClientRect = original;
  };
}

function startSidebarLagMonitor(): () => void {
  if (typeof PerformanceObserver === "undefined") return () => {};
  const types = PerformanceObserver.supportedEntryTypes;
  const source = types.includes("long-animation-frame") ? "long-animation-frame" : "longtask";
  if (!types.includes(source)) return () => {};

  type Click = {
    at: string; start: number; handled: number; action: "open" | "close";
    island: boolean; firstFrameMs: number | null; frameRequest: number; timer: ReturnType<typeof setTimeout>;
    frames: Frame[]; reads: LayoutRead[]; stopLayout: () => void; event?: PerformanceEventTiming;
  };
  let active: Click | undefined;
  let previousFrame: Frame | undefined;

  function collect(entries: PerformanceEntry[]) {
    for (const entry of entries) {
      if (entry.entryType === source) {
        previousFrame = entry;
        if (active && entry.startTime < active.handled + windowMs && entry.startTime + entry.duration >= active.start) {
          active.frames.push(entry);
        }
      } else if (active && entry.name === "click" && Math.abs(entry.startTime - active.start) <= 10) {
        active.event = entry as PerformanceEventTiming;
      }
    }
  }

  const frames = new PerformanceObserver((list) => collect(list.getEntries()));
  const events = new PerformanceObserver((list) => collect(list.getEntries()));
  frames.observe({ type: source });
  const eventOptions = { type: "event", durationThreshold: 32 };
  if (types.includes("event")) events.observe(eventOptions);

  function finish(cutOff = Infinity) {
    if (!active) return;
    collect(frames.takeRecords());
    collect(events.takeRecords());
    const click = active;
    active = undefined;
    clearTimeout(click.timer);
    cancelAnimationFrame(click.frameRequest);
    click.stopLayout();
    const inputMs = Math.round(Math.max(0, (click.event?.processingStart ?? click.handled) - click.start));
    const eventMs = click.event ? Math.round(click.event.duration) : null;
    const relevant = click.frames.filter((frame) => frame.startTime < cutOff);
    if (Math.max(inputMs, eventMs ?? 0, click.firstFrameMs ?? 0) < lagMs && !relevant.length) return;

    const report = {
      at: click.at, action: click.action, island: click.island, source,
      inputMs, eventMs, firstFrameMs: click.firstFrameMs,
      handlerMs: click.event ? Math.round(click.event.processingEnd - click.event.processingStart) : null,
      layoutReads: click.reads,
      frames: relevant.sort((a, b) => b.duration - a.duration).slice(0, 6).map((frame) => frameReport(frame, click.start)),
    };
    const recent = [...readSidebarLag().slice(-19), report];
    try {
      localStorage.setItem(storageKey, JSON.stringify(recent));
    } catch {
      // The desktop profile may disable local storage.
    }
  }

  function onClick(event: MouseEvent) {
    if (document.hidden || !event.isTrusted || !(event.target instanceof Element)) return;
    const expanded = event.target.closest(toggle)?.getAttribute("aria-expanded");
    if (expanded !== "true" && expanded !== "false") return;
    finish(event.timeStamp);
    const handled = performance.now();
    const start = event.timeStamp;
    const reads: LayoutRead[] = [];
    const click: Click = active = {
      at: new Date().toISOString(), start, handled, action: expanded === "true" ? "close" : "open",
      island: document.documentElement.hasAttribute("data-island-paseo-standalone-theme"),
      firstFrameMs: null, frames: previousFrame && previousFrame.startTime + previousFrame.duration >= start ? [previousFrame] : [],
      reads, stopLayout: watchLayoutReads(start, reads),
      frameRequest: requestAnimationFrame(() => {
        click.firstFrameMs = Math.round(performance.now() - start);
        click.stopLayout();
      }),
      timer: setTimeout(() => finish(), windowMs),
    };
  }

  document.addEventListener("click", onClick, { capture: true, passive: true });
  return () => {
    document.removeEventListener("click", onClick, true);
    finish();
    frames.disconnect();
    events.disconnect();
  };
}

function readSidebarLag(): unknown[] {
  try {
    const reports: unknown = JSON.parse(localStorage.getItem(storageKey) ?? "[]");
    return Array.isArray(reports) ? reports : [];
  } catch {
    return [];
  }
}

export function createSidebarDiagnostics() {
  let enabled = false;
  try {
    enabled = localStorage.getItem(enabledKey) === "1";
  } catch {
    // A restricted profile can still start recording from settings.
  }
  let stop = enabled ? startSidebarLagMonitor() : undefined;

  return {
    get enabled() { return enabled; },
    setEnabled(next: boolean) {
      if (next === enabled) return;
      stop?.();
      enabled = next;
      stop = enabled ? startSidebarLagMonitor() : undefined;
      try {
        localStorage.setItem(enabledKey, enabled ? "1" : "0");
      } catch {
        // The current window keeps using the selected mode.
      }
    },
    export() {
      const url = URL.createObjectURL(new Blob([JSON.stringify({ recent: readSidebarLag() }, null, 2)], {
        type: "application/json",
      }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "island-sidebar-lag.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    },
    stop() { stop?.(); },
  };
}
