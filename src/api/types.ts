/**
 * TypeScript mirrors of the backend API contracts (DTOs).
 * Keep in sync with the backend DTOs (backend/src/main/java/com/talentpipe/.../dto).
 */

export interface TenantResponse {
  id: string;
  name: string;
  subdomain: string;
  industry: string | null;
  planTier: string;
  status: string;
  createdAt: string;
}

/**
 * The company's own profile, as the settings page needs it.
 *
 * <p>PROPOSED CONTRACT — no endpoint serves this yet. The backend exposes no
 * tenant controller at all, and {@code Tenant} carries only name, industry,
 * planTier and status; the contact block and description have no
 * column. The shape follows {@link TenantResponse}'s conventions (nullable
 * optionals, ISO timestamps) so that wiring `GET /tenant` is a change to
 * `src/api/company.ts` alone.</p>
 */
export interface CompanyProfileResponse {
  id: string;
  name: string;
  /**
   * Where the logo can be fetched from. A URL to the caller — how it is stored
   * is entirely the logo endpoint's business.
   */
  logoUrl: string | null;
  /** Wide banner behind the logo on the candidate-facing profile. */
  coverImageUrl: string | null;
  /** One line under the name, e.g. 'Hiring software for growing teams'. */
  tagline: string | null;
  industry: string | null;
  /** Private limited, public, partnership… */
  companyType: string | null;
  /** Headcount band, e.g. '51–200 employees'. */
  size: string | null;
  foundedYear: number | null;
  description: string | null;
  mission: string | null;
  vision: string | null;

  // Registration. Held for contracts and invoices, never candidate-facing.
  legalName: string | null;
  registrationNumber: string | null;

  // How the company operates.
  timezone: string | null;
  currency: string | null;
  language: string | null;
  /**
   * Perks, as stable identifiers rather than prose, so a candidate-facing
   * search can one day filter on them. Empty array, never null, so callers
   * never branch on "no benefits" twice.
   */
  benefits: string[];
  /** Contact address candidates and applicants reach the company on. */
  email: string | null;
  /** Where applications and candidate questions go, if not the main address. */
  hrEmail: string | null;
  phone: string | null;
  alternativePhone: string | null;
  website: string | null;
  linkedinUrl: string | null;
  facebookUrl: string | null;
  twitterUrl: string | null;
  instagramUrl: string | null;
  /** Street line, then the administrative parts as separate fields so they can
   *  be filtered and grouped later without parsing one free-text blob. */
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  /**
   * Every city the company operates from, headquarters included. The number of
   * offices is this list's length — a separate count would be a second source
   * of truth that goes stale the first time a branch opens.
   */
  officeLocations: string[];

  /**
   * Organization shape. An admin-defined vocabulary that jobs and people are
   * later filed under — the count is the array's length, never a separate
   * number, so the two can never disagree.
   */
  departments: string[];

  /**
   * Industries besides the main {@link industry}, at most three, from the same
   * list. A vacancy is filed under one of these or the main one. Absent from
   * servers older than this field.
   */
  additionalIndustries?: string[];

  planTier: string;
  status: string;
  /** Null until the profile has been edited at least once. */
  updatedAt: string | null;
}

/**
 * The editable subset. Identity and billing fields (id, planTier, status) are
 * deliberately absent: they are not the admin's to change from
 * this screen, so sending them would invite a backend that trusts them.
 *
 * <p>`logoUrl` is absent too — the logo has its own upload endpoint, because a
 * binary does not belong in a JSON patch of text fields.</p>
 */
export interface UpdateCompanyProfileRequest {
  /** Required — the backend enforces it and the frontend validator does too. */
  name: string;
  /** Required — candidates need a way to reach the company. */
  email: string;
  tagline: string | null;
  industry: string | null;
  companyType: string | null;
  size: string | null;
  foundedYear: number | null;
  description: string | null;
  mission: string | null;
  vision: string | null;
  benefits: string[];
  legalName: string | null;
  registrationNumber: string | null;
  timezone: string | null;
  currency: string | null;
  language: string | null;
  hrEmail: string | null;
  phone: string | null;
  alternativePhone: string | null;
  website: string | null;
  linkedinUrl: string | null;
  facebookUrl: string | null;
  twitterUrl: string | null;
  instagramUrl: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
  country: string | null;
  officeLocations: string[];
  departments: string[];
  /** Up to three more industries besides `industry`; the main one and repeats are dropped. */
  additionalIndustries: string[];
}

/**
 * Curated public view of a company, returned by GET /public/companies/{subdomain}.
 *
 * <p>A strict subset of {@link CompanyProfileResponse}: only the fields a
 * candidate needs to evaluate a prospective employer are included. Internal
 * details (legal name, registration number, HR email, billing info) are
 * deliberately absent — this endpoint is unauthenticated and candidate-facing.</p>
 */
export interface PublicCompanyProfileResponse {
  name: string;
  subdomain: string;
  logoUrl: string | null;
  coverImageUrl: string | null;
  tagline: string | null;
  description: string | null;
  industry: string | null;
  size: string | null;
  foundedYear: number | null;
  website: string | null;
  linkedinUrl: string | null;
  twitterUrl: string | null;
  instagramUrl: string | null;
  facebookUrl: string | null;
  city: string | null;
  country: string | null;
}

/** Which image an upload is for. The two have different shapes and limits. */
export type CompanyImageKind = 'logo' | 'cover';

export interface UserResponse {
  id: string;
  tenantId: string | null;
  tenantName: string | null;
  /**
   * The fixed role the API has always sent: COMPANY_ADMIN, HR_MANAGER,
   * INTERVIEWER, CANDIDATE or SUPER_ADMIN — or CUSTOM for a member of a role
   * the company defined. Kept for older screens; decide what to show from
   * {@link permissions}, and what to call the role from {@link roleName}.
   */
  role: string;
  /** The company role's id; absent for candidates and platform operators. */
  roleId?: string | null;
  /** What the company calls the role, e.g. "Owner" or "Hiring Coordinator". */
  roleName?: string | null;
  /**
   * Permission keys the role grants (`jobs.manage`, `team.invite`, …), in
   * catalogue order. Present on login, refresh and `/auth/me`; absent on a
   * user embedded in another response.
   */
  permissions?: string[];
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  createdAt: string;
}

/**
 * One account a sign-in could mean, offered when an email and password fit
 * more than one (`409 WORKSPACE_SELECTION_REQUIRED`).
 */
export interface WorkspaceChoice {
  accountId: string;
  type: 'COMPANY' | 'PLATFORM' | 'CANDIDATE';
  /** Company name; absent for platform and candidate accounts. */
  workspaceName?: string | null;
  subdomain?: string | null;
  logoUrl?: string | null;
  /** The person's role there, e.g. "Recruiter" or "Candidate". */
  roleName?: string | null;
}

