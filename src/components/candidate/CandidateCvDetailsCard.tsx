import { EditOutlined, FileTextOutlined } from '@ant-design/icons';
import { Col, Descriptions, Input, InputNumber, Row, Tag } from 'antd';
import axios from 'axios';
import { useEffect, useState } from 'react';
import { candidatesApi } from '../../api/candidates';
import { apiErrorMessage } from '../../api/client';
import { apiErrorCode } from '../../api/errors';
import type { CandidateCvDetailsResponse } from '../../api/types';
import {
  formatCvValue,
  NOT_FOUND_TEXT,
  toCvDetailsDraft,
  toCvDetailsRequest,
  validateCvDetailsDraft,
  type CvDetailsDraft,
  type CvDetailsErrors,
} from '../../candidate/cvDetails';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { FieldError } from '../ui/FieldError';
import { ProfileSection } from './ProfileSection';

function StringTagList({ items }: Readonly<{ items: string[] }>) {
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
 * Read-only view of the 11 extracted CV fields (rendering "Not found" for missing values),
 * with an "Edit details" toggle to correct them via PUT /candidates/me/cv/details.
 */
export function CandidateCvDetailsCard({
  activeCvKey,
}: Readonly<{
  /** Changes when the candidate replaces their CV so details reload cleanly. */
  activeCvKey: string;
}>) {
  const [details, setDetails] = useState<CandidateCvDetailsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<CvDetailsDraft | null>(null);
  const [errors, setErrors] = useState<CvDetailsErrors>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);
    setConflict(false);
    candidatesApi
      .getCvDetails()
      .then((data) => {
        if (!active) return;
        setDetails(data);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (axios.isAxiosError(err) && err.response?.status === 404) {
          setDetails(null);
          setLoading(false);
          return;
        }
        setLoadError(apiErrorMessage(err, 'Could not load CV details.'));
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [activeCvKey, reloadTick]);

  const startEditing = () => {
    if (!details) return;
    setDraft(toCvDetailsDraft(details));
    setErrors({});
    setSaveError(null);
    setConflict(false);
    setNotice(null);
    setEditing(true);
  };

  const cancelEditing = () => {
    setEditing(false);
    setDraft(null);
    setErrors({});
    setSaveError(null);
    setConflict(false);
  };

  const handleSave = async () => {
    if (!details || !draft) return;
    const found = validateCvDetailsDraft(draft);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setSaveError(null);
    setConflict(false);
    try {
      const updated = await candidatesApi.saveCvDetails(toCvDetailsRequest(draft, details.version));
      setDetails(updated);
      setEditing(false);
      setDraft(null);
      setNotice('CV details updated. Your account details and login remain unchanged.');
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409 && apiErrorCode(err) === 'CONCURRENT_UPDATE') {
        setConflict(true);
        setSaveError('Your CV details changed in another tab. Reload to see the latest version.');
      } else {
        setSaveError(apiErrorMessage(err, 'Could not save CV details. Please try again.'));
      }
    } finally {
      setSaving(false);
    }
  };

  const reloadLatest = () => {
    setEditing(false);
    setDraft(null);
    setSaveError(null);
    setConflict(false);
    setReloadTick((n) => n + 1);
  };

  return (
    <ProfileSection
      id="profile-cv-details"
      icon={FileTextOutlined}
      title="Extracted CV details"
      subtitle="Details read from your active CV. Missing fields show Not found."
      action={
        details && !editing ? (
          <Button variant="secondary" size="sm" icon={<EditOutlined aria-hidden />} onClick={startEditing}>
            Edit details
          </Button>
        ) : undefined
      }
    >
      {notice && (
        <div className="mb-4">
          <Alert tone="success" onDismiss={() => setNotice(null)}>
            {notice}
          </Alert>
        </div>
      )}

      {details?.warning && (
        <div className="mb-4">
          <Alert tone="warning">
            <strong>{details.warning.label}:</strong> {details.warning.message}
          </Alert>
        </div>
      )}

      {loading && <p className="m-0 text-small text-slate-500">Loading CV details…</p>}

      {!loading && loadError && (
        <Alert tone="error">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{loadError}</span>
            <Button variant="secondary" size="sm" onClick={reloadLatest}>
              Try again
            </Button>
          </div>
        </Alert>
      )}

      {!loading && !loadError && details && !editing && (
        <Descriptions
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
            { key: 'languages', label: 'Languages', children: <StringTagList items={details.languages} /> },
            { key: 'summary', label: 'Summary', span: 2, children: formatCvValue(details.summary) },
            { key: 'skills', label: 'Skills', span: 2, children: <StringTagList items={details.skills} /> },
            {
              key: 'certifications',
              label: 'Certifications',
              span: 2,
              children: <StringTagList items={details.certifications} />,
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
      )}

      {!loading && !loadError && details && editing && draft && (
        <div className="flex flex-col gap-4">
          <Row gutter={[16, 16]}>
            <Col xs={24} sm={12}>
              <label htmlFor="cv-details-fullName" className="tp-profile-label">
                Full name
              </label>
              <Input
                id="cv-details-fullName"
                value={draft.fullName}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, fullName: e.target.value })}
              />
            </Col>
            <Col xs={24} sm={12}>
              <label htmlFor="cv-details-email" className="tp-profile-label">
                Email
              </label>
              <Input
                id="cv-details-email"
                type="email"
                value={draft.email}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, email: e.target.value })}
              />
              {errors.email && <FieldError id="cv-details-email-error">{errors.email}</FieldError>}
            </Col>
            <Col xs={24} sm={12}>
              <label htmlFor="cv-details-phone" className="tp-profile-label">
                Phone
              </label>
              <Input
                id="cv-details-phone"
                value={draft.phone}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, phone: e.target.value })}
              />
            </Col>
            <Col xs={24} sm={12}>
              <label htmlFor="cv-details-location" className="tp-profile-label">
                Location
              </label>
              <Input
                id="cv-details-location"
                value={draft.location}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, location: e.target.value })}
              />
            </Col>
            <Col xs={24} sm={12}>
              <label htmlFor="cv-details-experienceYears" className="tp-profile-label">
                Years of experience
              </label>
              <InputNumber
                id="cv-details-experienceYears"
                className="w-full"
                min={0}
                max={70}
                value={draft.experienceYears}
                placeholder={NOT_FOUND_TEXT}
                onChange={(val) => setDraft({ ...draft, experienceYears: typeof val === 'number' ? val : null })}
              />
              {errors.experienceYears && (
                <FieldError id="cv-details-experienceYears-error">{errors.experienceYears}</FieldError>
              )}
            </Col>
            <Col xs={24} sm={12}>
              <label htmlFor="cv-details-languages" className="tp-profile-label">
                Languages (comma-separated)
              </label>
              <Input
                id="cv-details-languages"
                value={draft.languages}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, languages: e.target.value })}
              />
            </Col>
            <Col span={24}>
              <label htmlFor="cv-details-summary" className="tp-profile-label">
                Summary
              </label>
              <Input.TextArea
                id="cv-details-summary"
                rows={3}
                value={draft.summary}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, summary: e.target.value })}
              />
            </Col>
            <Col span={24}>
              <label htmlFor="cv-details-skills" className="tp-profile-label">
                Skills (comma-separated)
              </label>
              <Input
                id="cv-details-skills"
                value={draft.skills}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, skills: e.target.value })}
              />
            </Col>
            <Col span={24}>
              <label htmlFor="cv-details-certifications" className="tp-profile-label">
                Certifications (comma-separated)
              </label>
              <Input
                id="cv-details-certifications"
                value={draft.certifications}
                placeholder={NOT_FOUND_TEXT}
                onChange={(e) => setDraft({ ...draft, certifications: e.target.value })}
              />
            </Col>
          </Row>

          {saveError && (
            <Alert tone="error">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{saveError}</span>
                {conflict && (
                  <Button variant="secondary" size="sm" onClick={reloadLatest}>
                    Reload latest
                  </Button>
                )}
              </div>
            </Alert>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="ghost" disabled={saving} onClick={cancelEditing}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} disabled={saving} onClick={() => void handleSave()}>
              Save CV details
            </Button>
          </div>
        </div>
      )}
    </ProfileSection>
  );
}
