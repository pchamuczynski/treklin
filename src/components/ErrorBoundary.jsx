import { Component } from 'react';
import { useI18n } from '../i18n/useI18n';

const ErrorFallback = () => {
  const { t } = useI18n();
  return (
    <div role="alert" style={{ padding: 40, textAlign: 'center' }}>
      <h1>{t('errors.wrong')}</h1>
      <p>{t('errors.saved')}</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
        {t('errors.reload')}
      </button>
    </div>
  );
};

/** Last line of defence: a render error shows a recovery screen instead of a blank page. */
class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return <ErrorFallback />;
  }
}

export default ErrorBoundary;
