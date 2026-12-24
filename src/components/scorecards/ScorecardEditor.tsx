import { ArrowDownOutlined, ArrowUpOutlined, DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import { Drawer, Form, Input, Skeleton } from 'antd';
import { useEffect, useState } from 'react';
import { apiErrorMessage } from '../../api/client';
import { apiFieldErrors } from '../../api/errors';
import { scorecardsApi } from '../../api/scorecards';
import type { Scorecard } from '../../api/types';
import {
  EMPTY_CRITERION,
  GUIDANCE_MAX,
  MAX_CRITERIA,
  NAME_MAX,
  SCORE_OUT_OF,
  repeatedNameIndexes,
  toCriteriaRequest,
  type CriterionDraft,
} from '../../dashboard/scorecards';
import { ErrorState } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

interface FormValues {
  criteria: CriterionDraft[];
}

/** `criteria[2].name` → row 2's `name`, so a server refusal lands on the row it is about. */
const ROW_FIELD = /^criteria\[(\d+)]\.(name|guidance)$/;

type Loaded = { status: 'loading' } | { status: 'failed'; message: string } | { status: 'ready'; rows: CriterionDraft[] };

/**
 * The one scorecard editor (S8-FS1.2), used by the job page and the pipeline
 * board alike: the criteria an interview round's interviewers rate each
 * candidate on, each out of {@link SCORE_OUT_OF}. Criteria can be added,
 * edited, removed and reordered; a scorecard holds 1 to {@link MAX_CRITERIA},
 * with different names. Cancel closes without saving anything.
 *
 * <p>Mount it per round (key it by stage), so no earlier round's rows linger.</p>
 */
export function ScorecardEditor({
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
  const [form] = Form.useForm<FormValues>();
  const [loaded, setLoaded] = useState<Loaded>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Starts from what the round already has. A failed read offers a retry rather
  // than an empty form, which would quietly overwrite the real scorecard.
  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    scorecardsApi
      .get(jobId, stageId, controller.signal)
      .then((scorecard) => {
        setLoaded({
          status: 'ready',
          rows:
            scorecard.criteria.length > 0
              ? scorecard.criteria.map((criterion) => ({ name: criterion.name, guidance: criterion.guidance ?? '' }))
              : [{ ...EMPTY_CRITERION }],
        });
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setLoaded({ status: 'failed', message: apiErrorMessage(err, "We couldn't load this scorecard.") });
        }
      });
    return () => controller.abort();
  }, [open, jobId, stageId, attempt]);

  async function save(values: FormValues) {
    setSaving(true);
    setError(null);
    try {
      onSaved(await scorecardsApi.save(jobId, stageId, toCriteriaRequest(values.criteria)));
    } catch (err: unknown) {
      const unplaced: string[] = [];
      for (const { field, message } of apiFieldErrors(err)) {
        const row = ROW_FIELD.exec(field);
        if (row) {
          const part = row[2] === 'guidance' ? 'guidance' : 'name';
          form.setFields([{ name: ['criteria', Number(row[1]), part], errors: [message] }]);
        } else {
          unplaced.push(message);
        }
      }
      const placedAll = unplaced.length === 0 && apiFieldErrors(err).length > 0;
      setError(placedAll ? null : unplaced[0] ?? apiErrorMessage(err, "The scorecard couldn't be saved. Try again."));
    } finally {
      setSaving(false);
    }
  }

  /** A name changed: rows already showing an error check again, so fixing one repeat clears the other. */
  function revalidateNames() {
    const rows = (form.getFieldValue('criteria') as CriterionDraft[] | undefined) ?? [];
    const touched = rows
      .map((_, index): ['criteria', number, 'name'] => ['criteria', index, 'name'])
      .filter((path) => form.isFieldTouched(path));
    if (touched.length > 0) void form.validateFields(touched).catch(() => undefined);
  }

  const titleId = 'scorecard-editor-title';
  const ready = loaded.status === 'ready';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      destroyOnHidden
      size={520}
      title={<span id={titleId}>Interview scorecard</span>}
      aria-labelledby={titleId}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={saving} disabled={!ready} onClick={() => form.submit()}>
            Save scorecard
          </Button>
        </div>
      }
    >
      <p className="m-0 mb-1 text-small font-semibold text-slate-900">{stageName}</p>
      <p className="m-0 mb-5 text-small text-slate-600">
        List what interviewers rate each candidate on in this round. Each criterion is scored out of {SCORE_OUT_OF}.
        Candidates can move into the round once its scorecard is saved.
      </p>

      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      {loaded.status === 'loading' && <Skeleton active paragraph={{ rows: 4 }} />}

      {loaded.status === 'failed' && (
        <ErrorState
          title="We couldn't load this scorecard"
          description={loaded.message}
          onRetry={() => {
            setLoaded({ status: 'loading' });
            setAttempt((value) => value + 1);
          }}
        />
      )}

      {loaded.status === 'ready' && (
        <Form
          form={form}
          layout="vertical"
          requiredMark={false}
          initialValues={{ criteria: loaded.rows }}
          onFinish={(values) => void save(values)}
          onValuesChange={(changed: Partial<FormValues>) => {
            if (changed.criteria) revalidateNames();
          }}
        >
          <Form.List name="criteria">
            {(fields, { add, remove, move }) => (
              <>
                <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-label="Criteria">
                  {fields.map((field, index) => (
                    <li key={field.key} className="rounded-lg border border-solid border-slate-200 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-caption font-semibold text-slate-500">
                          Criterion {index + 1} · out of {SCORE_OUT_OF}
                        </span>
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
                            // A scorecard is never empty: the last criterion stays.
                            disabled={fields.length === 1}
                            onClick={() => remove(field.name)}
                          >
                            {null}
                          </Button>
                        </span>
                      </div>
                      <Form.Item
                        name={[field.name, 'name']}
                        label={`Criterion ${index + 1} name`}
                        className="mb-3"
                        rules={[
                          { required: true, whitespace: true, message: 'Give this criterion a name.' },
                          { max: NAME_MAX, message: `Keep it to ${NAME_MAX} characters.` },
                          {
                            validator: () => {
                              const rows = (form.getFieldValue('criteria') as CriterionDraft[] | undefined) ?? [];
                              return repeatedNameIndexes(rows).includes(index)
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
                    onClick={() => add({ ...EMPTY_CRITERION })}
                  >
                    Add criterion
                  </Button>
                  <span className="text-caption text-slate-500" aria-live="polite">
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