/** The `details` of a `WORKSPACE_SELECTION_REQUIRED` error. */
export interface WorkspaceSelection {
  /** Single use; sent back with the chosen account to `POST /auth/login/select`. */
  selectionToken: string;
  expiresInSeconds: number;
  /** Companies by name, then the platform account, then the candidate one. */
  accounts: WorkspaceChoice[];
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  /** Access-token lifetime in seconds. */
  expiresIn: number;
  user: UserResponse;
}

/**
 * Company registration. No workspace address: the backend derives one from the
 * company name when none is sent, and the UI never asks for or shows it.
 */
export interface RegisterRequest {
  companyName: string;
  admin: {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
  };
}

export interface RegisterResponse {
  tenant: TenantResponse;
  admin: UserResponse;
}

/** Public candidate self-registration (no tenant). */
export interface CandidateRegisterRequest {
  fullName: string;
  identityCardNumber: string;
  address: string;
  contactNumber: string;
  email: string;
  password: string;
}

/**
 * The candidate module's own view of a candidate, returned by registration.
 * Candidates are tenant-independent, so this carries no tenant fields.
 */
export interface CandidateProfile {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
  createdAt: string;
}

/** Warning returned when fallback CV extraction still finds no readable text. */
export interface CvWarningResponse {
  code: 'UNSUPPORTED_CV' | string;
  label: string;
  message: string;
}

export type CvExtractionStatus = 'PENDING' | 'EXTRACTED' | 'EMPTY_OR_SCANNED' | 'FAILED';

export type CvDetailsStatus = 'PENDING' | 'EXTRACTED' | 'EMPTY_OR_SCANNED' | 'FAILED';

export interface CvExperienceItem {
  title: string | null;
  company: string | null;
  startDate: string | null;
  endDate: string | null;
  description: string | null;
}

export interface CvEducationItem {
  degree: string | null;
  fieldOfStudy: string | null;
  institution: string | null;
  graduationYear: number | null;
}

/** Structured CV details returned by GET /candidates/me/cv/details and ApplicantReview. */
export interface CandidateCvDetailsResponse {
  cvId: string;
  detailsStatus: CvDetailsStatus;
  editedByCandidate: boolean;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  summary: string | null;
  experienceYears: number | null;
  skills: string[];
  experience: CvExperienceItem[];
  education: CvEducationItem[];
  certifications: string[];
  languages: string[];
  extractedAt: string | null;
  candidateEditedAt: string | null;
  version: number;
  warning?: CvWarningResponse | null;
}

/** Body of PUT /candidates/me/cv/details. */
export interface UpdateCandidateCvDetailsRequest {
  version: number;
  fullName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  summary: string | null;
  experienceYears: number | null;
  skills: string[];
  experience: CvExperienceItem[];
  education: CvEducationItem[];
  certifications: string[];
  languages: string[];
}

/** A CV already stored against a candidate. Size and URL may be withheld. */
export interface CandidateCvResponse {
  fileName: string;
  sizeBytes: number | null;
  url: string | null;
  extractionStatus?: CvExtractionStatus | null;
  warning?: CvWarningResponse | null;
  details?: CandidateCvDetailsResponse | null;
}

/**
 * The signed-in candidate's own profile, behind the My profile page. Not the
 * self-registration response {@link CandidateProfile}.
 */
export interface MyCandidateProfileResponse {
  id: string;
  fullName: string;
  email: string;
  phone: string | null;
  /** National identity card (NIC) or passport number. */
  identityCardNumber: string | null;
  photoUrl: string | null;
  inTalentPool: boolean;
  cv: CandidateCvResponse | null;
}

/**
 * The parts of the `multipart/form-data` body that saves the signed-in
 * candidate's profile. Booleans travel as 'true' / 'false'; absent keys are
 * not sent.
 */
export interface UpdateMyCandidateProfileRequest {
  fullName: string;
  email: string;
  /** Empty when not given. */
  phone: string;
  /** Trimmed and upper-cased. Same name as on CandidateRegisterRequest. */
  identityCardNumber: string;
  addToTalentPool: boolean;
  photo?: File;
  /** Only ever present when `addToTalentPool` is true. */
  cv?: File;
  /** Drop the stored photo. */
  removePhoto?: boolean;
  /** Drop the stored CV while staying in the Talent Pool. */
  removeCv?: boolean;
}

/** Roles a company admin may invite (PB-003 / PB-004). */
export type InvitableRole = 'HR_MANAGER' | 'INTERVIEWER';

/**
 * Invitation payload. Carries no tenant: the invitee always joins the caller's
 * workspace, which the backend takes from the access token.
 */
export interface InviteUserRequest {
  firstName: string;
  lastName: string;
  email: string;
  /**
   * The company role to invite into — any role but Owner. Takes precedence
   * over {@link role}, which servers older than company roles still need.
   */
  roleId?: string;
  role?: InvitableRole;
}

/* --- Company roles (ADR-9) ------------------------------------------------ *
 * A role is a named set of permissions. Every workspace starts with Owner,
 * Recruiter and Interviewer and can add its own. Mirrors of the backend's
 * RoleResponse / RoleRequest / PermissionGroupResponse / RoleAuditEventResponse.
 */

/** One permission in the catalogue, as a role editor lists it. */
export interface PermissionDefinition {
  /** Stable key, e.g. `jobs.manage`. */
  key: string;
  label: string;
  description: string;
  /** Keys this one needs; granting it grants these too. */
  requires: string[];
}

export interface PermissionGroup {
  key: 'TEAM' | 'COMPANY' | 'VACANCIES' | 'HIRING' | 'INTERVIEWS' | string;
  label: string;
  permissions: PermissionDefinition[];
}

/** The three roles every workspace starts with; absent on a custom role. */
export type SystemRoleKey = 'OWNER' | 'RECRUITER' | 'INTERVIEWER';

export interface RoleResponse {
  id: string;
  name: string;
  description: string | null;
  systemRole: SystemRoleKey | null;
  /** True for the Owner role: it always holds every permission and cannot be edited. */
  locked: boolean;
  /** False for the three default roles. */
  deletable: boolean;
  permissions: string[];
  memberCount: number;
  /** Optimistic-lock counter; send it back on PUT. */
  version: number;
  createdAt: string;
  updatedAt: string | null;
}

export interface RoleRequest {
  name: string;
  description: string | null;
  permissions: string[];
  /** Required on PUT; ignored on create. */
  version?: number;
}

export type RoleAuditAction = 'ROLE_CREATED' | 'ROLE_UPDATED' | 'ROLE_DELETED' | 'MEMBER_ROLE_CHANGED';

