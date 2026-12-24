import { FunnelPlotOutlined } from '@ant-design/icons';
import { Card } from 'antd';
import { Link } from 'react-router-dom';
import { EmptyState } from '../../components/dashboard/EmptyState';
import { PageHeader } from '../../components/dashboard/PageHeader';

/**
 * Recruitment pipeline. The API can't yet say how candidates move through the
 * interview stages, so the page says that rather than showing sample figures,
 * and points at the applicants, which are real.
 */
export function PipelinePage() {
  return (
    <>
      <PageHeader title="Recruitment pipeline" subtitle="How candidates move from application to hire" />
      <Card>
        <EmptyState
          icon={FunnelPlotOutlined}
          title="The pipeline view isn't available yet"
          description="Until it is, you can review, advance and reject the people who applied from each vacancy's applicants."
          action={
            <Link to="/dashboard/applicants" className="tp-cta-link">
              Go to applicants
            </Link>
          }
        />
      </Card>
    </>
  );
}
