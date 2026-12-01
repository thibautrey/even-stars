import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DebugConsole } from './components/DebugConsole';

declare global {
  interface Window {
    evenStarsBridge?: {
      isConnected?: boolean;
      location?: string;
      orientation?: string;
      mode?: string;
      target?: string;
      refreshLocation?: () => Promise<void>;
      resetOrientation?: () => void;
      saveApiKey?: (key: string) => void | Promise<void>;
      findTarget?: (text: string) => Promise<string | null>;
      simulateClick?: () => void;
      simulateDoubleClick?: () => void;
      logSDK?: (message: string, details?: string) => void;
    };
  }
}

interface AppStatus {
  isConnected: boolean;
  location: string;
  orientation: string;
  mode: string;
  target: string;
}

const INITIAL_STATUS: AppStatus = {
  isConnected: false,
  location: 'Unknown',
  orientation: '0deg, 45deg, 0deg',
  mode: 'finder',
  target: '',
};

function readBridgeStatus(): AppStatus {
  const bridge = window.evenStarsBridge;

  return {
    isConnected: bridge?.isConnected ?? false,
    location: bridge?.location ?? 'Unknown',
    orientation: bridge?.orientation ?? '0deg, 45deg, 0deg',
    mode: bridge?.mode ?? 'finder',
    target: bridge?.target ?? '',
  };
}

function formatModeLabel(mode: string): string {
  switch (mode) {
    case 'finder':
      return 'Find Target';
    case 'hints':
      return 'Explain';
    case 'time':
      return 'Time';
    default:
      return mode ? mode[0].toUpperCase() + mode.slice(1) : 'Unknown';
  }
}

function getHeadingLabel(azimuth: number): string {
  const headings = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const index = Math.round(azimuth / 45) % headings.length;
  return headings[index];
}

function parseOrientation(orientation: string): [number, number, number] {
  const matches = orientation.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  return [matches[0] ?? 0, matches[1] ?? 0, matches[2] ?? 0];
}

function formatSignedDegrees(value: number): string {
  return `${value >= 0 ? '+' : ''}${Math.round(value)}deg`;
}

function formatLocationLabel(location: string): string {
  return location === 'Unknown' ? 'Waiting for browser or device location' : location;
}

function ChevronIcon() {
  return (
    <svg viewBox="0 0 16 16" className="chevron-icon" aria-hidden="true">
      <path d="M6 3.5L10.5 8L6 12.5" />
    </svg>
  );
}

function BrandIcon() {
  return (
    <svg viewBox="0 0 24 24" className="feature-icon-svg" aria-hidden="true">
      <path d="M12 3v5" />
      <path d="M12 16v5" />
      <path d="M3 12h5" />
      <path d="M16 12h5" />
      <path d="M5.6 5.6l3.5 3.5" />
      <path d="M14.9 14.9l3.5 3.5" />
      <path d="M18.4 5.6l-3.5 3.5" />
      <path d="M9.1 14.9l-3.5 3.5" />
    </svg>
  );
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="feature-icon-svg" aria-hidden="true">
      <path d="M12 20c3.5-4.1 5.2-7 5.2-9a5.2 5.2 0 10-10.4 0c0 2 1.7 4.9 5.2 9z" />
      <circle cx="12" cy="11" r="1.8" />
    </svg>
  );
}

function CompassIcon() {
  return (
    <svg viewBox="0 0 24 24" className="feature-icon-svg" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <path d="M14.8 9.2l-2 5.6-5.6 2 2-5.6 5.6-2z" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" className="feature-icon-svg" aria-hidden="true">
      <circle cx="8.5" cy="12" r="3.5" />
      <path d="M12 12h8" />
      <path d="M17 12v2.5" />
      <path d="M20 12v2.5" />
    </svg>
  );
}

function TapIcon() {
  return (
    <svg viewBox="0 0 24 24" className="feature-icon-svg" aria-hidden="true">
      <path d="M12 3.5v5" />
      <path d="M8.7 6.3l1.7 1.7" />
      <path d="M15.3 6.3l-1.7 1.7" />
      <path d="M7.5 12.4V10a1.2 1.2 0 112.4 0v2.3" />
      <path d="M9.9 12.4V8.8a1.2 1.2 0 112.4 0v3.6" />
      <path d="M12.3 12.4V9.8a1.2 1.2 0 112.4 0v2.6" />
      <path d="M14.7 12.4v-1.6a1.2 1.2 0 112.4 0v4.6c0 2.2-1.8 4.1-4.1 4.1h-1.4c-1.4 0-2.7-.7-3.4-1.9l-1-1.5a1.2 1.2 0 011.9-1.4l1.1 1.5" />
    </svg>
  );
}