export interface RoleAuditEvent {
  id: string;
  action: RoleAuditAction;
  actorUserId: string | null;
  roleId: string | null;
  roleName: string | null;
  /** The member a MEMBER_ROLE_CHANGED event is about. */
  targetUserId: string | null;
  previousValue: string | null;
  newValue: string | null;
  occurredAt: string;
}

/**
 * A row of the team screen: a member or a pending invitation. A superset of
 * {@link UserResponse} without the permission list.
 */
export interface TeamMemberResponse extends UserResponse {
  /** When the open invitation was sent; null once accepted. */
  invitationSentAt?: string | null;
  invitationExpiresAt?: string | null;
}

/* --- Vacancy hiring team (ADR-11) ----------------------------------------- */

/** A workspace member as another screen shows them. */
export interface MemberSummary {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  roleName: string | null;
  /** ACTIVE, INVITED, PENDING_VERIFICATION or DISABLED. */
  status: string;
}

/** Everyone who works on a vacancy. */
export interface HiringTeamResponse {
  vacancyId: string;
  recruiter: MemberSummary | null;
  hiringManager: MemberSummary | null;
  /** The rest of the hiring team, in the order they were added. */
  members: MemberSummary[];
}

/* --- Ideal candidate matching (V27) --------------------------------------- */

/**
 * What a weighted criterion is about. Only skills are weighted (V28); tools,
 * experience, education and certifications are context, never a share.
 */
export type MatchingCategory = 'TECHNICAL_SKILL';

/** How firmly a skill is asked for: a required skill is a must-have, a preferred skill preferred. */
export type MatchingRequirement = 'MUST_HAVE' | 'PREFERRED';

/** One weighted criterion as the job form sends it. The list's order is kept. */
export interface MatchingCriterionRequest {
  category: MatchingCategory;
  name: string;
  /** Its share of the 100%, 1–100; null while a draft has not decided it. */
  weightPercent: number | null;
  requirement: MatchingRequirement;
}

/** How a vacancy uses its ideal-person profile in screening (stored only this sprint). */
export type IdealPersonMode = 'OFF' | 'EXTRA_SCORE' | 'RULE';

/**
 * The ideal candidate: weighted skills sharing one 100%, plus unweighted
 * degree types and nice-to-have certifications. A draft may hold any total;
 * publishing needs exactly 100%.
 */
export interface IdealMatchingRequest {
  enabled: boolean;
  idealPersonMode?: IdealPersonMode;
  criteria: MatchingCriterionRequest[];
  degreeTypes: string[];
  niceToHaveCertifications: string[];
}

/** `GET /jobs/{id}/ideal-matching`. Company-side only. */
export interface IdealMatchingResponse {
  /** Whether the vacancy's pipeline template offers matching. */
  available: boolean;
  enabled: boolean;
  idealPersonMode?: IdealPersonMode;
  criteria: {
    id: string;
    category: MatchingCategory;
    name: string;
    /** 0 while a draft has not decided it. */
    weightPercent: number;
    requirement: MatchingRequirement;
    position: number;
  }[];
  totalWeightPercent: number;
  degreeTypes: string[];
  niceToHaveCertifications: string[];
}

/* --- Interview panels (V25) ---------------------------------------------- */

/**
 * The panel of one interview round, as a create, an edit or
 * `PUT /jobs/{id}/interview-panels` sends it. The round is named by its
 * position in the pipeline: a new vacancy's stages have no ids yet.
 *
 * <p>No count and nobody chosen means no panel yet, which a draft may have.
 * People need a count first, and never more people than it.</p>
 */
export interface InterviewPanelRequest {
  stagePosition: number;
  /** 1–10; null while undecided. */
  interviewerCount: number | null;
  /** Active company members, any role. */
  interviewerIds: string[];
}

/** One interview round of a vacancy and who runs it. Company-side only — never on the public board. */
export interface InterviewPanelResponse {
  stageId: string;
  position: number;
  name: string;
  benchmark: number | null;
  /** Null until someone decides how many interviewers the round needs. */
  interviewerCount: number | null;
  /** In the order they were added; a since-disabled member keeps their place until taken off. */
  interviewers: MemberSummary[];
}

/* --- Feature switches (PB-015, ADR-13) ------------------------------------ */

/** `PATCH /jobs/{id}/features`; a switch left out keeps its value. */
export interface VacancyFeaturesRequest {
  aiScreeningEnabled?: boolean;
  candidateMatchingEnabled?: boolean;
}

/** The company's switches (`/tenant/settings`). */
export interface TenantSettings {
  blindScreeningEnabled: boolean;
  aiScreeningDefault: boolean;
  candidateMatchingDefault: boolean;
  updatedAt: string | null;
}

export type TenantSettingsUpdate = Partial<Omit<TenantSettings, 'updatedAt'>>;

/* --- Public board facets --------------------------------------------------- */

export interface JobFilterOption {
  value: string;
  count: number;
}

/** The span of pay published vacancies state for one pay period and currency. */
export interface SalaryRangeOption {
  payPeriod: PayPeriod;
  /** Three-letter code, e.g. LKR. */
  currency: string;
  min: number;
  max: number;
  count: number;
}

/** `GET /public/jobs/filters`. The newer lists are absent on older servers. */
export interface JobFilterOptions {
  categories: JobFilterOption[];
  locations: JobFilterOption[];
  industries?: JobFilterOption[];
  employmentTypes?: JobFilterOption[];
  workplaceTypes?: JobFilterOption[];
  salaryRanges?: SalaryRangeOption[];
}

/** Uniform pagination envelope returned by every list endpoint. */
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

/**
 * Public job-board card: the candidate-facing part of a PUBLISHED vacancy.
 *
 * <p>Field names and vocabularies are the vacancy form's own
 * ({@link JobVacancyRequest}, below), so the backend can serve both from one
 * entity and a published vacancy reaches the board with the identifiers it was
 * saved with. Internal fields — recruiter, hiring manager, pipeline, status,
 * applicant count — are never public and are absent here. Everything past id,
 * title and companyName is optional: the board shows what it is given rather
 * than failing on a partial row. ASSUMED until GET /public/jobs returns real
 * rows. Text fields are plain text, never HTML.</p>
 */
export interface JobSummary {
  id: string;
  /** Unique, URL-safe name used in job links, e.g. "data-analyst-northwind-analytics". */
  slug?: string | null;
  title: string;
  companyName: string;
  companyLogoUrl?: string | null;
  department?: string | null;
  openings?: number | null;
  employmentType?: EmploymentType | null;
  workplaceType?: WorkplaceType | null;
  location?: string | null;
  /** ISO date. */
  applicationDeadline?: string | null;
  jobSummary?: string | null;
  requiredSkills?: string[] | null;
  minimumExperienceYears?: number | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  /** As the form stores it: 'LKR — Sri Lankan rupee'. */
  currency?: string | null;
  payPeriod?: PayPeriod | null;
  /** ISO timestamp of the move to PUBLISHED. */
  publishedAt?: string | null;
  /** False once the deadline has passed: the advert still shows, but an application would be refused. */
  acceptingApplications?: boolean | null;
  /** One of the company's industries, e.g. "Finance & Banking". */
  industry?: string | null;
}

