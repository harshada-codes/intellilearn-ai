// Generated from the local public schema by Supabase CLI.
export type Json = string | number | boolean | null | {
    [key: string]: Json | undefined;
} | Json[];
export type Database = {
    "public": {
        Tables: {
            "academic_records": {
                Row: {
                    "assessment_id": string;
                    "created_at": string;
                    "enrollment_subject_id": string;
                    "id": string;
                    "observation": string;
                    "obtained_marks": number | null;
                    "recorded_by_assignment_id": string;
                    "released_at": string | null;
                    "revision": number;
                    "updated_at": string;
                    "voided_at": string | null;
                };
                ComputedFields: never;
                Insert: {
                    "assessment_id": string;
                    "created_at"?: string;
                    "enrollment_subject_id": string;
                    "id"?: string;
                    "observation": string;
                    "obtained_marks"?: number | null;
                    "recorded_by_assignment_id": string;
                    "released_at"?: string | null;
                    "revision"?: number;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Update: {
                    "assessment_id"?: string;
                    "created_at"?: string;
                    "enrollment_subject_id"?: string;
                    "id"?: string;
                    "observation"?: string;
                    "obtained_marks"?: number | null;
                    "recorded_by_assignment_id"?: string;
                    "released_at"?: string | null;
                    "revision"?: number;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "academic_records_assessment_id_fkey";
                        columns: [
                            "assessment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "assessments";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "academic_records_enrollment_subject_id_fkey";
                        columns: [
                            "enrollment_subject_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "enrollment_subjects";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "academic_records_recorded_by_assignment_id_fkey";
                        columns: [
                            "recorded_by_assignment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "teacher_assignments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "academic_years": {
                Row: {
                    "created_at": string;
                    "ends_on": string;
                    "id": string;
                    "name": string;
                    "source_reference": string | null;
                    "starts_on": string;
                    "updated_at": string;
                };
                ComputedFields: never;
                Insert: {
                    "created_at"?: string;
                    "ends_on": string;
                    "id"?: string;
                    "name": string;
                    "source_reference"?: string | null;
                    "starts_on": string;
                    "updated_at"?: string;
                };
                Update: {
                    "created_at"?: string;
                    "ends_on"?: string;
                    "id"?: string;
                    "name"?: string;
                    "source_reference"?: string | null;
                    "starts_on"?: string;
                    "updated_at"?: string;
                };
                Relationships: [
                ];
            };
            "assessments": {
                Row: {
                    "assessed_on": string;
                    "assessment_key": string;
                    "assessment_type": string;
                    "created_at": string;
                    "division_id": string;
                    "id": string;
                    "maximum_marks": number;
                    "revision": number;
                    "subject_id": string;
                    "title": string;
                    "updated_at": string;
                    "voided_at": string | null;
                };
                ComputedFields: never;
                Insert: {
                    "assessed_on": string;
                    "assessment_key": string;
                    "assessment_type": string;
                    "created_at"?: string;
                    "division_id": string;
                    "id"?: string;
                    "maximum_marks": number;
                    "revision"?: number;
                    "subject_id": string;
                    "title": string;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Update: {
                    "assessed_on"?: string;
                    "assessment_key"?: string;
                    "assessment_type"?: string;
                    "created_at"?: string;
                    "division_id"?: string;
                    "id"?: string;
                    "maximum_marks"?: number;
                    "revision"?: number;
                    "subject_id"?: string;
                    "title"?: string;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "assessments_division_id_fkey";
                        columns: [
                            "division_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "divisions";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "assessments_subject_id_fkey";
                        columns: [
                            "subject_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "attendance_records": {
                Row: {
                    "attended_on": string;
                    "attended_sessions": number;
                    "created_at": string;
                    "enrollment_subject_id": string;
                    "id": string;
                    "recorded_by_assignment_id": string;
                    "released_at": string | null;
                    "revision": number;
                    "total_sessions": number;
                    "updated_at": string;
                    "voided_at": string | null;
                };
                ComputedFields: never;
                Insert: {
                    "attended_on": string;
                    "attended_sessions": number;
                    "created_at"?: string;
                    "enrollment_subject_id": string;
                    "id"?: string;
                    "recorded_by_assignment_id": string;
                    "released_at"?: string | null;
                    "revision"?: number;
                    "total_sessions": number;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Update: {
                    "attended_on"?: string;
                    "attended_sessions"?: number;
                    "created_at"?: string;
                    "enrollment_subject_id"?: string;
                    "id"?: string;
                    "recorded_by_assignment_id"?: string;
                    "released_at"?: string | null;
                    "revision"?: number;
                    "total_sessions"?: number;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "attendance_records_enrollment_subject_id_fkey";
                        columns: [
                            "enrollment_subject_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "enrollment_subjects";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "attendance_records_recorded_by_assignment_id_fkey";
                        columns: [
                            "recorded_by_assignment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "teacher_assignments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "branches": {
                Row: {
                    "code": string;
                    "created_at": string;
                    "id": string;
                    "name": string;
                };
                ComputedFields: never;
                Insert: {
                    "code": string;
                    "created_at"?: string;
                    "id"?: string;
                    "name": string;
                };
                Update: {
                    "code"?: string;
                    "created_at"?: string;
                    "id"?: string;
                    "name"?: string;
                };
                Relationships: [
                ];
            };
            "divisions": {
                Row: {
                    "academic_year_id": string;
                    "branch_id": string;
                    "created_at": string;
                    "id": string;
                    "label": string;
                    "semester_id": string;
                    "source_reference": string | null;
                    "updated_at": string;
                };
                ComputedFields: never;
                Insert: {
                    "academic_year_id": string;
                    "branch_id": string;
                    "created_at"?: string;
                    "id"?: string;
                    "label": string;
                    "semester_id": string;
                    "source_reference"?: string | null;
                    "updated_at"?: string;
                };
                Update: {
                    "academic_year_id"?: string;
                    "branch_id"?: string;
                    "created_at"?: string;
                    "id"?: string;
                    "label"?: string;
                    "semester_id"?: string;
                    "source_reference"?: string | null;
                    "updated_at"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "divisions_academic_year_id_fkey";
                        columns: [
                            "academic_year_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "academic_years";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "divisions_branch_id_fkey";
                        columns: [
                            "branch_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "branches";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "divisions_semester_id_fkey";
                        columns: [
                            "semester_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "semesters";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "enrollment_results": {
                Row: {
                    "cgpa": number | null;
                    "cgpa_scale_max": number | null;
                    "created_at": string;
                    "enrollment_id": string;
                    "id": string;
                    "published_on": string;
                    "released_at": string | null;
                    "result_code": string | null;
                    "revision": number;
                    "sgpa": number | null;
                    "sgpa_scale_max": number | null;
                    "updated_at": string;
                    "voided_at": string | null;
                };
                ComputedFields: never;
                Insert: {
                    "cgpa"?: number | null;
                    "cgpa_scale_max"?: number | null;
                    "created_at"?: string;
                    "enrollment_id": string;
                    "id"?: string;
                    "published_on": string;
                    "released_at"?: string | null;
                    "result_code"?: string | null;
                    "revision"?: number;
                    "sgpa"?: number | null;
                    "sgpa_scale_max"?: number | null;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Update: {
                    "cgpa"?: number | null;
                    "cgpa_scale_max"?: number | null;
                    "created_at"?: string;
                    "enrollment_id"?: string;
                    "id"?: string;
                    "published_on"?: string;
                    "released_at"?: string | null;
                    "result_code"?: string | null;
                    "revision"?: number;
                    "sgpa"?: number | null;
                    "sgpa_scale_max"?: number | null;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "enrollment_results_enrollment_id_fkey";
                        columns: [
                            "enrollment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "student_enrollments";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "enrollment_subjects": {
                Row: {
                    "created_at": string;
                    "enrollment_id": string;
                    "id": string;
                    "revision": number;
                    "subject_id": string;
                    "updated_at": string;
                    "voided_at": string | null;
                };
                ComputedFields: never;
                Insert: {
                    "created_at"?: string;
                    "enrollment_id": string;
                    "id"?: string;
                    "revision"?: number;
                    "subject_id": string;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Update: {
                    "created_at"?: string;
                    "enrollment_id"?: string;
                    "id"?: string;
                    "revision"?: number;
                    "subject_id"?: string;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "enrollment_subjects_enrollment_id_fkey";
                        columns: [
                            "enrollment_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "student_enrollments";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "enrollment_subjects_subject_id_fkey";
                        columns: [
                            "subject_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "profiles": {
                Row: {
                    "account_status": string;
                    "created_at": string;
                    "full_name": string;
                    "id": string;
                    "updated_at": string;
                };
                ComputedFields: never;
                Insert: {
                    "account_status"?: string;
                    "created_at"?: string;
                    "full_name": string;
                    "id": string;
                    "updated_at"?: string;
                };
                Update: {
                    "account_status"?: string;
                    "created_at"?: string;
                    "full_name"?: string;
                    "id"?: string;
                    "updated_at"?: string;
                };
                Relationships: [
                ];
            };
            "roles": {
                Row: {
                    "code": string;
                    "created_at": string;
                    "id": string;
                    "name": string;
                };
                ComputedFields: never;
                Insert: {
                    "code": string;
                    "created_at"?: string;
                    "id"?: string;
                    "name": string;
                };
                Update: {
                    "code"?: string;
                    "created_at"?: string;
                    "id"?: string;
                    "name"?: string;
                };
                Relationships: [
                ];
            };
            "semesters": {
                Row: {
                    "created_at": string;
                    "id": string;
                    "number": number;
                    "year_level": string;
                };
                ComputedFields: never;
                Insert: {
                    "created_at"?: string;
                    "id"?: string;
                    "number": number;
                    "year_level"?: never;
                };
                Update: {
                    "created_at"?: string;
                    "id"?: string;
                    "number"?: number;
                    "year_level"?: never;
                };
                Relationships: [
                ];
            };
            "student_enrollments": {
                Row: {
                    "created_at": string;
                    "division_id": string;
                    "end_reason": string | null;
                    "ends_before": string;
                    "id": string;
                    "revision": number;
                    "roll_number": string | null;
                    "starts_on": string;
                    "student_id": string;
                    "updated_at": string;
                    "voided_at": string | null;
                };
                ComputedFields: never;
                Insert: {
                    "created_at"?: string;
                    "division_id": string;
                    "end_reason"?: string | null;
                    "ends_before": string;
                    "id"?: string;
                    "revision"?: number;
                    "roll_number"?: string | null;
                    "starts_on": string;
                    "student_id": string;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Update: {
                    "created_at"?: string;
                    "division_id"?: string;
                    "end_reason"?: string | null;
                    "ends_before"?: string;
                    "id"?: string;
                    "revision"?: number;
                    "roll_number"?: string | null;
                    "starts_on"?: string;
                    "student_id"?: string;
                    "updated_at"?: string;
                    "voided_at"?: string | null;
                };
                Relationships: [
                    {
                        foreignKeyName: "student_enrollments_division_id_fkey";
                        columns: [
                            "division_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "divisions";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "student_enrollments_student_id_fkey";
                        columns: [
                            "student_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "student_profiles";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "student_profiles": {
                Row: {
                    "career_goals": string | null;
                    "created_at": string;
                    "enrollment_number": string;
                    "id": string;
                    "interests": (string)[];
                    "revision": number;
                    "skills": (string)[];
                    "student_role": string | null;
                    "updated_at": string;
                    "user_id": string;
                };
                ComputedFields: never;
                Insert: {
                    "career_goals"?: string | null;
                    "created_at"?: string;
                    "enrollment_number": string;
                    "id"?: string;
                    "interests"?: (string)[];
                    "revision"?: number;
                    "skills"?: (string)[];
                    "student_role"?: never;
                    "updated_at"?: string;
                    "user_id": string;
                };
                Update: {
                    "career_goals"?: string | null;
                    "created_at"?: string;
                    "enrollment_number"?: string;
                    "id"?: string;
                    "interests"?: (string)[];
                    "revision"?: number;
                    "skills"?: (string)[];
                    "student_role"?: never;
                    "updated_at"?: string;
                    "user_id"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "student_profiles_user_id_fkey";
                        columns: [
                            "user_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "profiles";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "student_profiles_user_id_student_role_fkey";
                        columns: [
                            "user_id",
                            "student_role"
                        ];
                        isOneToOne: false;
                        referencedRelation: "user_roles";
                        referencedColumns: [
                            "user_id",
                            "role_code"
                        ];
                    }
                ];
            };
            "subjects": {
                Row: {
                    "archived_at": string | null;
                    "branch_id": string;
                    "code": string;
                    "created_at": string;
                    "id": string;
                    "name": string;
                    "semester_id": string;
                    "source_reference": string | null;
                    "updated_at": string;
                };
                ComputedFields: never;
                Insert: {
                    "archived_at"?: string | null;
                    "branch_id": string;
                    "code": string;
                    "created_at"?: string;
                    "id"?: string;
                    "name": string;
                    "semester_id": string;
                    "source_reference"?: string | null;
                    "updated_at"?: string;
                };
                Update: {
                    "archived_at"?: string | null;
                    "branch_id"?: string;
                    "code"?: string;
                    "created_at"?: string;
                    "id"?: string;
                    "name"?: string;
                    "semester_id"?: string;
                    "source_reference"?: string | null;
                    "updated_at"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "subjects_branch_id_fkey";
                        columns: [
                            "branch_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "branches";
                        referencedColumns: [
                            "id"
                        ];
                    },
                    {
                        foreignKeyName: "subjects_semester_id_fkey";
                        columns: [
                            "semester_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "semesters";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
            "teacher_assignments": {
                Row: {
                    "academic_year_id": string;
                    "active": boolean;
                    "branch_id": string;
                    "created_at": string;
                    "division_id": string;
                    "id": string;
                    "semester_id": string;
                    "source_reference": string | null;
                    "subject_id": string;
                    "teacher_id": string;
                    "teacher_role_code": string;
                    "updated_at": string;
                };
                ComputedFields: never;
                Insert: {
                    "academic_year_id": string;
                    "active"?: boolean;
                    "branch_id": string;
                    "created_at"?: string;
                    "division_id": string;
                    "id"?: string;
                    "semester_id": string;
                    "source_reference"?: string | null;
                    "subject_id": string;
                    "teacher_id": string;
                    "teacher_role_code"?: never;
                    "updated_at"?: string;
                };
                Update: {
                    "academic_year_id"?: string;
                    "active"?: boolean;
                    "branch_id"?: string;
                    "created_at"?: string;
                    "division_id"?: string;
                    "id"?: string;
                    "semester_id"?: string;
                    "source_reference"?: string | null;
                    "subject_id"?: string;
                    "teacher_id"?: string;
                    "teacher_role_code"?: never;
                    "updated_at"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "teacher_assignments_division_fkey";
                        columns: [
                            "division_id",
                            "academic_year_id",
                            "branch_id",
                            "semester_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "divisions";
                        referencedColumns: [
                            "id",
                            "academic_year_id",
                            "branch_id",
                            "semester_id"
                        ];
                    },
                    {
                        foreignKeyName: "teacher_assignments_subject_fkey";
                        columns: [
                            "subject_id",
                            "branch_id",
                            "semester_id"
                        ];
                        isOneToOne: false;
                        referencedRelation: "subjects";
                        referencedColumns: [
                            "id",
                            "branch_id",
                            "semester_id"
                        ];
                    },
                    {
                        foreignKeyName: "teacher_assignments_teacher_role_fkey";
                        columns: [
                            "teacher_id",
                            "teacher_role_code"
                        ];
                        isOneToOne: false;
                        referencedRelation: "user_roles";
                        referencedColumns: [
                            "user_id",
                            "role_code"
                        ];
                    }
                ];
            };
            "user_roles": {
                Row: {
                    "created_at": string;
                    "id": string;
                    "role_code": string;
                    "updated_at": string;
                    "user_id": string;
                };
                ComputedFields: never;
                Insert: {
                    "created_at"?: string;
                    "id"?: string;
                    "role_code": string;
                    "updated_at"?: string;
                    "user_id": string;
                };
                Update: {
                    "created_at"?: string;
                    "id"?: string;
                    "role_code"?: string;
                    "updated_at"?: string;
                    "user_id"?: string;
                };
                Relationships: [
                    {
                        foreignKeyName: "user_roles_role_code_fkey";
                        columns: [
                            "role_code"
                        ];
                        isOneToOne: false;
                        referencedRelation: "roles";
                        referencedColumns: [
                            "code"
                        ];
                    },
                    {
                        foreignKeyName: "user_roles_user_id_fkey";
                        columns: [
                            "user_id"
                        ];
                        isOneToOne: true;
                        referencedRelation: "profiles";
                        referencedColumns: [
                            "id"
                        ];
                    }
                ];
            };
        };
        Views: {
            [_ in never]: never;
        };
        Functions: {
            "academics_change": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_request": string;
                    "p_session": string;
                    "p_target": string;
                };
                Returns: string;
            };
            "academics_read": {
                Args: {
                    "p_actor": string;
                    "p_offset": number;
                    "p_query": string;
                    "p_resource": string;
                    "p_scope": string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "ai_tutor_eligibility": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_confirmed": boolean;
                    "p_session": string;
                    "p_targets": string[];
                };
                Returns: Json;
            };
            "ai_tutor_operation": {
                Args: {
                    "p_actor": string;
                    "p_conversation": string;
                    "p_input": Json;
                    "p_operation": string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "auth_account_context": {
                Args: {
                    "p_session": string;
                    "p_user": string;
                };
                Returns: Json;
            };
            "auth_admin_accounts": {
                Args: {
                    "p_actor": string;
                    "p_offset": number;
                    "p_session": string;
                };
                Returns: Json;
            };
            "auth_admin_change": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_request": string;
                    "p_session": string;
                    "p_target": string;
                };
                Returns: undefined;
            };
            "auth_attach_account": {
                Args: {
                    "p_actor"?: string;
                    "p_request": string;
                    "p_session"?: string;
                };
                Returns: string;
            };
            "auth_finish_setup": {
                Args: {
                    "p_session": string;
                    "p_user": string;
                };
                Returns: undefined;
            };
            "auth_reserve_account": {
                Args: {
                    "p_actor"?: string;
                    "p_email": string;
                    "p_name": string;
                    "p_org"?: string;
                    "p_role": string;
                    "p_session"?: string;
                };
                Returns: string;
            };
            "auth_take_limit": {
                Args: {
                    "p_bucket": string;
                    "p_limit": number;
                    "p_seconds": number;
                };
                Returns: boolean;
            };
            "institution_change": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_request": string;
                    "p_session": string;
                    "p_target"?: string;
                };
                Returns: string;
            };
            "institution_teacher_options": {
                Args: {
                    "p_actor": string;
                    "p_offset": number;
                    "p_search": string;
                    "p_session": string;
                };
                Returns: {
                    "full_name": string;
                    "id": string;
                }[];
            };
            "learning_admin": {
                Args: {
                    "p_actor": string;
                    "p_input": Json;
                    "p_operation": string;
                    "p_request"?: string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "company_knowledge": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_session": string;
                };
                Returns: Json;
            };
            "placement_opportunities": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_session": string;
                };
                Returns: Json;
            };
            "internship_opportunities": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_session": string;
                };
                Returns: Json;
            };
            "hackathon_opportunities": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_session": string;
                };
                Returns: Json;
            };
            "project_recommendations_student": {
                Args: {
                    "p_actor": string;
                    "p_completed"?: string[];
                    "p_project"?: string;
                    "p_revision"?: number;
                    "p_session": string;
                };
                Returns: Json;
            };
            "skill_gap_student": {
                Args: {
                    "p_actor": string;
                    "p_session": string;
                    "p_revision"?: number;
                    "p_role_codes"?: string[];
                    "p_skills"?: string[];
                };
                Returns: Json;
            };
            "learning_student": {
                Args: {
                    "p_actor": string;
                    "p_input": Json;
                    "p_operation": string;
                    "p_request"?: string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "prediction_admin": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_request"?: string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "prediction_save": {
                Args: {
                    "p_actor": string;
                    "p_digest": string;
                    "p_estimate": number;
                    "p_factors": Json;
                    "p_model": string;
                    "p_registration": string;
                    "p_request": string;
                    "p_session": string;
                    "p_window": string;
                };
                Returns: string;
            };
            "prediction_student": {
                Args: {
                    "p_actor": string;
                    "p_prepare"?: boolean;
                    "p_registration"?: string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "weak_area_results": {
                Args: {
                    "p_actor": string;
                    "p_assignment"?: string;
                    "p_registration"?: string;
                    "p_session": string;
                };
                Returns: Json;
            };
            "weak_area_target_change": {
                Args: {
                    "p_action": string;
                    "p_actor": string;
                    "p_input": Json;
                    "p_request": string;
                    "p_session": string;
                };
                Returns: string;
            };
            "weak_area_targets": {
                Args: {
                    "p_actor": string;
                    "p_division": string;
                    "p_session": string;
                    "p_subject": string;
                };
                Returns: Json;
            };
        };
        Enums: {
            [_ in never]: never;
        };
        CompositeTypes: {
            [_ in never]: never;
        };
    };
};
type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;
type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];
export type Tables<DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"]) : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] & DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
    Row: infer R;
} ? R : never : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"]) ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
    Row: infer R;
} ? R : never : never;
export type TablesInsert<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Insert: infer I;
} ? I : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Insert: infer I;
} ? I : never : never;
export type TablesUpdate<DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] | {
    schema: keyof DatabaseWithoutInternals;
}, TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] : never = never> = DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Update: infer U;
} ? U : never : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"] ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Update: infer U;
} ? U : never : never;
export type Enums<DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] | {
    schema: keyof DatabaseWithoutInternals;
}, EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"] : never = never> = DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName] : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"] ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions] : never;
export type CompositeTypes<PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] | {
    schema: keyof DatabaseWithoutInternals;
}, CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"] : never = never> = PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
} ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName] : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"] ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions] : never;
export const Constants = {
    "public": {
        Enums: {}
    }
} as const;
