import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { OverviewPerson } from '../../api/types';
import { applicantPath } from '../../dashboard/applicants';

/** The list every overview card uses: rows split by hairlines, flush with the card's padding. */
export function PersonList({ children, ordered = false }: Readonly<{ children: ReactNode; ordered?: boolean }>) {
  const List = ordered ? 'ol' : 'ul';
  return <List className="m-0 list-none divide-y divide-slate-100 p-0">{children}</List>;
}

/**
 * One applicant in an overview list: the name opens their application, what
 * follows says why they are listed, and one fact sits on the right.
 */
export function PersonLine({
  person,
  after,
  detail,
  aside,
}: Readonly<{
  person: OverviewPerson;
  /** Continues the sentence the name starts. */
  after?: ReactNode;
  detail: ReactNode;
  aside: ReactNode;
}>) {
  return (
    <li className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <p className="m-0 text-slate-700">
          <Link to={applicantPath(person.jobId, person.applicationId)} className="font-semibold">
            {person.name}
          </Link>
          {after}
        </p>
        <p className="m-0 mt-0.5 text-small text-slate-500">{detail}</p>
      </div>
      <div className="shrink-0 text-right">{aside}</div>
    </li>
  );
}