/**
 * Where an application stands. The backend sends APPLIED, IN_REVIEW,
 * SHORTLISTED, HIRED, REJECTED and WITHDRAWN today; INTERVIEW and OFFERED are
 * not sent yet, and anything else is shown by name.
 */
export type ApplicationStatus =
  | 'APPLIED'
  | 'IN_REVIEW'
  | 'SHORTLISTED'
  | 'INTERVIEW'
  | 'OFFERED'
  | 'HIRED'
  | 'REJECTED'
  | 'WITHDRAWN';

/** One of the signed-in candidate's applications. GET /api/v1/applications. */
export interface CandidateApplicationResponse {
  id: string;
  jobId: string;
  candidateId: string;
  tenantId: string;
  jobTitle: string;
  /** An {@link ApplicationStatus}, typed loosely so a new stage never breaks the page. */
  status: string;
  /** ISO timestamp: when the application was submitted. */
  createdAt: string;
  /** ISO timestamp of the last status change. */
  updatedAt: string;
  withdrawnAt: string | null;
  /** When they were hired; null unless `status` is HIRED. Absent on older servers. */
  hiredAt?: string | null;
  /** The stage the applicant is really in, for honest progress steps. Absent on older servers. */
  currentStageId?: string | null;
  currentStageName?: string | null;
  currentStageType?: PipelineStageType | null;
  /** Warning when fallback extraction still found no readable text in the pinned CV. */
  cvWarning?: CvWarningResponse | null;
}

/** Public vacancy details: the card plus the rest of the advert. ASSUMED shape; there is no details endpoint yet. */
export interface JobDetail extends JobSummary {
  jobDescription?: string | null;
  keyResponsibilities?: string[] | null;
  preferredSkills?: string[] | null;
  /** Tools, technologies and platforms the role uses. */
  toolsAndTechnologies?: string[] | null;
  education?: string | null;
  certifications?: string[] | null;
  languageRequirements?: string[] | null;
  otherRequirements?: string | null;
  /** Benefit catalogue ids, e.g. 'HEALTH_INSURANCE' (see BENEFIT_CATALOGUE). */
  benefits?: string[] | null;
  workingDays?: WeekDay[] | null;
  workingHours?: string | null;
  shiftType?: ShiftType | null;
  expectedHoursPerWeek?: number | null;
}

/* --- Job vacancies (PB-011) ---------------------------------------------- */

export type EmploymentType = 'FULL_TIME' | 'PART_TIME' | 'CONTRACT' | 'INTERNSHIP' | 'TEMPORARY';
export type WorkplaceType = 'ON_SITE' | 'REMOTE' | 'HYBRID';
export type PayPeriod = 'HOURLY' | 'MONTHLY' | 'ANNUAL';
export type ShiftType = 'DAY' | 'NIGHT' | 'ROTATING' | 'FLEXIBLE';
/** Weekday identifiers, so a working week survives translation. */
export type WeekDay = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI' | 'SAT' | 'SUN';
/**
 * Where a vacancy is in its life (PB-018 → PB-022).
 *
 * <p>DRAFT is visible only inside the workspace; PUBLISHED is on the candidate
 * portal and accepting applications; CLOSED is still visible to the team but
 * takes no new applications; ARCHIVED has left every active list and is kept
 * for reporting. The legal moves between them live in
 * `VACANCY_TRANSITIONS` (`src/dashboard/jobVacancy.ts`) and are enforced by the
 * backend — the frontend only declines to offer the others.</p>
 */
export type VacancyStatus = 'DRAFT' | 'PUBLISHED' | 'CLOSED' | 'ARCHIVED';

/**
 * A vacancy as the creation form submits it — the body of `POST /jobs`
 * (`JobVacancyRequest` in talentpipe-backend).
 *
 * <p>Conventions: blank optionals travel as `null`, lists are always arrays
 * and never null, and every enumerated value is a stable identifier rather
 * than the words the UI happens to show.</p>
 *
 * <p>Tenant scope is absent by design — the backend derives it from the access
 * token, as `team.ts` and `company.ts` already do, so there is no request shape
 * that could file a vacancy under another company.</p>
 */
export interface JobVacancyRequest {
  /**
   * The basics are required to PUBLISH and optional on a DRAFT — a draft is a
   * partial vacancy by definition. Blank text travels as `''`, a blank choice
   * or date as `null`, so a draft never carries a value nobody chose.
   */
  title: string;
  department: string;
  /**
   * One of the company's industries (its profile lists them). Null asks for
   * the default: the main industry on a new vacancy, the current one on an edit.
   */
  industry?: string | null;
  openings: number;
  employmentType: EmploymentType | null;
  workplaceType: WorkplaceType | null;
  location: string;
  /** ISO date, no time: a deadline is a day, not an instant. Null on a draft without one. */
  applicationDeadline: string | null;

  jobSummary: string;
  jobDescription: string;
  keyResponsibilities: string[];

  requiredSkills: string[];
  preferredSkills: string[];
  /** Tools, technologies and platforms the person will use — Docker, Git, AWS. */
  toolsAndTechnologies?: string[];
  minimumExperienceYears: number | null;
  education: string | null;
  certifications: string[];
  languageRequirements: string[];
  otherRequirements: string | null;

  salaryMin: number | null;
  salaryMax: number | null;
  currency: string | null;
  payPeriod: PayPeriod | null;
  benefits: string[];

  workingDays: WeekDay[];
  workingHours: string | null;
  shiftType: ShiftType | null;
  expectedHoursPerWeek: number | null;

  /** Workspace user ids. Null until someone is assigned. */
  assignedRecruiterId: string | null;
  hiringManagerId: string | null;
  recruitmentPipelineId: string | null;
  screeningQuestions: string[];

  /**
   * PB-015 switches. Left out, a new vacancy takes the company's defaults
   * (`/tenant/settings`) and an edit keeps what the vacancy has.
   */
  aiScreeningEnabled?: boolean | null;
  candidateMatchingEnabled?: boolean | null;

  /**
   * The template whose pipeline the vacancy runs on — required, a draft
   * included. Its stages are copied to the vacancy when it is created, and the
   * template cannot change afterwards. 404 for a template that does not exist
   * or is another company's; 422 for an archived one.
   */
  pipelineTemplateId: string;
  /**
   * Screening settings, 0–100 with manual below auto. `null` takes the
   * template's value on create, and keeps the stored one on an edit.
   */
  autoThreshold: number | null;
  manualThreshold: number | null;
  blindModeEnabled: boolean | null;

