import { Component, type ErrorInfo, type ReactNode } from 'react';

export class AppErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ReadingFlow render error', error, info.componentStack);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="loading" role="alert">
        <h1>Не вдалося відкрити ReadingFlow</h1>
        <p>
          Спробуй перезавантажити вікно. Збережені книги залишаються в базі.
        </p>
        <button className="primary-button" onClick={() => location.reload()}>
          Спробувати ще раз
        </button>
      </main>
    );
  }
}
