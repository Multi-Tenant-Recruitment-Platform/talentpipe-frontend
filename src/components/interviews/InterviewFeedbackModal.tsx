import { CheckCircleOutlined } from '@ant-design/icons';
import { Drawer, Form, Grid, Input, Select, Skeleton } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { apiErrorMessage } from '../../api/client';
import { interviewsApi } from '../../api/interviews';
import { pipelineBoardApi } from '../../api/pipelineBoard';
import type {
  Interview,
  InterviewRecommendation,
  Scorecard,
} from '../../api/types';
import { ErrorState } from '../dashboard/ErrorState';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';

const RECOMMENDATIONS: { value: InterviewRecommendation; label: string }[] = [
  { value: 'STRONG_HIRE', label: 'Strong hire' },
  { value: 'HIRE', label: 'Hire' },
  { value: 'NO_HIRE', label: 'No hire' },
  { value: 'STRONG_NO_HIRE', label: 'Strong no hire' },
];

interface FeedbackValues {
  recommendation: InterviewRecommendation;
  notes?: string;
  scores: Record<string, number | string | undefined>;
}

/**
 * A panellist's interview feedback, built from the round's scorecard: every
 * criterion out of 10, notes and a recommendation. Submitted once and never
 * editable afterwards.
 */
export function InterviewFeedbackModal({
  open,
  interview,
  subject,
  onClose,
  onSaved,
}: Readonly<{
  open: boolean;
  interview: Pick<Interview, 'id' | 'jobId' | 'stageId' | 'roundName'>;
  /** Who and what the feedback is about, where the page behind doesn't already say so. */
  subject?: string;
  onClose: () => void;
  onSaved?: (saved: Interview) => void;
}>) {
  const screens = Grid.useBreakpoint();
  const [form] = Form.useForm<FeedbackValues>();
  const [scorecard, setScorecard] = useState<Scorecard | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setScorecard(null);
    setLoadError(null);
    pipelineBoardApi
      .scorecard(interview.jobId, interview.stageId)
      .then((answer) => {
        if (!cancelled) {
          setScorecard(answer);
          const scores: Record<string, undefined> = {};
          answer.criteria.forEach((criterion) => {
            scores[criterion.id] = undefined;
          });
          // No recommendation chosen for them: it is sent once and can't be changed.
          form.setFieldsValue({ recommendation: undefined, notes: '', scores });
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(apiErrorMessage(err, "We couldn't load this round's scorecard."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, interview.jobId, interview.stageId, form, attempt]);

  const criteria = useMemo(() => scorecard?.criteria ?? [], [scorecard]);

  async function submit() {
    let values: FeedbackValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const scores = criteria.map((criterion) => ({
      criterionId: criterion.id,
      score: Number(values.scores[criterion.id]),
    }));
    if (scores.some((score) => !Number.isInteger(score.score) || score.score < 0 || score.score > 10)) {
      setError('Score every criterion with a whole number from 0 to 10.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await interviewsApi.submitFeedback(interview.id, {
        recommendation: values.recommendation,
        ...(values.notes?.trim() ? { notes: values.notes.trim() } : {}),
        scores,
      });
      onSaved?.(saved);
      onClose();
    } catch (err: unknown) {
      setError(apiErrorMessage(err, "Your feedback couldn't be submitted. Check the scores and try again."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement="right"
      destroyOnHidden
      size={screens.md ? 520 : '100%'}
      closable={{ 'aria-label': 'Close' }}
      title="Interview feedback"
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            icon={<CheckCircleOutlined aria-hidden />}
            loading={saving}
            disabled={scorecard === null || loadError !== null || criteria.length === 0}
            onClick={() => void submit()}
          >
            Submit feedback
          </Button>
        </div>
      }
    >
      {subject && <p className="m-0 mb-1 text-lead font-semibold text-slate-900">{subject}</p>}
      <p className="m-0 mb-1 text-small font-semibold text-slate-900">
        {interview.roundName}
      </p>
      <p className="m-0 mb-5 text-small text-slate-600">
        Score each criterion out of 10, add your notes and recommendation. Feedback is sent once and cannot be changed.
      </p>

      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      {loadError ? (
        <ErrorState
          title="We couldn't load the scorecard"
          description={loadError}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      ) : scorecard === null ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : criteria.length === 0 ? (
        <Alert tone="warning">This interview round has no scorecard criteria yet.</Alert>
      ) : (
        <Form<FeedbackValues> form={form} layout="vertical" requiredMark={false}>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-3 text-small font-semibold text-slate-900">Scores (out of 10)</legend>
            <div className="flex flex-col gap-3">
              {criteria.map((criterion) => (
                <Form.Item
                  key={criterion.id}
                  label={criterion.name}
                  extra={criterion.guidance || undefined}
                  name={['scores', criterion.id]}
                  rules={[
                    { required: true, message: `Score ${criterion.name}.` },
                    {
                      validator: (_, value) => {
                        if (value === undefined || value === null || value === '') {
                          return Promise.resolve();
                        }
                        const number = Number(value);
                        if (!Number.isInteger(number) || number < 0 || number > 10) {
                          return Promise.reject(new Error('Use a whole number from 0 to 10.'));
                        }
                        return Promise.resolve();
                      },
                    },
                  ]}
                >
                  <Input
                    type="number"
                    min={0}
                    max={10}
                    step={1}
                    maxLength={2}
                    aria-label={`Score for ${criterion.name}`}
                  />
                </Form.Item>
              ))}
            </div>
          </fieldset>

          <Form.Item
            label="Recommendation"
            name="recommendation"
            rules={[{ required: true, message: 'Choose a recommendation.' }]}
          >
            <Select options={RECOMMENDATIONS} aria-label="Recommendation" placeholder="Choose a recommendation" />
          </Form.Item>

          <Form.Item label="Notes" name="notes">
            <Input.TextArea
              rows={4}
              maxLength={4000}
              showCount
              aria-label="Interview notes"
              placeholder="What went well, what concerns you, anything the hiring team should know."
            />
          </Form.Item>
        </Form>
      )}
    </Drawer>
  );
}