  /**
   * Only DRAFT or PUBLISHED on create. Every later move goes through its own
   * lifecycle endpoint, never through a field edit.
   */
  status: VacancyStatus;

  /**
   * Who interviews in each interview round. Left out (or null), a new vacancy
   * starts without panels and an edit keeps the stored ones; sent, the list
   * replaces them all. Publishing needs every round to have exactly as many
   * interviewers as its count.
   */
  interviewPanels?: InterviewPanelRequest[] | null;

  /**
   * The ideal candidate reviewers compare applicants with. Left out (or
   * null), a new vacancy starts with matching off and an edit keeps the stored
   * profile; sent, it replaces it. Only where the pipeline template offers it.
   */
  idealMatching?: IdealMatchingRequest | null;
}

/**
 * An edit to a stored vacancy: every content field, no status.
 *
 * <p>Status is absent on purpose. Publishing, closing and archiving each have
 * their own endpoint with their own rules, and a PUT that could also flip
 * status would be a second, unguarded route to the same transition.</p>
 *
 * <p>`version` is the optimistic-lock token from the response being edited.
 * Two recruiters saving the same vacancy is a real case in a shared workspace;
 * the second save answers 409 rather than silently overwriting the first.</p>
 */
export type JobVacancyUpdateRequest = Omit<JobVacancyRequest, 'status' | 'pipelineTemplateId'> & {
  version: number;
};

/** The pipeline fields, as a stored vacancy reports them. */
type StoredPipelineFields = 'pipelineTemplateId' | 'autoThreshold' | 'manualThreshold' | 'blindModeEnabled';

/** A vacancy-owned stage copied from the selected template. */
export interface JobStageResponse extends PipelineStage {
  jobId: string;
}

/** A stored vacancy: everything submitted, plus what only the server knows. Panels are read separately. */
export interface JobVacancyResponse
  extends Omit<JobVacancyRequest, StoredPipelineFields | 'interviewPanels' | 'idealMatching'> {
  /** Whether the vacancy's pipeline template offers ideal candidate matching; the profile is read separately. */
  idealMatchingAvailable?: boolean;
  /** Whether the vacancy screens against its own ideal candidate. */
  idealMatchingEnabled?: boolean;
  /** Vacancy-owned snapshots, independent of later template edits. */
  stages?: JobStageResponse[];
  /**
   * The template the vacancy was created from. Null for vacancies older than
   * templates, and once the template is deleted — the vacancy keeps its own
   * copy of the pipeline either way.
   */
  pipelineTemplateId: string | null;
  /** The template's name when the vacancy was created; frozen. Null for vacancies older than templates. */
  pipelineTemplateName: string | null;
  stageCount: number | null;
  interviewRoundCount: number | null;
  /** Null only on a vacancy older than templates: it has no pipeline, so no screening settings. */
  autoThreshold: number | null;
  manualThreshold: number | null;
  blindModeEnabled: boolean;
  id: string;
  /** Optimistic-lock counter; echoed back on PUT. */
  version: number;
  /** Who filed it; null for vacancies filed before this was recorded. */
  createdBy?: string | null;
  /** Their name, so no screen needs the team roster to say who filed it. Null when unknown. */
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Set on the transition into each state; null until then. */
  publishedAt: string | null;
  closedAt: string | null;
  archivedAt: string | null;
  /**
   * Applications received. Null — not zero — until the applications module
   * exists: zero would claim that nobody applied, which nobody can know yet.
   */
  applicantCount: number | null;
}

/**
 * The stable reason the backend gives for a failure. Branch on this, never on
 * `message`: the message is a sentence for people and may be reworded, the
 * code is the contract and is only ever added to.
 */
export type ApiErrorCode =
  | 'VALIDATION_FAILED'
  | 'INVALID_REQUEST'
  | 'MALFORMED_REQUEST'
  | 'INVALID_PARAMETER'
  | 'MISSING_HEADER'
  | 'INVALID_CREDENTIALS'
  | 'AUTHENTICATION_REQUIRED'
  | 'INVALID_TOKEN'
  | 'ACCESS_DENIED'
  | 'ACCOUNT_NOT_VERIFIED'
  | 'INVITATION_NOT_ACCEPTED'
  | 'ACCOUNT_LOCKED'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'CONFLICT'
  | 'CONCURRENT_UPDATE'
  | 'WORKSPACE_SELECTION_REQUIRED'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'BUSINESS_RULE'
  /** A candidate can't move into an interview round with no scorecard yet; `details` names the round. */
  | 'SCORECARD_REQUIRED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

/** One invalid request field, so a form can show the message next to its input. */
export interface FieldErrorDetail {
  /** The field's path in the request body, e.g. `admin.password`. */
  field: string;
  message: string;
}

/** Uniform error envelope returned by the backend on every failure. */
export interface ApiError {
  timestamp: string;
  status: number;
  error: string;
  /** Absent only from servers older than the error codes. */
  code?: ApiErrorCode;
  message: string;
  path: string;
  /** Present on `VALIDATION_FAILED` only. */
  fieldErrors?: FieldErrorDetail[];
  /** Present for codes that carry a payload, e.g. `WORKSPACE_SELECTION_REQUIRED`. */
  details?: unknown;
}

/* --- Pipeline templates --------------------------------------------------- *
 * Mirrors of the backend DTOs in `com.talentpipe.pipeline.dto`
 * (PipelineTemplateRequest / PipelineTemplateResponse /
 * PipelineTemplateSummaryResponse / PipelineStageRequest / PipelineStageResponse).
 * Responses carry no tenantId: the backend scopes every query by the token.
 */

/**
 * One stage kind in a hiring pipeline. Post application is always first and
 * onboard always last; screening and the interview rounds sit between them.
 */
export type PipelineStageType = 'POST_APPLICATION' | 'SCREENING' | 'INTERVIEW' | 'ONBOARD';

/** Archived templates are kept, because jobs created from them point back at them. */
export type PipelineTemplateStatus = 'ACTIVE' | 'ARCHIVED';

export interface PipelineStage {
  id: string;
  /** 0-based and consecutive — the backend rejects any other numbering. Computed from screen order, never typed. */
  position: number;
  stageType: PipelineStageType;
  name: string;
  /** The interviewer score a candidate must reach, 0–100. Required on interview rounds; must be null elsewhere. */
  benchmark: number | null;
}

