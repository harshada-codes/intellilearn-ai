# Requirements — report baseline
Source: final Phase I report, printed pp. 5–8, 20–24, 57–64. IDs follow Table 3.1. Report describes five modules as completed; fresh build treats all as pending.

| ID | Module | Required capability |
|---|---|---|
| FR-01 | Authentication and User Management | Authenticate five roles; enforce authorized access. |
| FR-02 | Student Academic Profile | Maintain student profile and academic records, branch, division, semester, marks and results; attendance where available. |
| FR-03 | AI Semester Progression Engine | Generate semester roadmaps and weekly study plans from available academic information. |
| FR-04 | Personalized AI Learning | Recommend resources, activities, revision priorities and practice according to needs. |
| FR-05 | Student Performance Prediction | Analyze available academic information and generate evaluated predictions. |
| FR-06 | Weak Area Detection | Identify and rank potential weak subjects or topics using available evidence. |
| FR-07 | AI Tutor Using Generative AI | Conversational tutoring, concept explanations, practice and revision assistance. |
| FR-08 | Skill Gap Analysis | Compare recorded skills against selected career-role requirements. |
| FR-09 | Career Guidance | Suggest career paths using interests and skills. |
| FR-10 | Project Recommendation | Recommend projects based on interests, skills and learning objectives. |
| FR-11 | Hackathon Recommendation | Recommend relevant hackathons and technical events. |
| FR-12 | Internship Guidance | Support preparation and relevant opportunity discovery. |
| FR-13 | Placement Recommendation | Connect profiles with relevant placement roles and preparation needs. |
| FR-14 | Company Knowledge Base | Organize company-specific and role-specific preparation information. |
| FR-15 | Student Growth Tracker | Track academic and career milestones over time. |
| FR-16 | Role-Based Dashboards | Provide distinct views and permitted functions for five roles. |
| FR-17 | AI Student Journey Memory | Maintain longitudinal academic and career milestone history. |

Institutional hierarchy (shared, not module 18): COMP, IT, AIDS, MECH, CIVIL, ENTC; divisions A/B; semesters 1–8 across four year levels; teacher-subject allocation. Roles: Student, Teacher, Placement Officer, Recruiter, Administrator.

NFRs (Table 3.2): performance, security, reliability, scalability, usability, maintainability, availability, data integrity, compatibility, privacy, prediction accuracy evaluation, extensibility. Numerical targets are unspecified.

Mathematical model (Annexure A.3): normalized score P=100*marks/max; overall mean or weighted mean; prediction f(X;theta), linear regression illustrative not mandatory; weak when P<T; gap=max(0,T-P), rank descending; evaluate MAE and RMSE. Never infer topic weakness from subject marks alone. Dataset, target and thresholds unresolved.
