# Logical database proposal (not executable SQL)
Report §4.7 identifies User, UserRole, StudentProfile, AcademicRecord, AttendanceRecord, PerformancePrediction, WeakArea, Branch, Division, Semester, Subject, TeacherAssignment. Figure 4.6 embeds role, semester and attendance in other entities; proposal separates them. Auth owns passwords. UUID PKs, FK constraints, timestamps, restrictive RLS and versioned migrations. Fields below are proposed, not report mandates.

## Foundation (13 tables)
- profiles: id (auth.users FK), full_name, account_status, timestamps; optional phone/avatar.
- roles: id, unique name, description; five configured roles.
- user_roles: id, user_id, role_id, assigned_by, assigned_at; proposed one active role.
- branches: id, unique code, name, active.
- academic_years: id, session name, start/end dates, active.
- semesters: id, unique number 1–8, year_level 1–4.
- divisions: id, branch_id, semester_id, academic_year_id, name; composite uniqueness.
- subjects: id, branch_id, semester_id, code, name, syllabus_pattern, optional credits, active.
- teacher_assignments: id, teacher_id, subject_id, division_id, active, assigned_at.
- student_profiles: id, unique user_id, unique enrollment_number, roll_number, admission_year, timestamps.
- student_enrollments: id, student_id, division_id, status, enrolled_at, completed_at; preserve history.
- academic_records: id, enrollment_id, subject_id, assessment_type/name/date, obtained_marks, maximum_marks, recorded_by, timestamps.
- attendance_records: id, enrollment_id, subject_id, date, total_sessions, attended_sessions, recorded_by, created_at.

## Extensions (32 proposed tables)
Academic intelligence: performance_predictions (student/enrollment/model/target/score/input snapshot/date), weak_areas (student/subject/record/topic/score/target/gap/date), subject_targets (subject/assessment/threshold), ml_model_versions (algorithm/dataset/version/metrics/artifact/date).
Learning: semester_roadmaps (enrollment/objectives/status/date), weekly_study_plans (roadmap/week/dates), study_tasks (plan/subject/title/priority/status/due), learning_resources (subject/title/type/URL/source), learning_recommendations (student/resource/weak area/reason/date).
Tutor: ai_conversations (student/subject/title/timestamps), ai_messages (conversation/sender/content/model/date).
Career: skills, student_skills (student/skill/proficiency/verification), career_roles, career_role_skills (role/skill/required proficiency), skill_gap_results (student/role/skill/levels/date), career_recommendations (student/role/reason/date), project_recommendations (student/title/description/difficulty/skills/date).
Opportunities: companies, recruiter_profiles (user/company/verification), hackathons, internships (company), placement_opportunities (company/career role), company_knowledge (company/role/category/content/source), opportunity_recommendations (student/type/exactly one opportunity FK/reason/date).
Growth: student_projects, student_certifications, student_experiences, growth_snapshots (student/enrollment/metrics/date), student_journey_memory (student/event/summary/source/time).
Support: audit_logs, system_settings.

## Constraints and migration gates
Marks 0≤obtained≤maximum, maximum>0; attendance 0≤attended≤total; percentages 0–100. Enforce subject/enrollment/assignment branch-semester consistency at DB level. Define composite uniqueness, FK delete behavior, indexes and status domains before SQL. Never allow self role escalation. Apply RLS and test negative cases before exposing tables. Create incrementally; table count 45 is a planning estimate, not fixed scope. No remote reset. Seed only approved reference configuration and isolated synthetic fixtures.