/** Fields the list and the full template share. */
interface PipelineTemplateBase {
  id: string;
  name: string;
  /** The backend stores a missing description as an empty string. */
  description: string | null;
  /** AI scores at or above this are shown as a strong match. */
  defaultAutoThreshold: number;
  /** AI scores from here up to the auto threshold are a possible match; lower ones a low match. */
  defaultManualThreshold: number;
  /** Whether jobs using this template may add an ideal-candidate scorecard. */
  idealMatchingEnabled: boolean;
  /** Vacancies created from it start with blind screening on (they may turn it off). */
  blindModeEnabled: boolean;
  status: PipelineTemplateStatus;
  stageCount: number;
  interviewRoundCount: number;
  createdAt: string;
  updatedAt: string;
  /** Set when the template is archived; null while active. */
  archivedAt: string | null;
}

/** A template with its stages in position order — `GET /pipeline-templates/{id}`. */
export interface PipelineTemplate extends PipelineTemplateBase {
  stages: PipelineStage[];
}

/** One row of `GET /pipeline-templates` (paged). No stages — the counts describe its shape. */
export type PipelineTemplateSummary = PipelineTemplateBase;

/** One stage of a create or update request. */
export type PipelineStageRequest = Omit<PipelineStage, 'id'>;

/** Body of `POST /pipeline-templates` and `PUT /pipeline-templates/{id}`. */
export interface PipelineTemplateRequest {
  name: string;
  description: string | null;
  defaultAutoThreshold: number;
  defaultManualThreshold: number;
  idealMatchingEnabled: boolean;
  stages: PipelineStageRequest[];
}

/* --- Applicant dashboard -------------------------------------------------- *
 * Mirrors of the backend DTOs in `com.talentpipe.application.dto`
 * (ApplicantPage / ApplicantRow / ApplicantCounts / ApplicantSummary), served
 * by GET /jobs/{jobId}/applicants and /summary. Tenant comes from the token.
 */

/** Where an application stands in the recruiter's review (backend `ReviewStatus`). */
export type ReviewStatus =
  | 'PENDING_SCREENING'
  | 'AUTO_ADVANCED'
  | 'MANUAL_REVIEW'
  | 'ADVANCED_BY_RECRUITER'
  /** Reached the Onboard stage. Only a move there sets it, and only undoing the hire clears it. */
  | 'HIRED'
  /** Below the manual threshold (overridable by an authorized person). */
  | 'AUTO_REJECTED'
  | 'REJECTED'
  | 'WITHDRAWN';

/** PENDING: the CV or the vacancy has no embedding yet; UNSUPPORTED_CV: no readable text after fallback. */
export type ApplicantScoreStatus = 'PENDING' | 'SCORED' | 'SCORING_FAILED' | 'UNSUPPORTED_CV';

export interface ApplicantStageRef {
  id: string;
  name: string;
  type: PipelineStageType;
}

export interface ApplicantRow {
  applicationId: string;
  /** The candidate's name, or "Applicant #n" in blind mode. */
  candidateName: string;
  /** Null in blind mode. */
  email: string | null;
  appliedAt: string;
  /** How closely the CV matches the vacancy, 0–100; null until both have been read by the AI. */
  score: number | null;
  scoreStatus: ApplicantScoreStatus;
  reviewStatus: ReviewStatus;
  /** Null when the vacancy does not run on a pipeline. */
  currentStage: ApplicantStageRef | null;
  /** When they were hired; null unless `reviewStatus` is HIRED. */
  hiredAt?: string | null;
  /** Warning when fallback extraction still found no readable text. */
  warning?: CvWarningResponse | null;
}

/** Per group, independent of the list's filter and search. */
export interface ApplicantCounts {
  all: number;
  /** Moved on: by a recruiter, or by the automatic screening of older applications. */
  autoAdvanced: number;
  /** Of `autoAdvanced`, the ones a recruiter moved on. */
  advancedByRecruiter: number;
  manualReview: number;
  pending: number;
  rejected: number;
  withdrawn: number;
  /** Not part of `autoAdvanced`: they are no longer in the running. */
  hired: number;
}

export interface ApplicantThresholds {
  auto: number;
  manual: number;
  /** False when the vacancy has no pipeline and the defaults (80 / 70) apply. */
  fromPipeline: boolean;
}

export interface ApplicantPage extends PageResponse<ApplicantRow> {
  counts: ApplicantCounts;
  thresholds: ApplicantThresholds;
  /** Names and emails hidden; search is ignored. */
  blindMode: boolean;
  lastChangedAt: string | null;
}

export interface ApplicantSummary {
  counts: ApplicantCounts;
  lastChangedAt: string | null;
}

/** A vacancy as the applicants area lists it (GET /applicants/vacancies). No advert, no company details. */
export interface ApplicantVacancy {
  id: string;
  title: string;
  department: string;
  location: string;
  employmentType: EmploymentType | null;
  status: VacancyStatus;
  publishedAt: string | null;
  applicationDeadline: string | null;
  blindMode: boolean;
  counts: ApplicantCounts;
  /** When the newest application arrived; null when nobody has applied. */
  lastAppliedAt: string | null;
}

/** What one line of an application's history records (backend `StageEventType`). */
export type ApplicationEventType =
  | 'SUBMITTED'
  | 'AI_SCREENED'
  | 'SCREENING_FAILED'
  | 'SCREENING_SKIPPED'
  | 'ADVANCED'
  | 'SHORTLISTED'
  | 'STAGE_CHANGED'
  | 'STATUS_CHANGED'
  | 'REJECTED'
  | 'HIRED'
  | 'WITHDRAWN'
  | 'INTERVIEW_RESULT'
  | 'DECISION_OVERRIDDEN';

export type ScreeningOutcome = 'AUTO_ADVANCED' | 'MANUAL_REVIEW' | 'AUTO_REJECTED';

/** Who or what caused a history line: platform/candidate, AI screening, or a company member. */
export type HistoryOrigin = 'SYSTEM' | 'AUTOMATIC' | 'MANUAL';

export interface ApplicantHistoryEntry {
  type: ApplicationEventType;
  at: string;
  fromStage: string | null;
  toStage: string | null;
  fromReviewStatus: ReviewStatus | null;
  toReviewStatus: ReviewStatus | null;
  /** Null: the system did it. */
  actorName: string | null;
  reason: string | null;
  /** The score, on a screening line. */
  score: number | null;
  /** Whether an AI auto-advance was held in screening for a missing scorecard. */
  heldForScorecard?: boolean;
  /** Who caused this line; absent on older servers (the UI infers it). */
  origin?: HistoryOrigin;
}