function DoubleTapIcon() {
  return (
    <svg viewBox="0 0 24 24" className="feature-icon-svg" aria-hidden="true">
      <path d="M7.5 12.4V10a1.2 1.2 0 112.4 0v2.3" />
      <path d="M9.9 12.4V8.8a1.2 1.2 0 112.4 0v3.6" />
      <path d="M12.3 12.4V9.8a1.2 1.2 0 112.4 0v2.6" />
      <path d="M14.7 12.4v-1.6a1.2 1.2 0 112.4 0v4.6c0 2.2-1.8 4.1-4.1 4.1h-1.4c-1.4 0-2.7-.7-3.4-1.9l-1-1.5a1.2 1.2 0 011.9-1.4l1.1 1.5" />
      <path d="M8.2 5.4a5.2 5.2 0 017.6 0" />
      <path d="M10.1 7.3a2.7 2.7 0 013.8 0" />
    </svg>
  );
}

function RowIcon({ children }: { children: ReactNode }) {
  return <span className="feature-icon">{children}</span>;
}

interface DetailRowProps {
  icon: ReactNode;
  title: string;
  subtitle: string;
  meta?: string;
  onClick?: () => void;
}

function DetailRow({ icon, title, subtitle, meta, onClick }: DetailRowProps) {
  if (onClick) {
    return (
      <button type="button" className="detail-row detail-row-button" onClick={onClick}>
        <RowIcon>{icon}</RowIcon>
        <span className="detail-row-copy">
          <span className="detail-row-title">{title}</span>
          <span className="detail-row-subtitle">{subtitle}</span>
        </span>
        <span className="detail-row-end">
          {meta ? <span className="detail-row-meta">{meta}</span> : null}
          <ChevronIcon />
        </span>
      </button>
    );
  }

  return (
    <div className="detail-row">
      <RowIcon>{icon}</RowIcon>
      <span className="detail-row-copy">
        <span className="detail-row-title">{title}</span>
        <span className="detail-row-subtitle">{subtitle}</span>
      </span>
      {meta ? <span className="detail-row-meta">{meta}</span> : null}
    </div>
  );
}

