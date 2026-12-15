import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { installMobileFinDockApi } from './mobile/capacitorRuntime';
import './styles.css';

// Bootstrap Capacitor Android / Web runtime automatically when Electron preload is absent
installMobileFinDockApi();

interface BoundaryState {
  error: Error | null;
}

class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: 'var(--bg-canvas, #1c1c1e)',
            color: 'var(--text-primary, #f5f5f7)',
          }}
        >
          <div className="card" style={{ maxWidth: 460, width: '100%', textAlign: 'center' }}>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>界面渲染出现异常</div>
            <div className="text-muted mono" style={{ fontSize: 12, marginBottom: 16, wordBreak: 'break-word' }}>
              {this.state.error.message}
            </div>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                this.setState({ error: null });
                window.location.reload();
              }}
            >
              重新加载界面
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);