/** One application in full (GET /applications/{id}/review). */
export interface ApplicantReview {
  /** In blind mode: "Applicant #n", and the contact details are null. */
  candidate: { name: string; email: string | null; phone: string | null; location: string | null };
  application: {
    id: string;
    appliedAt: string;
    /** The status the candidate sees. */
    status: string;
    reviewStatus: ReviewStatus;
    decidedAt: string | null;
    /** When they were hired; null unless `reviewStatus` is HIRED. */
    hiredAt?: string | null;
    /** Sent back with a decision, so one made on a stale copy is refused (409). */
    version: number;
    vacancy: { id: string; title: string; status: VacancyStatus; blindMode: boolean };
  };
  /** How closely the CV matches the vacancy, worked out as it is read. Null until there is something to compare. */
  score: {
    status: 'PENDING' | 'SCORED' | 'SCORING_FAILED' | 'UNSUPPORTED_CV';
    overallScore: number | null;
    /** Which band the score falls in. Advice only: it never moves the application. */
    outcome: ScreeningOutcome | null;
    autoThresholdUsed: number | null;
    manualThresholdUsed: number | null;
    modelVersion: string | null;
    scoredAt: string | null;
  } | null;
  thresholds: ApplicantThresholds;
  /** In pipeline order. `benchmark` is the pass mark on interview rounds; null otherwise. */
  stages: { id: string; name: string; type: PipelineStageType; position: number; benchmark: number | null }[];
  currentStageId: string | null;
  /** Oldest first. */
  history: ApplicantHistoryEntry[];
  /**
   * Null when they applied without a CV. In blind mode the file itself can't be
   * opened: `maskedText` is its text with the identity hidden, or null while
   * the CV has no readable text. Outside blind mode it is always null.
   */
  cv: { fileName: string; mimeType: string; sizeBytes: number; maskedText: string | null } | null;
  /** Extracted or candidate-corrected CV details (blind-masked until Onboard). */
  cvDetails?: CandidateCvDetailsResponse | null;
  /** Warning when fallback extraction still found no readable text. */
  cvWarning?: CvWarningResponse | null;
}

/* --- CV matches ------------------------------------------------------------ *
 * Mirrors of `com.talentpipe.matching.dto` (GET /jobs/{jobId}/cv-matches).
 */

/** Why the company may see a CV's match: the person applied, is in the talent pool, or both. */
export type CvMatchSource = 'APPLICANT' | 'TALENT_POOL' | 'BOTH';

/** One CV compared with a vacancy. Carries no name, contact detail or CV text, on purpose. */
export interface CvJobMatch {
  jobId: string;
  cvId: string;
  candidateId: string;
  /** Similarity from 0 to 1. */
  score: number;
  modelVersion: string;
  source: CvMatchSource;
}

export interface CvJobMatchList {
  jobId: string;
  /** Closest match first. */
  matches: CvJobMatch[];
}

/* --- Overview --------------------------------------------------------------- *
 * Mirrors of `com.talentpipe.analytics.dto.Overview` (GET /overview).
 */

/** An applicant as an overview row names them: "Applicant #n" while blind mode hides who they are. */
export interface OverviewPerson {
  applicationId: string;
  jobId: string;
  jobTitle: string;
  name: string;
  blind: boolean;
}

/** One of the best matches nobody has decided on yet. */
export interface OverviewTopCandidate {
  person: OverviewPerson;
  score: number;
  /** The job's own, so the same score can be a strong match for one job and a possible one for another. */
  thresholds: ApplicantThresholds;
  appliedAt: string;
}

/** Someone in an interview round now. There is no interview date: scheduling is not stored. */
export interface OverviewInterview {
  person: OverviewPerson;
  stageName: string;
  /** Names of the round's panel. */
  interviewers: string[];
  /** The signed-in member is on that panel. */
  yours: boolean;
  /** When they entered the round. */
  since: string;
}

export interface OverviewActivity {
  id: string;
  person: OverviewPerson;
  type: ApplicationEventType;
  toStage: string | null;
  /** The status a `STATUS_CHANGED` set. */
  toStatus: string | null;
  /** Null when the candidate or the platform did it. */
  actorName: string | null;
  origin: HistoryOrigin;
  at: string;
}

/** Someone hired: they reached the Onboard stage of a job, whatever became of the job since. */
export interface OverviewHire {
  person: OverviewPerson;
  hiredAt: string;
  /** Null when whoever moved them is no longer known. */
  hiredBy: string | null;
  /** Whole days from application to hire. */
  daysToHire: number;
}

export interface OverviewHires {
  last30Days: number;
  /** Over the hires in `months`; null when there are none, so it is never a made-up 0. */
  averageDaysToHire: number | null;
  /** Six calendar months in the company's time zone, oldest first, quiet months included. `month` is "2026-12". */
  months: { month: string; count: number }[];
  /** Newest first. */
  recent: OverviewHire[];
}

export interface Overview {
  /** False: that part covers only the jobs the signed-in member works on. */
  scope: { allJobs: boolean; allApplicants: boolean };
  /** `total` counts every status, so zero means no job was ever created. */
  jobs: { open: number; drafts: number; total: number };
  /** Applicants to published jobs. `active` leaves out the hired, who are no longer in the running. */
  applicants: {
    active: number;
    awaitingReview: number;
    inInterview: number;
    hired: number;
    rejected: number;
    withdrawn: number;
  };
  /** All four kinds in pipeline order; the counts add up to `applicants.active` and `applicants.hired`. */
  stages: { type: PipelineStageType; count: number }[];
  topCandidates: OverviewTopCandidate[];
  interviews: OverviewInterview[];
  /** Newest first. */
  activity: OverviewActivity[];
  /** Hires for closed and archived jobs too: a hire stays a hire once its job is filled. */
  hires: OverviewHires;
}

/* --- Pipeline board -------------------------------------------------------- *
 * Mirrors of `com.talentpipe.application.dto.PipelineBoard` (GET
 * /jobs/{jobId}/board, PATCH /applications/{id}/stage) and of the interview
 * scorecard DTOs (GET/PUT /jobs/{jobId}/stages/{stageId}/scorecard).
 */

/** One stage of a vacancy's board. */
export interface BoardColumn {
  id: string;
  name: string;
  type: PipelineStageType;
  position: number;
  /** Active applicants on the stage. */
  count: number;
  /** Interview rounds only: whether a scorecard is defined. Null for other stages. */
  scorecardDefined: boolean | null;
}

/** One applicant on the board. */
export interface BoardCard {
  applicationId: string;
  /** The candidate's name; in blind mode "Applicant #n" until they reach the Onboard stage. */
  candidateName: string;
  score: number | null;
  scoreStatus: ApplicantScoreStatus;
  reviewStatus: ReviewStatus;
  status: string;
  appliedAt: string;
  /** The stage the applicant is on; null only when the vacancy has no stages. */
  stageId: string | null;
  /** Sent back with a move, so a stale board can't overwrite a newer change. */
  version: number;
  /** When the applicant entered the stage they are on now. Absent or null until the server sends it. */
  stageEnteredAt?: string | null;
  /** When they were hired; null unless `reviewStatus` is HIRED. */
  hiredAt?: string | null;
  /** Warning when fallback extraction still found no readable text. */
  warning?: CvWarningResponse | null;
}

