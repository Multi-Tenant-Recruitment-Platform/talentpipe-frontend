import { ArrowLeftOutlined, LockOutlined } from '@ant-design/icons';
import { Flex, Result, Typography } from 'antd';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { homeRouteFor, type Permission } from '../auth/permissions';
import { RoleBadge } from '../components/dashboard/RoleBadge';

/**
 * Why this particular door is closed. Generic copy is a dead end, so each
 * reason names what the user's role is missing. It never names a role that
 * has it: companies build their own roles, so "only admins" may not be true
 * here.
 */
const REASONS: Partial<Record<Permission, string>> = {
  'team.view': "Seeing the team and its invitations isn't part of your role.",
  'team.invite': "Inviting people isn't part of your role.",
  'roles.view': "Your role doesn't include seeing the team, so its roles aren't shown either.",
  'roles.manage': "Changing roles isn't part of your role.",
  'settings.view': 'Company settings are for people whose role can change them.',
  'settings.edit': "Changing company settings isn't part of your role.",
  'billing.view': 'Plan and billing are for people whose role can change company settings.',
  'pipeline.view': 'The pipeline shows every applicant, and your role sees only the vacancies you work on.',
  'pipeline.manage': "Moving candidates between stages isn't part of your role.",
  'jobs.manage': "Creating and editing vacancies isn't part of your role.",
  'templates.view': 'Pipeline templates are for people whose role creates vacancies or manages templates.',
  'templates.manage': "Creating or changing pipeline templates isn't part of your role.",
};

/**
 * In-place 403. Rendered inside the dashboard chrome (see RequirePermission)
 * so the sidebar and top bar stay usable and the URL survives — a silent
 * redirect away from a deep link reads as a bug, not as a permission boundary.
 */
export function ForbiddenPage({ requires }: Readonly<{ requires?: Permission }>) {
  const { user } = useAuth();
  const home = homeRouteFor(user);

  return (
    <Result
      className="mx-auto max-w-128"
      icon={
        <span className="inline-flex size-14 items-center justify-center rounded-xl bg-warning-bg text-warning-text">
          <LockOutlined aria-hidden className="text-[28px]" />
        </span>
      }
      title={
        <Typography.Title level={1} className="m-0 text-heading">
          You don&rsquo;t have access to this page
        </Typography.Title>
      }
      subTitle={
        <>
          {(requires && REASONS[requires]) ??
            'Your role doesn’t include this part of the workspace.'}{' '}
          A workspace Owner can add it to your role if you need it.{' '}
          {/* The code stays, but as a trailing detail rather than a kicker over
              the heading: it is what someone quotes when asking for help, not
              the first thing they need to read. */}
          <Typography.Text type="secondary">(Error 403)</Typography.Text>
        </>
      }
      extra={
        <Flex vertical align="center" gap={20}>
          {user && (
            <Flex align="center" gap={8} className="rounded-pill bg-slate-50 px-3 py-1.5">
              <Typography.Text type="secondary" className="text-caption">
                Signed in as
              </Typography.Text>
              <RoleBadge role={user.role} roleName={user.roleName} />
            </Flex>
          )}
          {/* An anchor, not a Button: this navigates, and nesting one in the
              other is invalid markup. The icon is aria-hidden, so the link's
              accessible name stays exactly its text. */}
          <Link to={home} className="tp-cta-link">
            <ArrowLeftOutlined aria-hidden className="text-[16px]" />
            {home === '/dashboard' ? 'Back to overview' : home === '/platform' ? 'Back to companies' : 'Browse jobs'}
          </Link>
        </Flex>
      }
    />
  );
}
