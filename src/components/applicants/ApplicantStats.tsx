import { CheckCircleOutlined, CloseCircleOutlined, EyeOutlined, TeamOutlined, TrophyOutlined } from '@ant-design/icons';
import type { ApplicantCounts } from '../../api/types';
import { needReview } from '../../dashboard/applicants';
import { StatCard } from '../dashboard/StatCard';

/**
 * The figures above the applicant list. They follow the server's
 * summary as it is polled, so a new application shows here at once, before
 * the list is reloaded.
 */
export function ApplicantStats({ counts }: Readonly<{ counts: ApplicantCounts }>) {
  const cards = [
    { label: 'Total applicants', value: counts.all, icon: TeamOutlined },
    { label: 'Need review', value: needReview(counts), icon: EyeOutlined },
    { label: 'Advanced', value: counts.autoAdvanced, icon: CheckCircleOutlined },
    { label: 'Hired', value: counts.hired, icon: TrophyOutlined },
    { label: 'Rejected', value: counts.rejected, icon: CloseCircleOutlined },
  ];
  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-5 max-lg:[&>*:first-child]:col-span-2">
      {cards.map((card) => (
        <StatCard key={card.label} label={card.label} value={String(card.value)} icon={card.icon} />
      ))}
    </div>
  );
}