export function App() {
  const [status, setStatus] = useState<AppStatus>(INITIAL_STATUS);
  const [query, setQuery] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [searchFeedback, setSearchFeedback] = useState('');
  const [saveFeedback, setSaveFeedback] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const syncStatus = () => {
    setStatus(readBridgeStatus());
  };

  useEffect(() => {
    syncStatus();
    const interval = window.setInterval(syncStatus, 500);
    return () => window.clearInterval(interval);
  }, []);

  const [azimuth, pitch, roll] = parseOrientation(status.orientation);
  const modeLabel = formatModeLabel(status.mode);
  const directionLabel = getHeadingLabel(azimuth);
  const locationLabel = formatLocationLabel(status.location);
  const targetLabel = status.target || 'No target selected';
  const connectionLabel = status.isConnected ? 'Glasses connected' : 'Desktop preview';

  async function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.trim();

    if (!term) {
      setSearchFeedback('Enter a star, planet, constellation, or Messier object.');
      return;
    }

    setIsSearching(true);
    setSearchFeedback('');

    try {
      const result = await window.evenStarsBridge?.findTarget?.(term);
      syncStatus();
      setSearchFeedback(
        result
          ? `Locked on ${result}.`
          : 'No exact match yet. Try a brighter object or a shorter name.',
      );
    } catch (error) {
      console.error('Target search failed:', error);
      setSearchFeedback('Search failed. Check the bridge and try again.');
    } finally {
      setIsSearching(false);
    }
  }

  async function handleSaveApiKey() {
    const trimmedKey = apiKey.trim();

    if (!trimmedKey) {
      setSaveFeedback('Enter an API key before saving.');
      return;
    }

    setIsSaving(true);
    setSaveFeedback('');

    try {
      await window.evenStarsBridge?.saveApiKey?.(trimmedKey);
      setSaveFeedback('API key submitted to the app runtime.');
    } catch (error) {
      console.error('Saving API key failed:', error);
      setSaveFeedback('Could not save the API key.');
    } finally {
      setIsSaving(false);
    }
  }

  async function handleRefreshLocation() {
    setIsRefreshing(true);

    try {
      await window.evenStarsBridge?.refreshLocation?.();
      syncStatus();
    } catch (error) {
      console.error('Refreshing location failed:', error);
    } finally {
      setIsRefreshing(false);
    }
  }

  function handleResetOrientation() {
    window.evenStarsBridge?.resetOrientation?.();
    syncStatus();
  }

  return (
    <div className="app-shell">
      <div className="app-frame">
        <main className="app-content">
          <section className="hero-card">
            <div className="hero-grid">
              <div className="hero-primary">
                <p className="section-label">{modeLabel}</p>
                <p className="hero-heading">{directionLabel}</p>
                <p className="hero-angle">
                  {Math.round(azimuth)}
                  <span>deg</span>
                </p>
                <p className="hero-caption">{connectionLabel}</p>
              </div>

              <div className="hero-metrics">
                <div className="metric-block">
                  <span className="metric-label">Target</span>
                  <strong className="metric-value">{targetLabel}</strong>
                </div>
                <div className="metric-block">
                  <span className="metric-label">Pitch</span>
                  <strong className="metric-value">{formatSignedDegrees(pitch)}</strong>
                </div>
                <div className="metric-block">
                  <span className="metric-label">Roll</span>
                  <strong className="metric-value">{formatSignedDegrees(roll)}</strong>
                </div>
              </div>
            </div>

            <div className="hero-footer">
              <span className="hero-location-label">Observer position</span>
              <span className="hero-location-value">{locationLabel}</span>
            </div>
          </section>

          <section className="panel-card">
            <div className="panel-header">
              <div>
                <p className="section-label">Navigation</p>
                <h2 className="panel-title">Find a celestial object</h2>
              </div>
            </div>

            <form className="search-form" onSubmit={handleSearchSubmit}>
              <input
                type="text"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Sirius, Mars, Orion, M31"
                className="app-input"
              />
              <button type="submit" className="compact-button compact-button-dark" disabled={isSearching}>
                {isSearching ? 'Searching...' : 'Find'}
              </button>
            </form>

            <p className="panel-note">
              Search works with stars, planets, constellations, and common Messier references.
            </p>

            {searchFeedback ? <p className="feedback-text">{searchFeedback}</p> : null}
          </section>

          <section className="panel-card">
            <p className="section-label">Session</p>
            <div className="detail-list">
              <DetailRow
                icon={<PinIcon />}
                title="Location"
                subtitle={locationLabel}
                meta="Refresh"
                onClick={() => {
                  void handleRefreshLocation();
                }}
              />
              <DetailRow
                icon={<CompassIcon />}
                title="Orientation"
                subtitle={`${Math.round(azimuth)}deg / ${Math.round(pitch)}deg / ${Math.round(roll)}deg`}
                meta="Reset"
                onClick={handleResetOrientation}
              />
              <DetailRow
                icon={<BrandIcon />}
                title="Current mode"
                subtitle={modeLabel}
                meta={status.isConnected ? 'Connected' : 'Offline'}
              />
            </div>
          </section>

          <section className="panel-card">
            <p className="section-label">Assistant</p>
            <h2 className="panel-title">OpenAI key</h2>
            <div className="inline-field">
              <input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder="sk-..."
                className="app-input"
              />
              <button
                type="button"
                className="compact-button"
                onClick={() => {
                  void handleSaveApiKey();
                }}
                disabled={isSaving}
              >
                {isSaving ? 'Saving...' : 'Save'}
              </button>
            </div>
            <p className="panel-note">
              Stored locally for the target finder voice workflow and browser-side testing.
            </p>
            {saveFeedback ? <p className="feedback-text">{saveFeedback}</p> : null}
            <div className="detail-list detail-list-compact">
              <DetailRow
                icon={<KeyIcon />}
                title="Voice assistant"
                subtitle="Ready once an API key has been provided."
              />
            </div>
          </section>

          <section className="panel-card">
            <p className="section-label">Developer controls</p>
            <div className="split-actions">
              <button
                type="button"
                className="ghost-action-button"
                onClick={() => window.evenStarsBridge?.simulateClick?.()}
              >
                <RowIcon>
                  <TapIcon />
                </RowIcon>
                Simulate click
              </button>
              <button
                type="button"
                className="ghost-action-button"
                onClick={() => window.evenStarsBridge?.simulateDoubleClick?.()}
              >
                <RowIcon>
                  <DoubleTapIcon />
                </RowIcon>
                Simulate double click
              </button>
            </div>
          </section>
        </main>

        <div className="bottom-dock">
          <button type="button" className="dock-button dock-button-light" onClick={handleResetOrientation}>
            Reset heading
          </button>
          <button
            type="button"
            className="dock-button dock-button-dark"
            onClick={() => {
              void handleRefreshLocation();
            }}
            disabled={isRefreshing}
          >
            {isRefreshing ? 'Refreshing...' : 'Refresh location'}
          </button>
        </div>

        <DebugConsole />
      </div>
    </div>
  );
}
