import { Component, useState, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { CopyIcon, RotateCcwIcon } from 'lucide-react';
import { Button } from '../components/Button.tsx';
import { Card } from '../components/Card.tsx';
import { buildDiagnostics } from './diagnostics.ts';

export interface DiagnosticsContext {
  versionLabel: string;
  language: string;
  theme: string;
  screen: string;
}

interface Props {
  context: DiagnosticsContext;
  children: ReactNode;
}

interface State {
  error: unknown;
  failed: boolean;
}

/** Spec §11, unexpected exception: a friendly screen and "copy diagnostics". */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: undefined, failed: false };

  static getDerivedStateFromError(error: unknown): State {
    return { error, failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    // Local console only: BalanceLab never uploads crashes.
    console.error('BalanceLab: unexpected error', error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const text = buildDiagnostics({
      error: this.state.error,
      ...this.props.context,
      userAgent: navigator.userAgent,
      time: new Date(),
    });
    return <ErrorScreen diagnostics={text} />;
  }
}

type CopyState = 'idle' | 'copied' | 'failed';

function ErrorScreen({ diagnostics }: { diagnostics: string }) {
  const { t } = useTranslation();
  const [copy, setCopy] = useState<CopyState>('idle');

  const onCopy = () => {
    navigator.clipboard.writeText(diagnostics).then(
      () => {
        setCopy('copied');
      },
      () => {
        setCopy('failed');
      },
    );
  };

  return (
    <Card role="alert" aria-labelledby="error-title" className="max-w-3xl border-danger">
      <h2 id="error-title" className="mb-2 text-xl font-semibold text-danger">
        {t('error.title')}
      </h2>
      <p className="mb-4 text-fg">{t('error.body')}</p>
      <h3 className="mb-1 font-medium text-fg">{t('error.diagnostics')}</h3>
      <pre
        data-testid="diagnostics"
        tabIndex={0}
        className="mb-4 max-h-64 overflow-auto rounded-md border border-border bg-surface-muted p-3 text-sm whitespace-pre-wrap text-fg"
      >
        {diagnostics}
      </pre>
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={onCopy}>
          <CopyIcon aria-hidden="true" />
          {t('error.copy')}
        </Button>
        <Button
          variant="secondary"
          onClick={() => {
            window.location.reload();
          }}
        >
          <RotateCcwIcon aria-hidden="true" />
          {t('error.reload')}
        </Button>
        <p role="status" className="text-fg-muted">
          {copy === 'copied' ? t('error.copied') : copy === 'failed' ? t('error.copyFailed') : ''}
        </p>
      </div>
    </Card>
  );
}
