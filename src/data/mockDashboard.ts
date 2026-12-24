/**
 * Mock data powering the company admin dashboard.
 *
 * TODO(sprint2): replace every export here with real API calls once the
 * invitation, tenant-update, job and pipeline endpoints land (see
 * docs/DECISIONS.md). The shapes below intentionally mirror the backend DTO
 * conventions so the swap is a drop-in replacement inside the pages.
 */

import type { InvitableRole } from '../api/types';

/** Company roles as they appear in the mock team fixtures. */
type TeamRole = 'COMPANY_ADMIN' | InvitableRole;

interface TeamMember {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: TeamRole;
  status: 'ACTIVE';
  joinedAt: string;
}

interface PendingInvite {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: InvitableRole;
  invitedAt: string;
  invitedBy: string;
}

export interface FunnelStage {
  label: string;
  count: number;
}

interface UpcomingInterview {
  id: string;
  candidateName: string;
  jobTitle: string;
  dayLabel: string;
  time: string;
  interviewerName: string;
  type: 'VIDEO' | 'ONSITE' | 'PHONE';
}

export interface ActivityItem {
  id: string;
  icon: 'user-plus' | 'briefcase' | 'calendar' | 'check' | 'envelope';
  text: string;
  time: string;
}

/** Headline KPIs shown on the overview page. */
export const overviewStats = {
  candidatesInPipeline: 306,
  interviewsThisWeek: 14,
};

/** Company-wide hiring funnel (all open jobs, last 90 days). */
export const hiringFunnel: FunnelStage[] = [
  { label: 'Applied', count: 486 },
  { label: 'Screening', count: 172 },
  { label: 'Interview', count: 64 },
  { label: 'Offer', count: 18 },
  { label: 'Hired', count: 11 },
];

export const recruitmentHealth = {
  avgTimeToHireDays: 18,
  offerAcceptanceRate: 86,
  hiredThisMonth: 5,
};

export const teamMembers: TeamMember[] = [
  {
    id: 'mem-1',
    firstName: 'Nimal',
    lastName: 'Perera',
    email: 'nimal@acme.com',
    role: 'HR_MANAGER',
    status: 'ACTIVE',
    joinedAt: 'Jan 12, 2026',
  },
  {
    id: 'mem-2',
    firstName: 'Sachini',
    lastName: 'Fernando',
    email: 'sachini@acme.com',
    role: 'HR_MANAGER',
    status: 'ACTIVE',
    joinedAt: 'Feb 3, 2026',
  },
  {
    id: 'mem-3',
    firstName: 'Kasun',
    lastName: 'Silva',
    email: 'kasun@acme.com',
    role: 'INTERVIEWER',
    status: 'ACTIVE',
    joinedAt: 'Feb 18, 2026',
  },
  {
    id: 'mem-4',
    firstName: 'Tharushi',
    lastName: 'Jayasinghe',
    email: 'tharushi@acme.com',
    role: 'INTERVIEWER',
    status: 'ACTIVE',
    joinedAt: 'Mar 2, 2026',
  },
  {
    id: 'mem-5',
    firstName: 'Dilshan',
    lastName: 'Wickramasinghe',
    email: 'dilshan@acme.com',
    role: 'INTERVIEWER',
    status: 'ACTIVE',
    joinedAt: 'Mar 21, 2026',
  },
];

export const pendingInvites: PendingInvite[] = [
  {
    id: 'inv-1',
    firstName: 'Amaya',
    lastName: 'Rathnayake',
    email: 'amaya@acme.com',
    role: 'HR_MANAGER',
    invitedAt: '2 days ago',
    invitedBy: 'You',
  },
  {
    id: 'inv-2',
    firstName: 'Ravindu',
    lastName: 'Gunasekara',
    email: 'ravindu.g@acme.com',
    role: 'INTERVIEWER',
    invitedAt: '4 days ago',
    invitedBy: 'You',
  },
  {
    id: 'inv-3',
    firstName: 'Ishara',
    lastName: 'Bandara',
    email: 'ishara@acme.com',
    role: 'INTERVIEWER',
    invitedAt: '1 week ago',
    invitedBy: 'Nimal Perera',
  },
];

export const upcomingInterviews: UpcomingInterview[] = [
  {
    id: 'int-1',
    candidateName: 'Malith Jayasuriya',
    jobTitle: 'Senior Frontend Engineer',
    dayLabel: 'Today',
    time: '10:30 AM',
    interviewerName: 'Kasun Silva',
    type: 'VIDEO',
  },
  {
    id: 'int-2',
    candidateName: 'Sanduni Herath',
    jobTitle: 'Product Manager',
    dayLabel: 'Today',
    time: '2:00 PM',
    interviewerName: 'Nimal Perera',
    type: 'ONSITE',
  },
  {
    id: 'int-3',
    candidateName: 'Chamath Weerasinghe',
    jobTitle: 'Backend Engineer (Java)',
    dayLabel: 'Tomorrow',
    time: '9:00 AM',
    interviewerName: 'Dilshan Wickramasinghe',
    type: 'VIDEO',
  },
  {
    id: 'int-4',
    candidateName: 'Nethmi Gunawardena',
    jobTitle: 'UX Designer',
    dayLabel: 'Tomorrow',
    time: '11:30 AM',
    interviewerName: 'Tharushi Jayasinghe',
    type: 'PHONE',
  },
  {
    id: 'int-5',
    candidateName: 'Pasindu Ekanayake',
    jobTitle: 'Senior Frontend Engineer',
    dayLabel: 'Wed, Jul 22',
    time: '3:30 PM',
    interviewerName: 'Kasun Silva',
    type: 'VIDEO',
  },
];

export const activityFeed: ActivityItem[] = [
  {
    id: 'act-1',
    icon: 'check',
    text: 'Sanduni Herath accepted the offer for Product Manager',
    time: '2 hours ago',
  },
  {
    id: 'act-2',
    icon: 'user-plus',
    text: 'You invited Amaya Rathnayake as HR Manager',
    time: '2 days ago',
  },
  {
    id: 'act-3',
    icon: 'calendar',
    text: 'Interview scheduled with Malith Jayasuriya (Senior Frontend Engineer)',
    time: '2 days ago',
  },
  {
    id: 'act-4',
    icon: 'briefcase',
    text: 'UX Designer role published to the careers page',
    time: '3 days ago',
  },
  {
    id: 'act-5',
    icon: 'envelope',
    text: '12 new applications for Backend Engineer (Java)',
    time: '4 days ago',
  },
];

// The company profile seed used to live here. It now belongs to the API layer
// (src/api/company.ts), which owns the whole record — mock or real — so the
// settings page never has to know which of the two it is reading.

export const planUsage = {
  seatsTotal: 15,
};
