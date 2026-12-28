import { CalendarOutlined } from '@ant-design/icons';
import { Drawer, Form, Grid, Input, Radio, Select, Skeleton } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { apiErrorMessage } from '../../api/client';
import { jobsApi } from '../../api/jobs';
import { interviewsApi } from '../../api/interviews';
import type {
  Interview,
  InterviewLocationType,
  InterviewPanelResponse,
  MemberSummary,
} from '../../api/types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { ErrorState } from '../dashboard/ErrorState';

export interface InterviewStageOption {
  id: string;
  name: string;
  type: string;
  position: number;
}

interface ScheduleValues {
  stageId: string;
  date: string;
  time: string;
  timeZone: string;
  locationType: InterviewLocationType;
  location: string;
  panelUserIds: string[];
}

const COMMON_TIME_ZONES = [
  'Asia/Colombo',
  'UTC',
  'Asia/Kolkata',
  'Asia/Dubai',
  'Asia/Singapore',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
];

function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function memberName(member: MemberSummary): string {
  const name = `${member.firstName ?? ''} ${member.lastName ?? ''}`.trim();
  return name || member.email;
}

function todayIso(): string {
  const now = new Date();
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

/**
 * Books or reschedules an interview: the round, local date/time and time zone,
 * where it takes place (an address or an online link) and the panel chosen
 * from that round's configured interviewers. Required fields are validated
 * before anything is sent; the server's own clear errors (such as a double
 * booking) are shown in place.
 */
export function ScheduleInterviewModal({
  open,
  applicationId,
  jobId,
  candidateName,
  stages,
  defaultStageId,
  interview,
  onClose,
  onSaved,
}: Readonly<{
  open: boolean;
  applicationId: string;
  jobId: string;
  candidateName?: string;
  /** The vacancy's stages, used to offer its interview rounds. */
  stages: readonly InterviewStageOption[];
  defaultStageId?: string | null;
  /** When set, the modal reschedules this interview instead of creating one. */
  interview?: Interview | null;
  onClose: () => void;
  onSaved?: (saved: Interview) => void;
}>) {
  const screens = Grid.useBreakpoint();
  const [form] = Form.useForm<ScheduleValues>();
  const [panels, setPanels] = useState<InterviewPanelResponse[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rounds = useMemo(
    () => stages.filter((stage) => stage.type === 'INTERVIEW').sort((a, b) => a.position - b.position),
    [stages],
  );
  const editing = !!interview;

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setPanels(null);
    setLoadError(null);
    jobsApi
      .interviewPanels(jobId)
      .then((answer) => {
        if (!cancelled) setPanels(answer);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(apiErrorMessage(err, "We couldn't load this vacancy's interview panels."));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [open, jobId, attempt]);

  const stageId = Form.useWatch('stageId', form);
  const activeStageId = stageId ?? interview?.stageId ?? defaultStageId ?? rounds[0]?.id ?? '';
  const activePanel = panels?.find((panel) => panel.stageId === activeStageId) ?? null;

  useEffect(() => {
    if (!open || panels === null) return;
    const initialStage =
      interview?.stageId ??
      (defaultStageId && rounds.some((round) => round.id === defaultStageId) ? defaultStageId : rounds[0]?.id) ??
      '';
    const configured = panels.find((panel) => panel.stageId === initialStage)?.interviewers ?? [];
    form.setFieldsValue({
      stageId: initialStage,
      date: interview?.date ?? todayIso(),
      time: interview?.time ? interview.time.slice(0, 5) : '10:00',
      timeZone: interview?.timeZone ?? localTimeZone(),
      locationType: interview?.locationType ?? 'ONLINE',
      location: interview?.location ?? '',
      panelUserIds: interview ? interview.panel.map((member) => member.id) : configured.map((member) => member.id),
    });
    setError(null);
  }, [open, panels, interview, defaultStageId, rounds, form]);

  const panelOptions = useMemo(() => {
    if (activePanel) {
      return activePanel.interviewers.map((member) => ({ value: member.id, label: memberName(member) }));
    }
    if (interview && interview.stageId === activeStageId) {
      return interview.panel.map((member) => ({ value: member.id, label: memberName(member) }));
    }
    return [];
  }, [activePanel, interview, activeStageId]);

  const timeZones = useMemo(() => {
    const zones = new Set<string>([localTimeZone(), ...COMMON_TIME_ZONES]);
    if (interview?.timeZone) zones.add(interview.timeZone);
    if (typeof form.getFieldValue('timeZone') === 'string' && form.getFieldValue('timeZone')) {
      zones.add(form.getFieldValue('timeZone'));
    }
    return [...zones].map((zone) => ({ value: zone, label: zone }));
  }, [form, interview]);

  function onValuesChange(changed: Partial<ScheduleValues>) {
    if (changed.stageId && changed.stageId !== activeStageId) {
      const panel = panels?.find((item) => item.stageId === changed.stageId);
      form.setFieldValue('panelUserIds', panel?.interviewers.map((member) => member.id) ?? []);
    }
  }

  async function submit() {
    let values: ScheduleValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    if (!values.panelUserIds || values.panelUserIds.length === 0) {
      setError('Choose at least one interviewer for this round.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = {
        date: values.date,
        time: values.time.length === 5 ? values.time : values.time.slice(0, 5),
        timeZone: values.timeZone,
        durationMinutes: interview?.durationMinutes ?? 60,
        locationType: values.locationType,
        location: values.location.trim(),
        panelUserIds: values.panelUserIds,
      };
      const saved = interview
        ? await interviewsApi.reschedule(interview.id, payload)
        : await interviewsApi.schedule(applicationId, { ...payload, stageId: values.stageId });
      onSaved?.(saved);
      onClose();
    } catch (err: unknown) {
      setError(apiErrorMessage(err, "The interview couldn't be saved. Check the details and try again."));
    } finally {
      setSaving(false);
    }
  }

  const title = editing ? 'Reschedule interview' : 'Schedule interview';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      placement="right"
      destroyOnHidden
      size={screens.md ? 520 : '100%'}
      closable={{ 'aria-label': 'Close' }}
      title={title}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={saving}
            disabled={panels === null || loadError !== null || panelOptions.length === 0}
            onClick={() => void submit()}
          >
            {editing ? 'Save changes' : 'Schedule interview'}
          </Button>
        </div>
      }
    >
      <p className="m-0 mb-1 flex items-center gap-2 text-small font-semibold text-slate-900">
        <CalendarOutlined aria-hidden className="text-primary-600" />
        {candidateName ? `Interview with ${candidateName}` : 'Interview details'}
      </p>
      <p className="m-0 mb-5 text-small text-slate-600">
        Choose the round, date and time in the time zone that applies, where you will meet, and the panel.
      </p>

      {error && (
        <Alert tone="error" className="mb-4">
          {error}
        </Alert>
      )}

      {loadError ? (
        <div role="alert">
          <ErrorState
            title="We couldn't load the interview panels"
            description={loadError}
            onRetry={() => setAttempt((n) => n + 1)}
          />
        </div>
      ) : panels === null ? (
        <Skeleton active paragraph={{ rows: 5 }} />
      ) : (
        <Form<ScheduleValues>
          form={form}
          layout="vertical"
          requiredMark={false}
          onValuesChange={onValuesChange}
          onFinish={() => void submit()}
        >
          <Form.Item
            label="Interview round"
            name="stageId"
            rules={[{ required: true, message: 'Choose an interview round.' }]}
          >
            <Select
              disabled={editing}
              options={rounds.map((round) => ({ value: round.id, label: round.name }))}
              placeholder="Choose a round"
            />
          </Form.Item>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Form.Item
              label="Date"
              name="date"
              rules={[
                { required: true, message: 'Choose a date.' },
                { pattern: /^\d{4}-\d{2}-\d{2}$/, message: 'Use a valid date.' },
              ]}
            >
              <Input type="date" aria-label="Interview date" />
            </Form.Item>
            <Form.Item
              label="Time"
              name="time"
              rules={[
                { required: true, message: 'Choose a time.' },
                { pattern: /^\d{2}:\d{2}/, message: 'Use a valid time.' },
              ]}
            >
              <Input type="time" aria-label="Interview time" />
            </Form.Item>
          </div>

          <Form.Item
            label="Time zone"
            name="timeZone"
            rules={[{ required: true, message: 'Choose a time zone.' }]}
          >
            <Select showSearch options={timeZones} placeholder="Choose a time zone" />
          </Form.Item>

          <Form.Item
            label="Where will it take place?"
            name="locationType"
            rules={[{ required: true }]}
          >
            <Radio.Group
              options={[
                { value: 'ONLINE', label: 'Online link' },
                { value: 'IN_PERSON', label: 'In person' },
              ]}
            />
          </Form.Item>

          <Form.Item
            noStyle
            shouldUpdate={(previous, next) => previous.locationType !== next.locationType}
          >
            {({ getFieldValue }) => {
              const online = getFieldValue('locationType') === 'ONLINE';
              return (
                <Form.Item
                  label={online ? 'Meeting link' : 'Place'}
                  name="location"
                  rules={[
                    { required: true, whitespace: true, message: online ? 'Enter the meeting link.' : 'Enter the place.' },
                    () => ({
                      validator(_, value: string) {
                        if (!online || !value || value.trim() === '' || /^https?:\/\/\S+$/i.test(value.trim())) {
                          return Promise.resolve();
                        }
                        return Promise.reject(new Error('Enter a valid http(s) meeting link.'));
                      },
                    }),
                  ]}
                >
                  <Input
                    maxLength={500}
                    aria-label={online ? 'Meeting link' : 'Place'}
                    placeholder={online ? 'https://meet.google.com/…' : 'Office address'}
                  />
                </Form.Item>
              );
            }}
          </Form.Item>

          {activePanel && activePanel.interviewers.length === 0 && (
            <Alert tone="warning" className="mb-4">
              This round has no interview panel configured yet. Add interviewers to the vacancy first.
            </Alert>
          )}
          <Form.Item
            label="Panel"
            name="panelUserIds"
            rules={[
              {
                validator: (_, value: string[] | undefined) =>
                  value && value.length > 0
                    ? Promise.resolve()
                    : Promise.reject(new Error('Choose at least one interviewer.')),
              },
            ]}
          >
            <Select
              mode="multiple"
              allowClear
              showSearch
              optionFilterProp="label"
              options={panelOptions}
              placeholder="Choose interviewers"
              aria-label="Interview panel"
            />
          </Form.Item>
        </Form>
      )}
    </Drawer>
  );
}
