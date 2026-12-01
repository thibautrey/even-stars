import { useState, useEffect, useRef, useCallback } from 'react';

// Debug logging system
interface LogEntry {
  id: number;
  timestamp: Date;
  type: 'console' | 'sdk' | 'event' | 'error' | 'info';
  message: string;
  details?: string;
}

let logIdCounter = 0;
const MAX_LOGS = 500;
let debugConsoleInitialized = false;

// Global log storage
const globalLogs: LogEntry[] = [];

// Capture console.log, console.error, console.warn
const originalLog = console.log;
const originalError = console.error;
const originalWarn = console.warn;

function formatError(err: Error): string {
  const extraEntries = Object.entries(err).filter(
    ([key]) => key !== 'name' && key !== 'message' && key !== 'stack',
  );
  const extra =
    extraEntries.length > 0
      ? ` ${JSON.stringify(Object.fromEntries(extraEntries))}`
      : '';

  if (err.stack) {
    return `${err.name}: ${err.message}${extra}\n${err.stack}`;
  }

  return `${err.name}: ${err.message}${extra}`;
}

function formatValue(val: unknown): string {
  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (val instanceof Error) {
    return formatError(val);
  }
  if (typeof val === 'object') {
    try {
      return JSON.stringify(val);
    } catch {
      return String(val);
    }
  }
  return String(val);
}

function addLog(
  type: LogEntry['type'],
  message: string,
  details?: string,
): void {
  const entry: LogEntry = {
    id: ++logIdCounter,
    timestamp: new Date(),
    type,
    message,
    details,
  };
  globalLogs.push(entry);
  if (globalLogs.length > MAX_LOGS) {
    globalLogs.shift();
  }
  // Trigger re-render if listener is set
  if (onNewLog) onNewLog(entry);
}

// Override console methods
console.log = (...args: unknown[]) => {
  originalLog.apply(console, args);
  addLog('console', args.map((a) => formatValue(a)).join(' '));
};

console.error = (...args: unknown[]) => {
  originalError.apply(console, args);
  addLog('error', args.map((a) => formatValue(a)).join(' '));
};

console.warn = (...args: unknown[]) => {
  originalWarn.apply(console, args);
  addLog('info', args.map((a) => formatValue(a)).join(' '));
};

// Expose SDK logging function
export function logSDK(message: string, details?: string): void {
  addLog('sdk', message, details);
}

// Expose event logging function
export function logEvent(message: string, details?: string): void {
  addLog('event', message, details);
}

let onNewLog: ((entry: LogEntry) => void) | null = null;

function formatTimestamp(date: Date): string {
  return (
    date.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }) +
    '.' +
    String(date.getMilliseconds()).padStart(3, '0')
  );
}

export function DebugConsole() {
  const [isOpen, setIsOpen] = useState(false);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [newLogCount, setNewLogCount] = useState(0);
  const [autoScroll, setAutoScroll] = useState(true);
  const logsEndRef = useRef<HTMLDivElement>(null);
  const debugContentRef = useRef<HTMLDivElement>(null);

  // Subscribe to new logs
  useEffect(() => {
    onNewLog = (_entry: LogEntry) => {
      setLogs([...globalLogs]);
      if (!isOpen) {
        setNewLogCount((c) => c + 1);
      }
    };
    setLogs([...globalLogs]);
    if (!debugConsoleInitialized) {
      debugConsoleInitialized = true;
    }

    return () => {
      onNewLog = null;
    };
  }, [isOpen]);

  // Auto-scroll to bottom when logs change
  useEffect(() => {
    if (autoScroll && logsEndRef.current) {
      logsEndRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [logs.length, autoScroll]);

  const handleScroll = useCallback(() => {
    if (!debugContentRef.current) return;
    const { scrollTop, scrollHeight, clientHeight } = debugContentRef.current;
    const isAtBottom = scrollHeight - scrollTop - clientHeight < 50;
    setAutoScroll(isAtBottom);
  }, []);

  const handleClear = useCallback(() => {
    globalLogs.length = 0;
    setLogs([]);
  }, []);

  const handleCopy = useCallback(async () => {
    const text = logs
      .map((log) => {
        const timestamp = formatTimestamp(log.timestamp);
        let line = `${timestamp} [${log.type.toUpperCase()}] ${log.message}`;
        if (log.details) {
          line += `\n  ${log.details}`;
        }
        return line;
      })
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
    } catch (err) {
      console.error('Failed to copy logs:', err);
    }
  }, [logs]);

  const getLogIcon = (type: LogEntry['type']) => {
    switch (type) {
      case 'sdk':
        return '📡';
      case 'event':
        return '📨';
      case 'error':
        return '❌';
      case 'info':
        return 'ℹ️';
      default:
        return '📝';
    }
  };

  const getLogClass = (type: LogEntry['type']) => {
    switch (type) {
      case 'sdk':
        return 'debug-log-sdk';
      case 'event':
        return 'debug-log-event';
      case 'error':
        return 'debug-log-error';
      case 'info':
        return 'debug-log-info';
      default:
        return 'debug-log-console';
    }
  };

  if (!isOpen) {
    return (
      <button className="debug-toggle" onClick={() => setIsOpen(true)}>
        Debug {newLogCount > 0 && <span className="debug-badge">{newLogCount}</span>}
      </button>
    );
  }

  return (
    <div className="debug-container">
      <div className="debug-header">
        <span className="debug-title">Even Stars Debug Console</span>
        <div className="debug-actions">
          <button className="debug-btn" onClick={handleCopy} title="Copy all logs">
            Copy
          </button>
          <button className="debug-btn" onClick={handleClear} title="Clear logs">
            Clear
          </button>
          {!autoScroll && (
            <button
              className="debug-btn debug-btn-highlight"
              onClick={() => setAutoScroll(true)}
              title="Resume auto-scroll"
            >
              ↓ Auto
            </button>
          )}
          <button className="debug-btn debug-btn-close" onClick={() => setIsOpen(false)}>
            Close
          </button>
        </div>
      </div>
      <div className="debug-content" ref={debugContentRef} onScroll={handleScroll}>
        {logs.length === 0 ? (
          <div className="debug-empty">No logs yet</div>
        ) : (
          logs.map((log) => (
            <div key={log.id} className={`debug-entry ${getLogClass(log.type)}`}>
              <span className="debug-time">{formatTimestamp(log.timestamp)}</span>
              <span className="debug-icon">{getLogIcon(log.type)}</span>
              <span className="debug-message">{log.message}</span>
              {log.details && <pre className="debug-details">{log.details}</pre>}
            </div>
          ))
        )}
        <div ref={logsEndRef} />
      </div>
      <div className="debug-footer">
        <span>{logs.length} log entries</span>
        <span>{autoScroll ? 'Auto-scrolling' : 'Scroll paused'}</span>
      </div>
    </div>
  );
}
