import React from 'react';
import { RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || 'An unexpected issue interrupted this view.',
    };
  }

  componentDidCatch(error: Error): void {
    console.error('Application boundary caught error:', error);
  }

  handleReload = (): void => {
    this.setState({ hasError: false, message: '' });
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendly = 'Something interrupted your planning session. Your locally saved trips remain intact.';
    if (this.state.message.includes('Missing or insufficient permissions')) {
      friendly = 'Your account does not have permission to complete that cloud sync action.';
    } else if (this.state.message.includes('Quota exceeded')) {
      friendly = 'Daily cloud database quota has been reached. Local editing remains available.';
    }

    return (
      <div className="min-h-screen bg-paper text-ink flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-ivory border border-hairline rounded-xl p-8 text-center">
          <p className="text-xs uppercase tracking-widest text-ink-muted mb-3">Bucket List</p>
          <h1 className="font-display text-2xl font-medium text-ink mb-3">
            Let&rsquo;s reopen your journal
          </h1>
          <p className="text-sm text-ink-secondary leading-relaxed mb-6">{friendly}</p>
          <button
            type="button"
            onClick={this.handleReload}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-lapis text-white hover:bg-lapis-hover transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            Reload workspace
          </button>
        </div>
      </div>
    );
  }
}
