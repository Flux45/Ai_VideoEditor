import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  permissionDetail: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      permissionDetail: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let message = error.message || 'An unexpected application error occurred.';
    let permissionDetail: string | null = null;

    try {
      const parsed = JSON.parse(error.message) as {
        error?: string;
        operationType?: string;
        path?: string | null;
      };
      if (parsed && parsed.error && parsed.operationType) {
        message = `Cloud sync permission error (${parsed.operationType}): ${parsed.error}`;
        permissionDetail = parsed.path ? `Path: ${parsed.path}` : null;
      }
    } catch {
      // Plain error message
    }

    return {
      hasError: true,
      errorMessage: message,
      permissionDetail,
    };
  }

  override componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Lumina Cinema Studio ErrorBoundary caught error:', error, info);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#070709] text-zinc-100 flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl bg-[#111115] border border-rose-500/40 p-6 space-y-4">
            <h1 className="font-display text-lg font-semibold text-zinc-50">
              Studio Workspace Recovery
            </h1>
            <p className="text-sm text-zinc-300 leading-relaxed">
              {this.state.errorMessage}
            </p>
            {this.state.permissionDetail && (
              <p className="text-xs font-mono text-zinc-400 bg-[#09090c] rounded-lg px-3 py-2 border border-zinc-800">
                {this.state.permissionDetail}
              </p>
            )}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '', permissionDetail: null })}
                className="min-h-[44px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold transition-colors"
              >
                Continue Editing
              </button>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[44px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-100 text-xs font-medium transition-colors"
              >
                Reload Studio
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
