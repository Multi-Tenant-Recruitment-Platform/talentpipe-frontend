import { ApartmentOutlined, ReloadOutlined } from '@ant-design/icons';
import { Table, Typography } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { useCallback, useEffect, useState, type HTMLAttributes } from 'react';
import { apiErrorMessage } from '../api/client';
import { platformApi } from '../api/platform';
import type { PlatformCompany } from '../api/types';
import { CompanyActionModal, type CompanyAction } from '../components/platform/CompanyActionModal';
import { Badge, type BadgeTone } from '../components/dashboard/Badge';
import { Card } from '../components/dashboard/Card';
import { EmptyState } from '../components/dashboard/EmptyState';
import { ErrorState, RowsSkeleton } from '../components/dashboard/ErrorState';
import { PageHeader } from '../components/dashboard/PageHeader';
import { Alert, type AlertTone } from '../components/ui/Alert';
import { Button } from '../components/ui/Button';
import { formatDate, formatRelativeTime } from '../utils/format';

interface PendingAction {
  company: PlatformCompany;
  action: CompanyAction;
}

interface PageNotice {
  tone: AlertTone;
  text: string;
}

function statusMeta(status: string): { label: string; tone: BadgeTone } {
  switch (status) {
    case 'ACTIVE':
      return { label: 'Active', tone: 'success' };
    case 'SUSPENDED':
      return { label: 'Suspended', tone: 'danger' };
    case 'CANCELLED':
      return { label: 'Cancelled', tone: 'neutral' };
    default:
      return { label: status || 'Unknown', tone: 'neutral' };
  }
}

function TableWithCaption(props: HTMLAttributes<HTMLTableElement>) {
  const { children, ...rest } = props;
  return (
    <table {...rest}>
      <caption className="sr-only">Companies registered on the platform</caption>
      {children}
    </table>
  );
}

const COMPONENTS = { table: TableWithCaption };

/**
 * Platform-owner company controls (S10-BE1.1): list every company, suspend one
 * with a required reason, and reactivate it without losing data. The server
 * restricts every API behind the SUPER_ADMIN role and never sends candidate or
 * member personal data to this page.
 */
