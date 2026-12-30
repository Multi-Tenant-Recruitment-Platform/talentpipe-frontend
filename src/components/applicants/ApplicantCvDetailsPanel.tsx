import { EyeInvisibleOutlined } from '@ant-design/icons';
import { Card, Descriptions, Tag, Typography } from 'antd';
import type { CandidateCvDetailsResponse } from '../../api/types';
import { formatCvValue, NOT_FOUND_TEXT } from '../../candidate/cvDetails';
import { space } from '../../theme/tokens';

function TagList({ items }: Readonly<{ items: string[] }>) {
  if (items.length === 0) {
    return <span className="text-slate-500">{NOT_FOUND_TEXT}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <Tag key={item} className="m-0">
          {item}
        </Tag>
      ))}
    </div>
  );
}

/**
 * Read-only card inside the Overview tab showing the 11 extracted (or candidate-edited)
 * CV fields. Missing values display "Not found". In blind mode the backend omits
 * personal details and university institutions until Onboard.
 */
export function ApplicantCvDetailsPanel({
  details,
  blind,
}: Readonly<{
  details: CandidateCvDetailsResponse | null | undefined;
  blind: boolean;
}>) {
  if (!details) {
    return null;
  }

  return (
    <section aria-labelledby="applicant-cv-details-heading">
      <Card styles={{ body: { padding: space[2.5] } }}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Typography.Title level={3} id="applicant-cv-details-heading" className="m-0 text-lead">
            CV details
          </Typography.Title>
          {details.editedByCandidate && <Tag className="m-0">Edited by candidate</Tag>}
        </div>

        {blind && (
          <p className="m-0 mt-2 flex items-center gap-1.5 text-small text-slate-500">
            <EyeInvisibleOutlined aria-hidden className="shrink-0" />
            Blind mode hides name, contact details, location and institutions until Onboard.
          </p>
        )}

        <Descriptions
          className="mt-4"
          size="small"
          column={{ xs: 1, sm: 2 }}
          bordered
          items={[
            { key: 'fullName', label: 'Full name', children: formatCvValue(details.fullName) },
            { key: 'email', label: 'Email', children: formatCvValue(details.email) },
            { key: 'phone', label: 'Phone', children: formatCvValue(details.phone) },
            { key: 'location', label: 'Location', children: formatCvValue(details.location) },
            {
              key: 'experienceYears',
              label: 'Years of experience',
              children: details.experienceYears === null ? NOT_FOUND_TEXT : `${details.experienceYears} years`,
            },
            { key: 'languages', label: 'Languages', children: <TagList items={details.languages} /> },
            { key: 'summary', label: 'Summary', span: 2, children: formatCvValue(details.summary) },
            { key: 'skills', label: 'Skills', span: 2, children: <TagList items={details.skills} /> },
            {
              key: 'certifications',
              label: 'Certifications',
              span: 2,
              children: <TagList items={details.certifications} />,
            },
            {
              key: 'experience',
              label: 'Experience',
              span: 2,
              children:
                details.experience.length === 0 ? (
                  <span className="text-slate-500">{NOT_FOUND_TEXT}</span>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-2 p-0">
                    {details.experience.map((item, idx) => (
                      <li key={`${item.title ?? ''}-${item.company ?? ''}-${idx}`} className="text-small">
                        <strong>{formatCvValue(item.title)}</strong> · {formatCvValue(item.company)}
                        {(item.startDate || item.endDate) && (
                          <span className="text-slate-500">
                            {' '}
                            ({formatCvValue(item.startDate)} – {formatCvValue(item.endDate)})
                          </span>
                        )}
                        {item.description && <p className="m-0 mt-0.5 text-slate-600">{item.description}</p>}
                      </li>
                    ))}
                  </ul>
                ),
            },
            {
              key: 'education',
              label: 'Education',
              span: 2,
              children:
                details.education.length === 0 ? (
                  <span className="text-slate-500">{NOT_FOUND_TEXT}</span>
                ) : (
                  <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {details.education.map((item, idx) => (
                      <li key={`${item.degree ?? ''}-${item.institution ?? ''}-${idx}`} className="text-small">
                        <strong>{formatCvValue(item.degree)}</strong>
                        {item.fieldOfStudy ? ` in ${item.fieldOfStudy}` : ''} · {formatCvValue(item.institution)}
                        {item.graduationYear ? ` (${item.graduationYear})` : ''}
                      </li>
                    ))}
                  </ul>
                ),
            },
          ]}
        />
      </Card>
    </section>
  );
}
