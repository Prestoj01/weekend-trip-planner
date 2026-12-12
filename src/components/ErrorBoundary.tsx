import { Component, type ErrorInfo, type ReactNode } from 'react';
import { downloadFile } from '../lib/ics';

interface Props {
  children: ReactNode;
  /** Where "Back to my trips" goes; defaults to the home route. */
  onHome?: () => void;
}
interface State {
  error: Error | null;
  /** Set when the backup couldn't be made (e.g. storage blocked in a private window). */
  backupFailed?: boolean;
}

/**
 * Catches render errors so a bug shows a friendly ticket instead of a blank page. Trips live in
 * localStorage, so it also offers a one-click backup before the visitor tries anything else.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Friday Ticket crashed:', error, info.componentStack);
  }

  private reset = () => this.setState({ error: null, backupFailed: false });

  private backup = () => {
    try {
      const data = localStorage.getItem('wtp:trips:v1') ?? '[]';
      downloadFile('friday-ticket-trips-backup.json', data, 'application/json');
      this.setState({ backupFailed: false });
    } catch (err) {
      console.error('Backup failed:', err);
      this.setState({ backupFailed: true });
    }
  };

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="crash card" role="alert">
        <p className="kicker">Delayed · Platform ?</p>
        <h1>Well, that went off the rails.</h1>
        <p>Something on this page broke. Your trips are saved in this browser and haven't gone anywhere.</p>
        <div className="actions">
          <button className="btn primary" onClick={this.reset}>
            Try again
          </button>
          <button
            className="btn ghost"
            onClick={() => {
              this.reset();
              (this.props.onHome ?? (() => (window.location.hash = '/')))();
            }}
          >
            Back to my trips
          </button>
          <button className="link-btn" onClick={this.backup}>
            Download a backup of my trips
          </button>
        </div>
        {this.state.backupFailed && (
          <p className="field-error">
            Couldn't read your saved trips. This browser may be blocking storage, for example in a private window.
          </p>
        )}
        <details className="crash-details">
          <summary>Technical details</summary>
          <pre>{this.state.error.message}</pre>
        </details>
      </main>
    );
  }
}
