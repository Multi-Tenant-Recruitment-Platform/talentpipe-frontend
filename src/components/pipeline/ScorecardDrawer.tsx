import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Drawer, Form, Input, Skeleton } from 'antd';
import { useEffect, useState } from 'react';
import { apiErrorMessage } from '../../api/client';
import { apiFieldErrors } from '../../api/errors';
import { pipelineBoardApi } from '../../api/pipelineBoard';
import type { Scorecard } from '../../api/types';
import { ErrorState } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

/** The server's limits for a scorecard: up to 20 criteria, each scored out of 10. */
export const MAX_CRITERIA = 20;
export const MAX_SCORE = 10;
const NAME_MAX = 80;
const GUIDANCE_MAX = 300;

interface CriterionField {
  name: string;
  guidance?: string;
}

const EMPTY: CriterionField = { name: '', guidance: '' };

/**
 * Defines an interview round's scorecard: the criteria its interviewers rate
 * each candidate on (1 to {@link MAX_CRITERIA}). Opens over the board, so a
 * recruiter whose move was refused for want of one fixes it without leaving.
 *
 * <p>Saving replaces the whole scorecard, so nothing can be written until the
 * one the round has now is loaded: a failed load shows an error with a retry,
 * never a blank form that would overwrite it.</p>
 */
export function ScorecardDrawer({
  open,
  jobId,
  stageId,
  stageName,
  onClose,
  onSaved,
}: Readonly<{
  open: boolean;
  jobId: string;
  stageId: string;
  stageName: string;
  onClose: () => void;
  onSaved: (scorecard: Scorecard) => void;
}>) {
  const [form] = Form.useForm<{ criteria: CriterionField[] }>();
  const [initial, setInitial] = useState<CriterionField[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Starts from what the round already has, if anything. Mounted once per round
  // (the board keys it by stage), so there is no earlier round's state to clear.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    pipelineBoardApi
      .scorecard(jobId, stageId, controller.signal)
      .then((scorecard) => {
        setInitial(
          scorecard.criteria.length > 0
            ? scorecard.criteria.map((criterion) => ({ name: criterion.name, guidance: criterion.guidance ?? '' }))
            : [EMPTY],
        );
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setLoadError(apiErrorMessage(err, "We couldn't reach the server. Check your connection and try again."));
      });
    return () => controller.abort();
  }, [open, jobId, stageId, attempt]);

  function retryLoad() {
    setLoadError(null);
    setAttempt((n) => n + 1);
  }

  async function save(values: { criteria: CriterionField[] }) {
    setSaving(true);
    setError(null);
    try {
      const saved = await pipelineBoardApi.saveScorecard(
        jobId,
        stageId,
        values.criteria.map((criterion) => ({
          name: criterion.name.trim(),
          ...(criterion.guidance?.trim() ? { guidance: criterion.guidance.trim() } : {}),
        })),
      );
      onSaved(saved);
    } catch (err: unknown) {
      const fieldMessage = apiFieldErrors(err)[0]?.message;
      setError(fieldMessage ?? apiErrorMessage(err, "The scorecard couldn't be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  const titleId = 'scorecard-drawer-title';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      destroyOnHidden
      size={480}
      title={<span id={titleId}>Define Interview Scorecard</span>}
      aria-labelledby={titleId}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} disabled={initial === null} onClick={() => form.submit()}>
            Save scorecard
          </Button>
        </div>
      }
    >
      <p className="m-0 mb-1 text-small font-semibold text-slate-900">{stageName}</p>
      <p className="m-0 mb-5 text-small text-slate-600">
        List what interviewers rate each candidate on in this round. Each criterion is scored out of {MAX_SCORE}.
        Candidates can move into the round once it has at least one criterion.
      </p>

      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      {loadError !== null && (
        <div role="alert">
          <ErrorState title="We couldn't load this scorecard" description={loadError} onRetry={retryLoad} />
        </div>
      )}
      {initial === null && loadError === null && <Skeleton active paragraph={{ rows: 4 }} />}
      {initial !== null && (
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ criteria: initial }}
          onFinish={(values) => void save(values)}
        >
          <Form.List name="criteria">
            {(fields, { add, remove, move }) => (
              <>
                <ol className="m-0 flex list-none flex-col gap-3 p-0">
                  {fields.map((field, index) => (
                    <li key={field.key} className="rounded-lg border border-solid border-slate-200 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-caption font-semibold text-slate-500">Criterion {index + 1}</span>
                        <span className="flex gap-0.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<ArrowUpOutlined aria-hidden />}
                            aria-label={`Move criterion ${index + 1} up`}
                            disabled={index === 0}
                            onClick={() => move(index, index - 1)}
                          >
                            {null}
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon={<ArrowDownOutlined aria-hidden />}
                            aria-label={`Move criterion ${index + 1} down`}
                            disabled={index === fields.length - 1}
                            onClick={() => move(index, index + 1)}
                          >
                            {null}
                          </Button>
                          <Button
                            variant="danger"
                            size="sm"
                            icon={<DeleteOutlined aria-hidden />}
                            aria-label={`Remove criterion ${index + 1}`}
                            disabled={fields.length === 1}
                            onClick={() => remove(field.name)}
                          >
                            {null}
                          </Button>
                        </span>
                      </div>
                      <Form.Item
                        name={[field.name, 'name']}
                        label="Name"
                        className="mb-3"
                        rules={[
                          { required: true, whitespace: true, message: 'Give this criterion a name.' },
                          { max: NAME_MAX, message: `Keep it to ${NAME_MAX} characters.` },
                          {
                            validator: (_, value: string | undefined) => {
                              const all = (form.getFieldValue('criteria') as CriterionField[] | undefined) ?? [];
                              const key = value?.trim().toLowerCase();
                              const repeats = key && all.filter((c) => c?.name?.trim().toLowerCase() === key).length > 1;
                              return repeats
                                ? Promise.reject(new Error('Each criterion needs a different name.'))
                                : Promise.resolve();
                            },
                          },
                        ]}
                      >
                        <Input placeholder="e.g. Problem solving" maxLength={NAME_MAX} />
                      </Form.Item>
                      <Form.Item
                        name={[field.name, 'guidance']}
                        label="Guidance for interviewers (optional)"
                        className="mb-0"
                        rules={[{ max: GUIDANCE_MAX, message: `Keep it to ${GUIDANCE_MAX} characters.` }]}
                      >
                        <Input.TextArea
                          autoSize={{ minRows: 2, maxRows: 4 }}
                          placeholder="What does a strong answer look like?"
                          maxLength={GUIDANCE_MAX}
                        />
                      </Form.Item>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 flex items-center justify-between">
                  <Button
                    icon={<PlusOutlined aria-hidden />}
                    disabled={fields.length >= MAX_CRITERIA}
                    onClick={() => add({ ...EMPTY })}
                  >
                    Add criterion
                  </Button>
                  <span className="text-caption text-slate-500">
                    {fields.length} of {MAX_CRITERIA}
                  </span>
                </div>
              </>
            )}
          </Form.List>
        </Form>
      )}
    </Drawer>
  );
}
