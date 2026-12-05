export type Role = "student" | "instructor" | "admin";
export type ExamStatus = "draft" | "published" | "archived";
export type QuestionType = "mcq" | "true_false" | "short" | "descriptive";
export type MonitoringMode = "off" | "browser" | "camera";
export type AttemptStatus = "in_progress" | "submitted" | "expired";

export interface Exam {
  id: string; title: string; description: string; duration_minutes: number;
  starts_at: string | null; ends_at: string | null; max_attempts: number;
  shuffle_questions: boolean; shuffle_options: boolean; passing_score: string; access_code: string;
  status: ExamStatus; results_published: boolean; monitoring_mode: MonitoringMode; audio_monitoring: boolean; question_count: number; total_points: string;
}
export interface ChoiceIn { id?: string; text: string; is_correct: boolean }
export interface Question {
  id: string; type: QuestionType; text: string; points: string;
  tf_answer: boolean | null; accepted_answers: string[]; choices: ChoiceIn[];
}
export interface DashboardStats {
  exams: { total: number; draft: number; published: number; archived: number };
  attempts: { in_progress: number; finished: number; needs_grading: number };
}
export interface AttemptRow {
  id: string; student_email: string; student_name: string; attempt_number: number; status: AttemptStatus;
  started_at: string; submitted_at: string | null; score: string | null; max_score: string; needs_grading: boolean;
}
export interface Result {
  results_available: boolean; submitted_at: string | null;
  score?: string; max_score?: string; percent?: string; passed?: boolean;
}
export interface StudentExam {
  id: string; title: string; description: string; duration_minutes: number; starts_at: string | null;
  ends_at: string | null; max_attempts: number; attempts_used: number; requires_code: boolean;
  is_open: boolean; active_attempt: string | null; monitoring_mode: MonitoringMode; audio_monitoring: boolean;
}
export interface StudentAttemptRow {
  id: string; exam: { id: string; title: string }; attempt_number: number; status: AttemptStatus;
  started_at: string; result: Result;
}
export interface AnswerValue { selected_choice: string | null; text_value: string; bool_value: boolean | null }
export interface AttemptQuestion {
  id: string; type: QuestionType; text: string; points: string; choices?: { id: string; text: string }[];
}
export interface AttemptPayload {
  id: string; exam: { id: string; title: string }; status: AttemptStatus; monitoring_mode: MonitoringMode; audio_monitoring: boolean;
  started_at: string; expires_at: string;
  remaining_seconds: number; questions: AttemptQuestion[]; answers: Record<string, AnswerValue>; result: Result;
}
export interface ReviewQuestion {
  id: string; type: QuestionType; text: string; points: string; tf_answer: boolean | null; accepted_answers: string[];
  choices: { id: string; text: string; is_correct: boolean }[]; manual: boolean;
  answer: (AnswerValue & { points_awarded: string | null; feedback: string }) | null;
}
export interface Review {
  id: string; student: string; status: AttemptStatus; score: string | null; max_score: string;
  needs_grading: boolean; questions: ReviewQuestion[];
}

export type Severity = "info" | "low" | "medium" | "high";
export interface MonEvent {
  id: string; attempt_id: string; student_name: string; event_type: string; severity: Severity; confidence: number;
  occurred_at: string; source_module: string; metadata: Record<string, unknown>; review_status: string;
}
export interface Participant {
  attempt_id: string; student_name: string; student_email: string; status: AttemptStatus;
  camera: string; microphone: string; connection: "online" | "offline" | "unknown"; last_seen: number | null;
  counts: Record<Severity, number>; recent_events: MonEvent[]; risk: RiskInfo | null; receivedAt?: number;
}

export type RiskLevel = "low" | "medium" | "high";
export interface RiskInfo { score: number; level: RiskLevel }
export interface RiskDetail extends RiskInfo {
  attempt_id: string; summary: string; correlated_events_merged: number; excluded_by_review: number;
  thresholds: { medium: number; high: number }; disclaimer: string;
  contributions: { type: string; label: string; incidents: number; points: number; pattern_bonus: number }[];
}
export type ReportItem =
  | { kind: "marker"; at: string; label: string }
  | { kind: "event"; at: string; id: string; event_type: string; severity: Severity; confidence: number; source_module: string; metadata: Record<string, unknown>; review_status: string }
  | { kind: "answer"; at: string; question_number: number | null; changes: number }
  | { kind: "annotation"; at: string; id: string; text: string; author: string; event_id: string | null }
  | { kind: "review"; at: string; event_id: string; old: string; new: string; reviewer: string; note: string };
export interface Report {
  attempt: { id: string; student_name: string; student_email: string; status: AttemptStatus; exam_title: string };
  risk: RiskDetail | null; disclaimer: string; items: ReportItem[];
}
export interface NetworkReportData {
  groups: { ip_masked: string; members: { attempt_id: string; name: string }[]; overlap_minutes: number; uncertainty: string; notes: string[] }[];
  ip_changes: { attempt_id: string; student_name: string; addresses: string[] }[];
  limitations: string[]; scope: string;
}
