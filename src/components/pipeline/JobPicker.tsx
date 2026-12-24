import { CheckOutlined, EyeInvisibleOutlined, SearchOutlined, SolutionOutlined } from '@ant-design/icons';
import { Select } from 'antd';
import { useMemo, useState } from 'react';
import type { ApplicantVacancy } from '../../api/types';
import { filterJobs } from '../../dashboard/pipelineBoard';

type JobOption = { value: string; label: string; job: ApplicantVacancy; live: boolean };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Live in green, closed in slate — and said in words beside it, so colour is never the only sign. */
function StatusDot({ live }: Readonly<{ live: boolean }>) {
  return <span aria-hidden className={`inline-block size-2 shrink-0 rounded-pill ${live ? 'bg-success' : 'bg-slate-400'}`} />;
}

/** One job in the list: its title, where it is, and who is waiting on it. */
function JobRow({ option, selected }: Readonly<{ option: JobOption; selected: boolean }>) {
  const { job, live } = option;
  const where = [job.department, job.location].filter(Boolean).join(' · ');
  return (
    <span className="flex items-start gap-2.5 py-1">
      <span className="mt-1.5">
        <StatusDot live={live} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="truncate font-semibold text-slate-900">{job.title || 'Untitled vacancy'}</span>
          {job.blindMode && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-pill bg-highlight-bg px-1.5 text-caption font-medium text-highlight-text">
              <EyeInvisibleOutlined aria-hidden />
              Blind
            </span>
          )}
        </span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-caption text-slate-500">
          <span className="sr-only">{live ? 'Live. ' : 'Closed. '}</span>
          {where && <span>{where}</span>}
          {where && <span aria-hidden>·</span>}
          <span>{plural(job.counts.all, 'applicant', 'applicants')}</span>
        </span>
      </span>
      {selected && <CheckOutlined aria-hidden className="mt-1 text-[13px] text-primary-600" />}
    </span>
  );
}

/**
 * Chooses the job whose pipeline is shown. A searchable list — by title,
 * department or location — of the live jobs, then the closed ones still
 * interviewing; each row says where the job is and how many applied.
 *
 * <p>Still an antd Select underneath: the keyboard, the search box and the
 * screen-reader announcements are the library's, not rebuilt here.</p>
 */
export function JobPicker({
  live,
  closed,
  value,
  onChange,
}: Readonly<{
  live: ApplicantVacancy[];
  closed: ApplicantVacancy[];
  /** The chosen job's id; undefined when the address names a job not in the list. */
  value: string | undefined;
  onChange: (jobId: string) => void;
}>) {
  const [search, setSearch] = useState('');

  const all = useMemo<JobOption[]>(
    () => [
      ...live.map((job) => ({ value: job.id, label: job.title || 'Untitled vacancy', job, live: true })),
      ...closed.map((job) => ({ value: job.id, label: job.title || 'Untitled vacancy', job, live: false })),
    ],
    [live, closed],
  );

  const options = useMemo(() => {
    const found = filterJobs(all.map((option) => ({ ...option.job, option })), search).map((match) => match.option);
    const groups = [
      { title: 'Live jobs', options: found.filter((option) => option.live) },
      { title: 'Closed', options: found.filter((option) => !option.live) },
    ];
    return groups
      .filter((group) => group.options.length > 0)
      .map((group) => ({
        label: (
          <span className="text-caption font-semibold uppercase tracking-caps text-slate-500">
            {group.title} ({group.options.length})
          </span>
        ),
        title: group.title,
        options: group.options,
      }));
  }, [all, search]);

  const chosen = all.find((option) => option.value === value);

  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="text-caption font-semibold uppercase tracking-caps text-slate-300">Job</span>
      <Select<string, JobOption>
        aria-label="Job"
        size="large"
        className="w-[min(22rem,calc(100vw-5.5rem))]"
        prefix={<SolutionOutlined aria-hidden className="text-slate-500" />}
        value={chosen ? chosen.value : undefined}
        placeholder="Choose a job"
        options={options as unknown as JobOption[]}
        onChange={(next) => {
          setSearch('');
          onChange(next);
        }}
        onOpenChange={(open) => {
          if (!open) setSearch('');
        }}
        showSearch={{ searchValue: search, onSearch: setSearch, filterOption: false }}
        labelRender={() =>
          chosen ? (
            <span className="flex min-w-0 items-center gap-2">
              <StatusDot live={chosen.live} />
              <span className="truncate font-semibold text-slate-900">{chosen.label}</span>
            </span>
          ) : null
        }
        optionRender={(option) => <JobRow option={option.data} selected={option.value === value} />}
        popupMatchSelectWidth={448}
        listHeight={360}
        notFoundContent={
          <span className="flex flex-col items-center gap-1 px-2 py-5 text-center text-small text-slate-500">
            <SearchOutlined aria-hidden className="text-[18px] text-slate-400" />
            {search.trim() ? `No jobs match “${search.trim()}”` : 'No jobs yet'}
            <span className="text-caption">Search by title, department or location.</span>
          </span>
        }
      />
    </label>
  );
}
