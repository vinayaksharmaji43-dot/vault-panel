import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, Trash2, Home, AlertTriangle, ChevronDown, ChevronUp } from 'lucide-react';

interface Props {
  children: ReactNode;
  fallbackTitle?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
      errorInfo: null,
      showDetails: false,
    };
  }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Vault Panel ErrorBoundary caught error:', error, errorInfo);
    this.setState({ errorInfo });
  }

  handleReload = () => {
    window.location.reload();
  };

  handleClearCacheAndReload = () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
    const baseUrl = import.meta.env.BASE_URL || '/';
    window.location.href = baseUrl;
  };

  handleGoHome = () => {
    const baseUrl = import.meta.env.BASE_URL || '/';
    window.location.href = baseUrl;
  };

  toggleDetails = () => {
    this.setState((prev) => ({ showDetails: !prev.showDetails }));
  };

  render() {
    if (this.state.hasError) {
      const isChunkError =
        this.state.error?.message?.includes('Failed to fetch dynamically imported module') ||
        this.state.error?.message?.includes('Importing a module script failed') ||
        this.state.error?.message?.includes('error loading dynamically imported module');

      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-4 relative overflow-hidden font-sans">
          {/* Ambient background glow */}
          <div className="absolute top-1/4 left-1/2 -translate-x-1/2 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />

          <div className="relative z-10 w-full max-w-lg rounded-2xl bg-slate-900/90 border border-slate-800 p-6 sm:p-8 shadow-2xl backdrop-blur-xl text-center">
            {/* Icon Header */}
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-rose-600 via-amber-500 to-indigo-500 p-0.5 mb-4 shadow-lg shadow-rose-600/20">
              <div className="w-full h-full bg-slate-950 rounded-[14px] flex items-center justify-center">
                {isChunkError ? (
                  <RefreshCw className="w-7 h-7 text-amber-400 animate-spin" />
                ) : (
                  <AlertTriangle className="w-7 h-7 text-rose-400" />
                )}
              </div>
            </div>

            <h1 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight mb-2">
              {isChunkError
                ? 'App Updated — Refreshing Required'
                : this.props.fallbackTitle || 'Vault Panel Recovery Mode'}
            </h1>

            <p className="text-xs sm:text-sm text-slate-400 mb-6 max-w-md mx-auto leading-relaxed">
              {isChunkError
                ? 'A new version of Vault Panel was deployed. Click Reload below to update your view with the latest features.'
                : 'An unexpected display error occurred. Your account and data are safe. Please choose an action below to recover smoothly.'}
            </p>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mb-5">
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-600 hover:to-cyan-600 text-white font-semibold text-xs shadow-md shadow-indigo-500/25 transition-all cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Reload Page</span>
              </button>

              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold text-xs transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-slate-400" />
                <span>Clear Cache & Reset</span>
              </button>

              <button
                type="button"
                onClick={this.handleGoHome}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 text-xs transition-colors cursor-pointer"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Home</span>
              </button>
            </div>

            {/* Error details disclosure */}
            {this.state.error && (
              <div className="text-left mt-4 border-t border-slate-800/80 pt-4">
                <button
                  type="button"
                  onClick={this.toggleDetails}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 hover:text-slate-400 transition-colors cursor-pointer"
                >
                  {this.state.showDetails ? (
                    <>
                      <ChevronUp className="w-3 h-3" />
                      Hide Error Details
                    </>
                  ) : (
                    <>
                      <ChevronDown className="w-3 h-3" />
                      View Technical Diagnostics
                    </>
                  )}
                </button>

                {this.state.showDetails && (
                  <div className="mt-2.5 p-3 rounded-xl bg-slate-950/80 border border-slate-800/80 text-[11px] text-rose-300/90 font-mono overflow-x-auto max-h-40">
                    <p className="font-semibold text-rose-400 mb-1">{this.state.error.toString()}</p>
                    {this.state.errorInfo?.componentStack && (
                      <pre className="text-[10px] text-slate-500 whitespace-pre-wrap">
                        {this.state.errorInfo.componentStack}
                      </pre>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
