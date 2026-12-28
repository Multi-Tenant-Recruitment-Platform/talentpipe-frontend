import { ReloadOutlined, WarningOutlined } from '@ant-design/icons';
import { Result, Typography } from 'antd';
import { Component, type ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { claimReload, isMissingPageFile, reloadPage } from '../utils/staleBuild';
import { PageLoader } from './PageLoader';
import { Button } from './ui/Button';

type Status = 'ok' | 'reloading' | 'failed';

/**
 * Keeps one broken page from blanking the whole site. A page whose file is gone
 * because a new version was deployed reloads itself once; anything else says
 * so and offers the reload.
 */
export function PageErrorBoundary({ children }: Readonly<{ children: ReactNode }>) {
  const { pathname } = useLocation();
  return <Boundary pathname={pathname}>{children}</Boundary>;
}

class Boundary extends Component<Readonly<{ pathname: string; children: ReactNode }>, { status: Status }> {
  state: { status: Status } = { status: 'ok' };

  static getDerivedStateFromError(error: unknown): { status: Status } {
    return { status: isMissingPageFile(error) ? 'reloading' : 'failed' };
  }

  componentDidCatch(error: unknown) {
    if (!isMissingPageFile(error)) return;
    if (claimReload()) reloadPage();
    else this.setState({ status: 'failed' });
  }

  componentDidUpdate(prevProps: Readonly<{ pathname: string }>, prevState: Readonly<{ status: Status }>) {
    // Leaving the broken page clears the message. Not done with a `key`, which
    // would throw away the state of every healthy page on each navigation too.
    if (prevState.status === 'failed' && prevProps.pathname !== this.props.pathname) {
      this.setState({ status: 'ok' });
    }
  }

  render() {
    if (this.state.status === 'reloading') return <PageLoader />;
    if (this.state.status === 'failed') return <PageFailed />;
    return this.props.children;
  }
}

function PageFailed() {
  return (
    <Result
      role="alert"
      className="mx-auto max-w-128 py-12"
      icon={
        <span className="inline-flex size-14 items-center justify-center rounded-xl bg-warning-bg text-warning-text">
          <WarningOutlined aria-hidden className="text-[28px]" />
        </span>
      }
      title={
        <Typography.Title level={1} className="m-0 text-heading">
          This page didn&rsquo;t load
        </Typography.Title>
      }
      subTitle="Check your connection, then reload the page."
      extra={
        <Button variant="primary" icon={<ReloadOutlined aria-hidden />} onClick={reloadPage}>
          Reload page
        </Button>
      }
    />
  );
}