export interface PipelineBoard {
  jobId: string;
  blind: boolean;
  thresholds: ApplicantThresholds;
  lastChangedAt: string | null;
  stages: BoardColumn[];
  cards: BoardCard[];
  /** Rejected and withdrawn applicants, whether or not they were returned. */
  inactiveCount: number;
}

/** `details` of a `SCORECARD_REQUIRED` error: the interview round that lacks one. */
export interface ScorecardRequiredDetails {
  stageId: string;
}

export interface ScorecardCriterion {
  id: string;
  position: number;
  name: string;
  guidance: string | null;
  /** What the criterion is scored out of: always 10. */
  maxScore: number;
}

/** An interview round's scorecard; no criteria means none is defined yet. */
export interface Scorecard {
  stageId: string;
  stageName: string;
  /** What every criterion is scored out of: always 10. */
  maxScore: number;
  /** Up to 20, in the order interviewers see them. */
  criteria: ScorecardCriterion[];
  /** When it was last saved; null while none is defined. */
  updatedAt: string | null;
}

/** One interview round of a vacancy, and whether its scorecard is defined (GET /jobs/{jobId}/scorecards). */
export interface ScorecardSummary {
  stageId: string;
  stageName: string;
  position: number;
  defined: boolean;
  criterionCount: number;
}

export interface ScorecardCriterionRequest {
  name: string;
  guidance?: string;
}

/* --- Interviews ------------------------------------------------------------ *
 * Mirrors of the backend interview DTOs (S9-FS1 / S9-FS2).
 */

export type InterviewStatus = 'SCHEDULED' | 'RESCHEDULED' | 'CANCELLED';
export type InterviewLocationType = 'IN_PERSON' | 'ONLINE';
export type InterviewRecommendation = 'STRONG_HIRE' | 'HIRE' | 'NO_HIRE' | 'STRONG_NO_HIRE';
export type InterviewResultOutcome = 'PASSED' | 'BELOW_PASS_MARK';
export type InterviewAction = 'SCHEDULED' | 'RESCHEDULED' | 'CANCELLED';

export interface InterviewHistoryEntry {
  action: InterviewAction;
  at: string;
  actorName: string | null;
  previousState: Record<string, unknown>;
  newState: Record<string, unknown>;
}

export interface InterviewFeedbackScore {
  criterionId: string | null;
  criterionName: string;
  position: number;
  score: number;
}

export interface InterviewFeedback {
  id: string;
  interviewerId: string;
  interviewerName: string | null;
  recommendation: InterviewRecommendation;
  notes: string | null;
  submittedAt: string;
  averageScore: number | null;
  scores: InterviewFeedbackScore[];
}

export interface InterviewFeedbackSummary {
  submittedCount: number;
  panelCount: number;
  complete: boolean;
  averageScore: number | null;
  passMark: number | null;
  outcome: InterviewResultOutcome | null;
  recordedAt: string | null;
}

/** One interview as the company's applicant screens see it. */
export interface Interview {
  id: string;
  applicationId: string;
  jobId: string;
  stageId: string;
  roundName: string;
  roundPosition: number;
  passMark: number | null;
  startAt: string;
  endAt: string;
  date: string;
  time: string;
  durationMinutes: number;
  timeZone: string;
  locationType: InterviewLocationType;
  location: string;
  status: InterviewStatus;
  createdBy: string | null;
  createdByName: string | null;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  panel: MemberSummary[];
  history: InterviewHistoryEntry[];
  feedback: InterviewFeedback[];
  feedbackSummary: InterviewFeedbackSummary;
  myFeedbackSubmitted: boolean;
}

export interface ScheduleInterviewRequest {
  stageId: string;
  date: string;
  time: string;
  timeZone: string;
  durationMinutes?: number;
  locationType: InterviewLocationType;
  location: string;
  panelUserIds: string[];
}

export interface RescheduleInterviewRequest {
  date: string;
  time: string;
  timeZone: string;
  durationMinutes?: number;
  locationType: InterviewLocationType;
  location: string;
  panelUserIds: string[];
}

export interface InterviewFeedbackRequest {
  recommendation: InterviewRecommendation;
  notes?: string;
  scores: { criterionId: string; score: number }[];
}

/** One of the signed-in candidate's own interviews (never carries scores or notes). */
export interface CandidateInterview {
  id: string;
  applicationId: string;
  jobId: string;
  jobTitle: string | null;
  stageId: string;
  roundName: string;
  roundPosition: number;
  startAt: string;
  endAt: string;
  date: string;
  time: string;
  durationMinutes: number;
  timeZone: string;
  locationType: InterviewLocationType;
  location: string;
  status: InterviewStatus;
  updatedAt: string;
  panel: { id: string; name: string }[];
}

/** One interview the signed-in company member is on the panel of. */
export interface InterviewerInterview {
  id: string;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  candidateName: string;
  stageId: string;
  roundName: string;
  roundPosition: number;
  passMark: number | null;
  startAt: string;
  endAt: string;
  date: string;
  time: string;
  durationMinutes: number;
  timeZone: string;
  locationType: InterviewLocationType;
  location: string;
  status: InterviewStatus;
  feedbackSubmitted: boolean;
  feedbackComplete: boolean;
  resultOutcome: InterviewResultOutcome | null;
}

/** What an in-app notification is about. */
export type NotificationType =
  | 'NEW_APPLICATION'
  | 'APPLICATION_WITHDRAWN'
  | 'APPLICATION_STATUS_CHANGED'
  | 'INTERVIEW_SCHEDULED'
  | 'INTERVIEW_RESCHEDULED'
  | 'INTERVIEW_CANCELLED'
  | 'INTERVIEW_PANEL_REMOVED'
  | 'FEEDBACK_OWED';

/** One of the signed-in person's own notifications. The text and the link are made here, from its type. */
export interface AppNotification {
  id: string;
  type: NotificationType;
  createdAt: string;
  read: boolean;
  applicationId: string;
  jobId: string;
  jobTitle: string;
  /** For candidates only. */
  companyName: string | null;
  /** For company members only; "Applicant #3" while blind hiring hides the name. */
  applicantName: string | null;
  /** The status the candidate was told about, on APPLICATION_STATUS_CHANGED. */
  applicationStatus: ApplicationStatus | null;
  /** The interview as it stands now, when it is about one. */
  interview: { id: string; roundName: string; startAt: string; timeZone: string } | null;
}