export function PlatformCompaniesPage() {
  const [companies, setCompanies] = useState<PlatformCompany[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<PageNotice | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      setCompanies(await platformApi.listCompanies());
    } catch (err) {
      setLoadError(apiErrorMessage(err, "We couldn't load companies. Check your connection and try again."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  function openAction(company: PlatformCompany, action: CompanyAction) {
    setNotice(null);
    setActionError(null);
    setPending({ company, action });
  }

  function closeAction() {
    if (busy) {
      return;
    }
    setPending(null);
    setActionError(null);
  }

  async function handleConfirm(reason: string) {
    if (!pending) {
      return;
    }
    const { company, action } = pending;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const updated =
        action === 'suspend'
          ? await platformApi.suspend(company.id, reason)
          : await platformApi.reactivate(company.id, reason);
      setCompanies((current) =>
        current ? current.map((row) => (row.id === updated.id ? updated : row)) : current,
      );
      setPending(null);
      setNotice({
        tone: 'success',
        text:
          action === 'suspend'
            ? `${company.name} suspended. Staff are blocked and its jobs are hidden from the public board.`
            : `${company.name} reactivated. Staff and its public jobs are available again.`,
      });
    } catch (err) {
      setActionError(
        apiErrorMessage(
          err,
          action === 'suspend'
            ? "We couldn't suspend this company. Try again."
            : "We couldn't reactivate this company. Try again.",
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const columns: ColumnsType<PlatformCompany> = [
    {
      title: 'Company',
      key: 'company',
      render: (_, company) => (
        <div className="min-w-0">
          <Typography.Text strong className="block">
            {company.name}
          </Typography.Text>
          <Typography.Text type="secondary" className="text-caption">
            {company.subdomain}
          </Typography.Text>
        </div>
      ),
    },
    {
      title: 'Plan',
      dataIndex: 'planTier',
      key: 'planTier',
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) => {
        const meta = statusMeta(status);
        return (
          <span data-testid="company-status">
            <Badge tone={meta.tone}>{meta.label}</Badge>
          </span>
        );
      },
    },
    {
      title: 'Last action',
      key: 'lastAction',
      render: (_, company) =>
        company.lastAction ? (
          <div className="min-w-0">
            <Typography.Text strong className="block">
              {company.lastAction === 'SUSPENDED' ? 'Suspended' : 'Reactivated'}
            </Typography.Text>
            <Typography.Text className="block">{company.lastReason}</Typography.Text>
            <Typography.Text type="secondary" className="text-caption">
              {formatRelativeTime(company.lastChangedAt)}
            </Typography.Text>
          </div>
        ) : (
          <Typography.Text type="secondary">No actions yet</Typography.Text>
        ),
    },
    {
      title: 'Created',
      dataIndex: 'createdAt',
      key: 'createdAt',
      render: (createdAt: string) => formatDate(createdAt),
    },
    {
      title: 'Actions',
      key: 'actions',
      render: (_, company) => {
        if (company.status === 'ACTIVE') {
          return (
            <Button
              variant="danger"
              aria-label={`Suspend ${company.name}`}
              onClick={() => openAction(company, 'suspend')}
            >
              Suspend
            </Button>
          );
        }
        if (company.status === 'SUSPENDED') {
          return (
            <Button
              variant="secondary"
              aria-label={`Reactivate ${company.name}`}
              onClick={() => openAction(company, 'reactivate')}
            >
              Reactivate
            </Button>
          );
        }
        return (
          <Typography.Text type="secondary" className="text-caption">
            No actions
          </Typography.Text>
        );
      },
    },
  ];

  let body;
  if (loading && companies === null) {
    body = (
      <Card>
        <RowsSkeleton rows={4} label="Loading companies…" />
      </Card>
    );
  } else if (loadError) {
    body = (
      <Card>
        <ErrorState
          title="We couldn't load companies"
          description={loadError}
          onRetry={() => void load()}
        />
      </Card>
    );
  } else if (!companies || companies.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={ApartmentOutlined}
          title="No companies yet"
          description="Companies will appear here as soon as they register on the platform."
        />
      </Card>
    );
  } else {
    body = (
      <Card bodyClassName="px-0 pt-5 pb-2">
        <Table<PlatformCompany>
          rowKey="id"
          columns={columns}
          dataSource={companies}
          pagination={false}
          components={COMPONENTS}
          scroll={{ x: 860 }}
        />
      </Card>
    );
  }

  return (
    <section>
      <PageHeader
        title="Companies"
        subtitle="Every company on the platform. Suspending blocks its staff immediately and hides its jobs from the public board without deleting any data."
      >
        <Button
          variant="secondary"
          icon={<ReloadOutlined aria-hidden />}
          onClick={() => void load()}
          loading={loading}
        >
          Refresh
        </Button>
      </PageHeader>

      {notice && (
        <Alert tone={notice.tone} className="mb-5" onDismiss={() => setNotice(null)}>
          {notice.text}
        </Alert>
      )}

      {body}

      <CompanyActionModal
        key={pending ? `${pending.action}-${pending.company.id}` : 'closed'}
        open={pending !== null}
        company={
          pending?.company ??
          ({
            id: '',
            name: '',
            subdomain: '',
            planTier: '',
            status: 'ACTIVE',
            createdAt: '',
            lastAction: null,
            lastReason: null,
            lastChangedAt: null,
            lastActorId: null,
          } satisfies PlatformCompany)
        }
        action={pending?.action ?? 'suspend'}
        busy={busy}
        error={actionError}
        onClose={closeAction}
        onConfirm={(reason) => void handleConfirm(reason)}
      />
    </section>
  );
}
