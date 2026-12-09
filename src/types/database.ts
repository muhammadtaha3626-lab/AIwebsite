/**
 * Generated-style Supabase database types for Phase 4.
 * Regenerate with `npm run db:types` when linked to a live project.
 */

export type AppRole = "agency_admin" | "agency_staff" | "client";

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          user_id: string;
          email: string;
          full_name: string | null;
          role: AppRole;
          is_active: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          email: string;
          full_name?: string | null;
          role: AppRole;
          is_active?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["profiles"]["Insert"]>;
        Relationships: [];
      };
      clients: {
        Row: {
          id: string;
          email: string;
          email_normalized: string;
          email_verified_at: string | null;
          display_name: string | null;
          google_drive_folder_id: string | null;
          google_drive_reconciled_at: string | null;
          status: "active" | "archived" | "pending";
          provisioning_status:
            | "not_started"
            | "queued"
            | "provisioning"
            | "ready"
            | "failed"
            | "not_configured";
          client_can_publish: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          email_verified_at?: string | null;
          display_name?: string | null;
          google_drive_folder_id?: string | null;
          status?: "active" | "archived" | "pending";
          provisioning_status?:
            | "not_started"
            | "queued"
            | "provisioning"
            | "ready"
            | "failed"
            | "not_configured";
          client_can_publish?: boolean;
        };
        Update: Partial<Database["public"]["Tables"]["clients"]["Insert"]>;
        Relationships: [];
      };
      client_memberships: {
        Row: {
          id: string;
          client_id: string;
          user_id: string;
          membership_role: "member" | "owner";
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          user_id: string;
          membership_role?: "member" | "owner";
        };
        Update: Partial<Database["public"]["Tables"]["client_memberships"]["Insert"]>;
        Relationships: [];
      };
      staff_client_access: {
        Row: {
          id: string;
          client_id: string;
          user_id: string;
          can_write: boolean;
          created_at: string;
          created_by: string | null;
        };
        Insert: {
          id?: string;
          client_id: string;
          user_id: string;
          can_write?: boolean;
          created_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["staff_client_access"]["Insert"]>;
        Relationships: [];
      };
      client_email_history: {
        Row: {
          id: string;
          client_id: string;
          old_email: string;
          new_email: string;
          changed_by: string | null;
          changed_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          old_email: string;
          new_email: string;
          changed_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["client_email_history"]["Insert"]>;
        Relationships: [];
      };
      invitations: {
        Row: {
          id: string;
          email: string;
          email_normalized: string;
          role: AppRole;
          client_id: string | null;
          token_hash: string;
          invited_by: string | null;
          expires_at: string;
          accepted_at: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          role: AppRole;
          client_id?: string | null;
          token_hash: string;
          invited_by?: string | null;
          expires_at: string;
        };
        Update: Partial<Database["public"]["Tables"]["invitations"]["Insert"]> & {
          accepted_at?: string | null;
          revoked_at?: string | null;
        };
      };
      signup_requests: {
        Row: {
          id: string;
          email: string;
          email_normalized: string;
          full_name: string | null;
          auth_user_id: string | null;
          status: "pending" | "approved" | "rejected";
          reviewed_by: string | null;
          reviewed_at: string | null;
          rejection_reason: string | null;
          client_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          email: string;
          full_name?: string | null;
          auth_user_id?: string | null;
          status?: "pending" | "approved" | "rejected";
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
          client_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["signup_requests"]["Insert"]>;
        Relationships: [];
      };
      agency_notifications: {
        Row: {
          id: string;
          user_id: string;
          title: string;
          body: string;
          kind: "signup_request" | "general";
          related_signup_request_id: string | null;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          user_id: string;
          title: string;
          body: string;
          kind?: "signup_request" | "general";
          related_signup_request_id?: string | null;
          read_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["agency_notifications"]["Insert"]> & {
          read_at?: string | null;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          client_id: string;
          name: string;
          status: "active" | "paused" | "archived";
          staging_site_url: string | null;
          production_site_url: string | null;
          wordpress_site_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          name: string;
          status?: "active" | "paused" | "archived";
          staging_site_url?: string | null;
          production_site_url?: string | null;
          wordpress_site_id?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["projects"]["Insert"]>;
        Relationships: [];
      };
      meetings: {
        Row: {
          id: string;
          client_id: string | null;
          project_id: string | null;
          title: string;
          source: "google_meet" | "zoom" | "teams" | "manual";
          external_meeting_id: string | null;
          scheduled_at: string | null;
          meeting_at: string | null;
          participants: Json;
          status: "scheduled" | "completed" | "cancelled";
          transcript_status:
            | "none"
            | "pending"
            | "available"
            | "missing"
            | "failed";
          processing_status:
            | "not_started"
            | "queued"
            | "processing"
            | "normalised"
            | "failed"
            | "needs_assignment";
          join_url: string | null;
          start_url: string | null;
          host_email: string | null;
          link_status:
            | "none"
            | "pending"
            | "ready"
            | "failed"
            | "not_configured";
          auto_fetch_status:
            | "idle"
            | "pending"
            | "succeeded"
            | "failed"
            | "not_configured"
            | "unavailable";
          provider_meta: Json;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id?: string | null;
          project_id?: string | null;
          title: string;
          source?: "google_meet" | "zoom" | "teams" | "manual";
          external_meeting_id?: string | null;
          scheduled_at?: string | null;
          meeting_at?: string | null;
          participants?: Json;
          status?: "scheduled" | "completed" | "cancelled";
          transcript_status?:
            | "none"
            | "pending"
            | "available"
            | "missing"
            | "failed";
          processing_status?:
            | "not_started"
            | "queued"
            | "processing"
            | "normalised"
            | "failed"
            | "needs_assignment";
          join_url?: string | null;
          start_url?: string | null;
          host_email?: string | null;
          link_status?:
            | "none"
            | "pending"
            | "ready"
            | "failed"
            | "not_configured";
          auto_fetch_status?:
            | "idle"
            | "pending"
            | "succeeded"
            | "failed"
            | "not_configured"
            | "unavailable";
          provider_meta?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["meetings"]["Insert"]>;
        Relationships: [];
      };
      transcripts: {
        Row: {
          id: string;
          client_id: string | null;
          project_id: string | null;
          meeting_id: string | null;
          source: "google_meet" | "zoom" | "teams" | "manual";
          external_ref: string | null;
          original_drive_file_id: string | null;
          storage_path: string | null;
          content_hash: string | null;
          captured_at: string | null;
          status: "stored" | "needs_review" | "linked" | "processed";
          file_name: string | null;
          mime_type: string | null;
          size_bytes: number | null;
          format: string | null;
          extracted_text_path: string | null;
          extracted_text_preview: string | null;
          client_file_id: string | null;
          processing_status:
            | "not_started"
            | "queued"
            | "uploading"
            | "normalising"
            | "ready"
            | "failed"
            | "duplicate";
          duplicate_of_transcript_id: string | null;
          participants: Json;
          match_confidence:
            | "exact"
            | "ambiguous"
            | "unmatched"
            | "manual"
            | null;
          match_rationale: Json;
          original_preserved: boolean;
          last_analyzed_context_hash: string | null;
          last_analyzed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id?: string | null;
          project_id?: string | null;
          meeting_id?: string | null;
          source: "google_meet" | "zoom" | "teams" | "manual";
          external_ref?: string | null;
          original_drive_file_id?: string | null;
          storage_path?: string | null;
          content_hash?: string | null;
          captured_at?: string | null;
          status?: "stored" | "needs_review" | "linked" | "processed";
          file_name?: string | null;
          mime_type?: string | null;
          size_bytes?: number | null;
          format?: string | null;
          extracted_text_path?: string | null;
          extracted_text_preview?: string | null;
          client_file_id?: string | null;
          processing_status?:
            | "not_started"
            | "queued"
            | "uploading"
            | "normalising"
            | "ready"
            | "failed"
            | "duplicate";
          duplicate_of_transcript_id?: string | null;
          participants?: Json;
          match_confidence?:
            | "exact"
            | "ambiguous"
            | "unmatched"
            | "manual"
            | null;
          match_rationale?: Json;
          original_preserved?: boolean;
          last_analyzed_context_hash?: string | null;
          last_analyzed_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["transcripts"]["Insert"]>;
        Relationships: [];
      };
      manual_review_queue: {
        Row: {
          id: string;
          kind: "transcript_assignment" | "meeting_assignment" | "conflict";
          status: "open" | "resolved" | "dismissed";
          client_id: string | null;
          project_id: string | null;
          meeting_id: string | null;
          transcript_id: string | null;
          provider: "google_meet" | "zoom" | "teams" | "manual" | null;
          title: string | null;
          reason: string;
          payload: Json;
          resolved_by: string | null;
          resolved_at: string | null;
          resolution_notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          kind: "transcript_assignment" | "meeting_assignment" | "conflict";
          status?: "open" | "resolved" | "dismissed";
          client_id?: string | null;
          project_id?: string | null;
          meeting_id?: string | null;
          transcript_id?: string | null;
          provider?: "google_meet" | "zoom" | "teams" | "manual" | null;
          title?: string | null;
          reason: string;
          payload?: Json;
          resolved_by?: string | null;
          resolved_at?: string | null;
          resolution_notes?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["manual_review_queue"]["Insert"]
        >;
        Relationships: [];
      };
      client_drive_folders: {
        Row: {
          id: string;
          client_id: string;
          parent_folder_id: string | null;
          folders: Json;
          shared_drive_id: string | null;
          drive_kind: "shared_drive" | "my_drive";
          provision_status:
            | "not_configured"
            | "queued"
            | "provisioning"
            | "ready"
            | "failed"
            | "needs_reconciliation";
          lock_owner: string | null;
          lock_expires_at: string | null;
          last_error: Json | null;
          last_reconciled_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          parent_folder_id?: string | null;
          folders?: Json;
          shared_drive_id?: string | null;
          drive_kind?: "shared_drive" | "my_drive";
          provision_status?:
            | "not_configured"
            | "queued"
            | "provisioning"
            | "ready"
            | "failed"
            | "needs_reconciliation";
          lock_owner?: string | null;
          lock_expires_at?: string | null;
          last_error?: Json | null;
          last_reconciled_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["client_drive_folders"]["Insert"]
        >;
        Relationships: [];
      };
      drive_provision_locks: {
        Row: {
          client_id: string;
          lock_owner: string;
          idempotency_key: string;
          acquired_at: string;
          expires_at: string;
        };
        Insert: {
          client_id: string;
          lock_owner: string;
          idempotency_key: string;
          acquired_at?: string;
          expires_at: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["drive_provision_locks"]["Insert"]
        >;
        Relationships: [];
      };
      drive_download_grants: {
        Row: {
          id: string;
          client_id: string;
          client_file_id: string;
          token_hash: string;
          created_by: string | null;
          expires_at: string;
          used_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          client_file_id: string;
          token_hash: string;
          created_by?: string | null;
          expires_at: string;
          used_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["drive_download_grants"]["Insert"]
        >;
        Relationships: [];
      };
      client_files: {
        Row: {
          id: string;
          client_id: string;
          project_id: string | null;
          uploaded_by: string | null;
          purpose: string;
          file_name: string;
          mime_type: string | null;
          size_bytes: number | null;
          drive_file_id: string | null;
          storage_path: string | null;
          scan_status: "pending" | "clean" | "quarantined" | "rejected";
          folder_key: string | null;
          project_folder_id: string | null;
          version_ref: string | null;
          drive_web_view_link: string | null;
          upload_status:
            | "pending"
            | "uploading"
            | "ready"
            | "failed"
            | "not_configured";
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id?: string | null;
          uploaded_by?: string | null;
          purpose?: string;
          file_name: string;
          mime_type?: string | null;
          size_bytes?: number | null;
          drive_file_id?: string | null;
          storage_path?: string | null;
          scan_status?: "pending" | "clean" | "quarantined" | "rejected";
          folder_key?: string | null;
          project_folder_id?: string | null;
          version_ref?: string | null;
          drive_web_view_link?: string | null;
          upload_status?:
            | "pending"
            | "uploading"
            | "ready"
            | "failed"
            | "not_configured";
          metadata?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["client_files"]["Insert"]>;
        Relationships: [];
      };
      requirement_versions: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          version_number: number;
          parent_version_id: string | null;
          status: "draft" | "pending_review" | "approved" | "superseded";
          payload: Json;
          source_transcript_ids: string[];
          conflicts: Json;
          missing_information: Json;
          assumptions: Json;
          confirmed_facts: Json;
          change_summary: Json;
          analysis_status:
            | "not_started"
            | "queued"
            | "running"
            | "proposed"
            | "approved"
            | "rejected"
            | "failed";
          prompt_ref: string | null;
          model_ref: string | null;
          provider_ref: string | null;
          context_hash: string | null;
          approved_by: string | null;
          approved_at: string | null;
          rejected_by: string | null;
          rejected_at: string | null;
          rejection_reason: string | null;
          edited_payload: Json | null;
          untrusted_source_notice: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          version_number: number;
          parent_version_id?: string | null;
          status?: "draft" | "pending_review" | "approved" | "superseded";
          payload?: Json;
          source_transcript_ids?: string[];
          conflicts?: Json;
          missing_information?: Json;
          assumptions?: Json;
          confirmed_facts?: Json;
          change_summary?: Json;
          analysis_status?:
            | "not_started"
            | "queued"
            | "running"
            | "proposed"
            | "approved"
            | "rejected"
            | "failed";
          prompt_ref?: string | null;
          model_ref?: string | null;
          provider_ref?: string | null;
          context_hash?: string | null;
          approved_by?: string | null;
          approved_at?: string | null;
          rejected_by?: string | null;
          rejected_at?: string | null;
          rejection_reason?: string | null;
          edited_payload?: Json | null;
          untrusted_source_notice?: string;
        };
        Update: Partial<Database["public"]["Tables"]["requirement_versions"]["Insert"]>;
        Relationships: [];
      };
      requirement_analysis_jobs: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          transcript_id: string | null;
          requirement_version_id: string | null;
          workflow_run_id: string | null;
          status: "queued" | "running" | "proposed" | "failed" | "cancelled";
          context_summary: Json;
          error: Json | null;
          created_at: string;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          transcript_id?: string | null;
          requirement_version_id?: string | null;
          workflow_run_id?: string | null;
          status?: "queued" | "running" | "proposed" | "failed" | "cancelled";
          context_summary?: Json;
          error?: Json | null;
          finished_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["requirement_analysis_jobs"]["Insert"]
        >;
        Relationships: [];
      };
      brand_blueprints: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          version_number: number;
          parent_version_id: string | null;
          status: "draft" | "pending_review" | "approved" | "superseded";
          payload: Json;
          approved_by: string | null;
          approved_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          version_number: number;
          parent_version_id?: string | null;
          status?: "draft" | "pending_review" | "approved" | "superseded";
          payload?: Json;
          approved_by?: string | null;
          approved_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["brand_blueprints"]["Insert"]>;
        Relationships: [];
      };
      ai_provider_settings: {
        Row: {
          id: string;
          provider: "openai" | "gemini" | "anthropic";
          model: string;
          display_name: string;
          enabled: boolean;
          live_verified: boolean;
          integration_status: "not_configured" | "configured" | "error";
          notes: string | null;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          provider: "openai" | "gemini" | "anthropic";
          model: string;
          display_name: string;
          enabled?: boolean;
          live_verified?: boolean;
          integration_status?: "not_configured" | "configured" | "error";
          notes?: string | null;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["ai_provider_settings"]["Insert"]>;
        Relationships: [];
      };
      ai_generation_jobs: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          website_id: string | null;
          provider: string;
          model: string;
          prompt_version: string | null;
          status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
          idempotency_key: string | null;
          input_refs: Json;
          token_usage: Json | null;
          cost_estimate: Json | null;
          error: Json | null;
          n8n_execution_id: string | null;
          requirement_version_id: string | null;
          base_website_version_id: string | null;
          result_version_id: string | null;
          generation_mode:
            | "new_design"
            | "revise_design"
            | "page"
            | "component";
          instructions: string | null;
          target_page_id: string | null;
          target_component_id: string | null;
          validation_attempts: number;
          max_validation_attempts: number;
          workflow_run_id: string | null;
          created_by: string | null;
          created_at: string;
          finished_at: string | null;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          website_id?: string | null;
          provider: string;
          model: string;
          prompt_version?: string | null;
          status?: "queued" | "running" | "succeeded" | "failed" | "cancelled";
          idempotency_key?: string | null;
          input_refs?: Json;
          token_usage?: Json | null;
          cost_estimate?: Json | null;
          error?: Json | null;
          n8n_execution_id?: string | null;
          requirement_version_id?: string | null;
          base_website_version_id?: string | null;
          result_version_id?: string | null;
          generation_mode?:
            | "new_design"
            | "revise_design"
            | "page"
            | "component";
          instructions?: string | null;
          target_page_id?: string | null;
          target_component_id?: string | null;
          validation_attempts?: number;
          max_validation_attempts?: number;
          workflow_run_id?: string | null;
          created_by?: string | null;
          finished_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["ai_generation_jobs"]["Insert"]>;
        Relationships: [];
      };
      ai_generation_limits: {
        Row: {
          id: string;
          client_id: string | null;
          project_id: string | null;
          max_jobs_per_day: number;
          max_tokens_per_job: number;
          max_tokens_per_day: number;
          max_estimated_cost_usd_per_day: number;
          max_validation_attempts: number;
          max_trigger_attempts: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id?: string | null;
          project_id?: string | null;
          max_jobs_per_day?: number;
          max_tokens_per_job?: number;
          max_tokens_per_day?: number;
          max_estimated_cost_usd_per_day?: number;
          max_validation_attempts?: number;
          max_trigger_attempts?: number;
        };
        Update: Partial<
          Database["public"]["Tables"]["ai_generation_limits"]["Insert"]
        >;
        Relationships: [];
      };
      ai_context_cache: {
        Row: {
          id: string;
          client_id: string;
          project_id: string | null;
          cache_kind:
            | "generation_context"
            | "requirement_context"
            | "revision_context"
            | "transcript_excerpt";
          content_hash: string;
          payload: Json;
          token_estimate: number | null;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id?: string | null;
          cache_kind:
            | "generation_context"
            | "requirement_context"
            | "revision_context"
            | "transcript_excerpt";
          content_hash: string;
          payload?: Json;
          token_estimate?: number | null;
          expires_at?: string;
        };
        Update: Partial<Database["public"]["Tables"]["ai_context_cache"]["Insert"]>;
        Relationships: [];
      };
      websites: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          name: string;
          staging_url: string | null;
          production_url: string | null;
          status: "draft" | "staging" | "production" | "archived";
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          name: string;
          staging_url?: string | null;
          production_url?: string | null;
          status?: "draft" | "staging" | "production" | "archived";
        };
        Update: Partial<Database["public"]["Tables"]["websites"]["Insert"]>;
        Relationships: [];
      };
      website_pages: {
        Row: {
          id: string;
          client_id: string;
          website_id: string;
          slug: string;
          title: string;
          sort_order: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_id: string;
          slug: string;
          title: string;
          sort_order?: number;
        };
        Update: Partial<Database["public"]["Tables"]["website_pages"]["Insert"]>;
        Relationships: [];
      };
      website_versions: {
        Row: {
          id: string;
          client_id: string;
          website_id: string;
          project_id: string;
          version_number: number;
          parent_version_id: string | null;
          source_version_id: string | null;
          restored_from_version_id: string | null;
          origin: "ai_generate" | "elementor_sync" | "restore" | "import" | "manual";
          provider: string | null;
          model: string | null;
          prompt_ref: string | null;
          transcript_refs: string[];
          requirement_version_id: string | null;
          website_json: Json;
          elementor_data: Json | null;
          design_tokens: Json;
          styling_settings: Json;
          asset_refs: Json;
          content_snapshot: Json;
          asset_manifest: Json;
          dependency_manifest: Json;
          content_hash: string;
          integrity_checksum: string;
          preview_screenshot_refs: Json;
          object_storage_snapshot_key: string | null;
          snapshot_drive_file_id: string | null;
          snapshot_storage_path: string | null;
          idempotency_key: string | null;
          generation_job_id: string | null;
          immutable: boolean;
          notes: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_id: string;
          project_id: string;
          version_number: number;
          parent_version_id?: string | null;
          source_version_id?: string | null;
          restored_from_version_id?: string | null;
          origin?: "ai_generate" | "elementor_sync" | "restore" | "import" | "manual";
          provider?: string | null;
          model?: string | null;
          prompt_ref?: string | null;
          transcript_refs?: string[];
          requirement_version_id?: string | null;
          website_json?: Json;
          elementor_data?: Json | null;
          design_tokens?: Json;
          styling_settings?: Json;
          asset_refs?: Json;
          content_snapshot?: Json;
          asset_manifest?: Json;
          dependency_manifest?: Json;
          content_hash: string;
          integrity_checksum: string;
          preview_screenshot_refs?: Json;
          object_storage_snapshot_key?: string | null;
          snapshot_drive_file_id?: string | null;
          snapshot_storage_path?: string | null;
          idempotency_key?: string | null;
          generation_job_id?: string | null;
          immutable?: boolean;
          notes?: string | null;
          created_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["website_versions"]["Insert"]>;
        Relationships: [];
      };
      version_restore_jobs: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          website_id: string;
          source_version_id: string;
          result_version_id: string | null;
          status:
            | "queued"
            | "running"
            | "integrity_ok"
            | "restoring_staging"
            | "qa_pending"
            | "awaiting_approval"
            | "succeeded"
            | "failed"
            | "cancelled";
          idempotency_key: string | null;
          integrity: Json;
          workflow_run_id: string | null;
          qa_report_id: string | null;
          approval_id: string | null;
          error: Json | null;
          created_by: string | null;
          created_at: string;
          finished_at: string | null;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          website_id: string;
          source_version_id: string;
          result_version_id?: string | null;
          status?:
            | "queued"
            | "running"
            | "integrity_ok"
            | "restoring_staging"
            | "qa_pending"
            | "awaiting_approval"
            | "succeeded"
            | "failed"
            | "cancelled";
          idempotency_key?: string | null;
          integrity?: Json;
          workflow_run_id?: string | null;
          qa_report_id?: string | null;
          approval_id?: string | null;
          error?: Json | null;
          created_by?: string | null;
          finished_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["version_restore_jobs"]["Insert"]
        >;
        Relationships: [];
      };
      website_sync_events: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          website_id: string;
          change_source:
            | "elementor"
            | "ai"
            | "agency"
            | "system"
            | "conflict_resolution";
          base_version_id: string | null;
          current_version_id: string | null;
          result_version_id: string | null;
          component_ids: string[];
          changed_fields: Json;
          content_hash: string | null;
          editor_identity: Json;
          elementor_export: Json | null;
          patches: Json;
          status: string;
          idempotency_key: string | null;
          suppress_token: string | null;
          workflow_run_id: string | null;
          notes: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          website_id: string;
          change_source:
            | "elementor"
            | "ai"
            | "agency"
            | "system"
            | "conflict_resolution";
          base_version_id?: string | null;
          current_version_id?: string | null;
          result_version_id?: string | null;
          component_ids?: string[];
          changed_fields?: Json;
          content_hash?: string | null;
          editor_identity?: Json;
          elementor_export?: Json | null;
          patches?: Json;
          status?: string;
          idempotency_key?: string | null;
          suppress_token?: string | null;
          workflow_run_id?: string | null;
          notes?: string | null;
          created_by?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["website_sync_events"]["Insert"]
        >;
        Relationships: [];
      };
      website_sync_conflicts: {
        Row: {
          id: string;
          client_id: string;
          project_id: string;
          website_id: string;
          sync_event_id: string | null;
          base_version_id: string;
          current_version_id: string;
          proposed_patches: Json;
          conflicting_fields: Json;
          status: string;
          resolutions: Json;
          result_version_id: string | null;
          resolved_by: string | null;
          resolved_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id: string;
          website_id: string;
          sync_event_id?: string | null;
          base_version_id: string;
          current_version_id: string;
          proposed_patches?: Json;
          conflicting_fields?: Json;
          status?: string;
          resolutions?: Json;
          result_version_id?: string | null;
          resolved_by?: string | null;
          resolved_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["website_sync_conflicts"]["Insert"]
        >;
        Relationships: [];
      };
      portal_submissions: {
        Row: {
          id: string;
          client_id: string;
          project_id: string | null;
          website_id: string | null;
          submitted_by: string | null;
          kind: string;
          title: string | null;
          body: string;
          metadata: Json;
          client_file_id: string | null;
          status: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id?: string | null;
          website_id?: string | null;
          submitted_by?: string | null;
          kind: string;
          title?: string | null;
          body: string;
          metadata?: Json;
          client_file_id?: string | null;
          status?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["portal_submissions"]["Insert"]
        >;
        Relationships: [];
      };
      staging_preview_grants: {
        Row: {
          id: string;
          client_id: string;
          project_id: string | null;
          website_id: string;
          website_version_id: string | null;
          token_hash: string;
          preview_url: string | null;
          expires_at: string;
          revoked_at: string | null;
          created_by: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id?: string | null;
          website_id: string;
          website_version_id?: string | null;
          token_hash: string;
          preview_url?: string | null;
          expires_at: string;
          revoked_at?: string | null;
          created_by?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["staging_preview_grants"]["Insert"]
        >;
        Relationships: [];
      };
      portal_notifications: {
        Row: {
          id: string;
          client_id: string;
          user_id: string | null;
          kind: string;
          title: string;
          body: string;
          link_path: string | null;
          metadata: Json;
          read_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          user_id?: string | null;
          kind: string;
          title: string;
          body: string;
          link_path?: string | null;
          metadata?: Json;
          read_at?: string | null;
        };
        Update: Partial<
          Database["public"]["Tables"]["portal_notifications"]["Insert"]
        >;
        Relationships: [];
      };
      website_sync_suppressions: {
        Row: {
          id: string;
          website_id: string;
          client_id: string;
          token: string;
          apply_job_id: string | null;
          expires_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          website_id: string;
          client_id: string;
          token: string;
          apply_job_id?: string | null;
          expires_at: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["website_sync_suppressions"]["Insert"]
        >;
        Relationships: [];
      };
      version_assets: {
        Row: {
          id: string;
          client_id: string;
          website_version_id: string;
          asset_kind: string;
          storage_key: string | null;
          drive_file_id: string | null;
          content_hash: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_version_id: string;
          asset_kind: string;
          storage_key?: string | null;
          drive_file_id?: string | null;
          content_hash?: string | null;
          metadata?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["version_assets"]["Insert"]>;
        Relationships: [];
      };
      revision_requests: {
        Row: {
          id: string;
          client_id: string;
          website_version_id: string | null;
          project_id: string | null;
          requested_by: string | null;
          summary: string;
          details: Json;
          status: "open" | "in_progress" | "resolved" | "dismissed";
          created_at: string;
          resolved_at: string | null;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_version_id?: string | null;
          project_id?: string | null;
          requested_by?: string | null;
          summary: string;
          details?: Json;
          status?: "open" | "in_progress" | "resolved" | "dismissed";
          resolved_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["revision_requests"]["Insert"]>;
        Relationships: [];
      };
      feedback: {
        Row: {
          id: string;
          client_id: string;
          website_version_id: string | null;
          author_user_id: string | null;
          body: string;
          rating: number | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_version_id?: string | null;
          author_user_id?: string | null;
          body: string;
          rating?: number | null;
        };
        Update: Partial<Database["public"]["Tables"]["feedback"]["Insert"]>;
        Relationships: [];
      };
      approvals: {
        Row: {
          id: string;
          client_id: string;
          website_version_id: string;
          content_hash: string;
          approver_user_id: string | null;
          scope: "client_content" | "agency_publish";
          status: "approved" | "revoked" | "invalidated";
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_version_id: string;
          content_hash: string;
          approver_user_id?: string | null;
          scope: "client_content" | "agency_publish";
          status?: "approved" | "revoked" | "invalidated";
        };
        Update: Partial<Database["public"]["Tables"]["approvals"]["Insert"]>;
        Relationships: [];
      };
      webhook_replay_keys: {
        Row: {
          id: string;
          scope: string;
          replay_key: string;
          correlation_id: string | null;
          created_at: string;
          expires_at: string;
        };
        Insert: {
          id?: string;
          scope: string;
          replay_key: string;
          correlation_id?: string | null;
          expires_at: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["webhook_replay_keys"]["Insert"]
        >;
        Relationships: [];
      };
      workflow_idempotency_keys: {
        Row: {
          id: string;
          idempotency_key: string;
          event_type: string;
          client_id: string | null;
          workflow_run_id: string | null;
          job_id: string | null;
          response_snapshot: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          idempotency_key: string;
          event_type: string;
          client_id?: string | null;
          workflow_run_id?: string | null;
          job_id?: string | null;
          response_snapshot?: Json;
        };
        Update: Partial<
          Database["public"]["Tables"]["workflow_idempotency_keys"]["Insert"]
        >;
        Relationships: [];
      };
      workflow_runs: {
        Row: {
          id: string;
          client_id: string | null;
          workflow_key: string;
          n8n_execution_id: string | null;
          status: "running" | "succeeded" | "failed" | "cancelled";
          started_at: string;
          finished_at: string | null;
          summary: Json;
          event_id: string | null;
          event_type: string | null;
          correlation_id: string | null;
          idempotency_key: string | null;
          schema_version: string | null;
          project_id: string | null;
          job_id: string | null;
          attempt_count: number;
          max_attempts: number;
          last_error: Json | null;
          callback_status: "pending" | "received" | "failed" | null;
        };
        Insert: {
          id?: string;
          client_id?: string | null;
          workflow_key: string;
          n8n_execution_id?: string | null;
          status?: "running" | "succeeded" | "failed" | "cancelled";
          finished_at?: string | null;
          summary?: Json;
          event_id?: string | null;
          event_type?: string | null;
          correlation_id?: string | null;
          idempotency_key?: string | null;
          schema_version?: string | null;
          project_id?: string | null;
          job_id?: string | null;
          attempt_count?: number;
          max_attempts?: number;
          last_error?: Json | null;
          callback_status?: "pending" | "received" | "failed" | null;
        };
        Update: Partial<Database["public"]["Tables"]["workflow_runs"]["Insert"]>;
        Relationships: [];
      };
      workflow_events: {
        Row: {
          id: string;
          workflow_run_id: string;
          client_id: string | null;
          event_type: string;
          payload: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          workflow_run_id: string;
          client_id?: string | null;
          event_type: string;
          payload?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["workflow_events"]["Insert"]>;
        Relationships: [];
      };
      qa_reports: {
        Row: {
          id: string;
          client_id: string;
          website_version_id: string;
          status: "pending" | "passed" | "failed" | "cancelled";
          checks: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          website_version_id: string;
          status?: "pending" | "passed" | "failed" | "cancelled";
          checks?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["qa_reports"]["Insert"]>;
        Relationships: [];
      };
      backups: {
        Row: {
          id: string;
          client_id: string | null;
          scope: string;
          storage_target: string;
          status: "pending" | "running" | "succeeded" | "failed";
          integrity: Json;
          n8n_execution_id: string | null;
          retention_policy_id: string | null;
          created_at: string;
          completed_at: string | null;
        };
        Insert: {
          id?: string;
          client_id?: string | null;
          scope: string;
          storage_target: string;
          status?: "pending" | "running" | "succeeded" | "failed";
          integrity?: Json;
          n8n_execution_id?: string | null;
          retention_policy_id?: string | null;
          completed_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["backups"]["Insert"]>;
        Relationships: [];
      };
      integration_settings: {
        Row: {
          id: string;
          integration_key: string;
          display_name: string;
          status: "not_configured" | "configured" | "error";
          config: Json;
          updated_by: string | null;
          updated_at: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          integration_key: string;
          display_name: string;
          status?: "not_configured" | "configured" | "error";
          config?: Json;
          updated_by?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["integration_settings"]["Insert"]>;
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_user_id: string | null;
          client_id: string | null;
          action: string;
          resource_type: string | null;
          resource_id: string | null;
          metadata: Json;
          created_at: string;
        };
        Insert: {
          id?: string;
          actor_user_id?: string | null;
          client_id?: string | null;
          action: string;
          resource_type?: string | null;
          resource_id?: string | null;
          metadata?: Json;
        };
        Update: Partial<Database["public"]["Tables"]["audit_logs"]["Insert"]>;
        Relationships: [];
      };
      design_concepts: {
        Row: {
          id: string;
          client_id: string;
          project_id: string | null;
          meeting_id: string | null;
          transcript_id: string | null;
          version_number: number;
          parent_concept_id: string | null;
          source:
            | "google_meet"
            | "google_meet_notes"
            | "client_drive_transcript";
          status:
            | "queued"
            | "generating"
            | "rendering"
            | "ready"
            | "awaiting_approval"
            | "approved"
            | "rejected"
            | "failed";
          title: string | null;
          summary: string | null;
          design_spec: Json;
          prototype_html: string | null;
          desktop_preview_data_url: string | null;
          mobile_preview_data_url: string | null;
          render_mode: "live" | "stub" | "failed";
          content_hash: string | null;
          provider: string;
          model: string | null;
          prompt_version: string;
          live_ai: boolean;
          error_message: string | null;
          decision_feedback: string | null;
          decided_by: string | null;
          decided_at: string | null;
          client_email: string | null;
          drive_client_folder_id: string | null;
          drive_transcript_file_id: string | null;
          drive_transcript_file_name: string | null;
          drive_generation_folder_id: string | null;
          drive_design_folder_id: string | null;
          drive_png_file_id: string | null;
          design_version_label: string | null;
          n8n_execution_id: string | null;
          n8n_resume_url: string | null;
          approval_status: "pending" | "approved" | "rejected" | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          client_id: string;
          project_id?: string | null;
          meeting_id?: string | null;
          transcript_id?: string | null;
          version_number?: number;
          parent_concept_id?: string | null;
          source?:
            | "google_meet"
            | "google_meet_notes"
            | "client_drive_transcript";
          status?:
            | "queued"
            | "generating"
            | "rendering"
            | "ready"
            | "awaiting_approval"
            | "approved"
            | "rejected"
            | "failed";
          title?: string | null;
          summary?: string | null;
          design_spec?: Json;
          prototype_html?: string | null;
          desktop_preview_data_url?: string | null;
          mobile_preview_data_url?: string | null;
          render_mode?: "live" | "stub" | "failed";
          content_hash?: string | null;
          provider?: string;
          model?: string | null;
          prompt_version?: string;
          live_ai?: boolean;
          error_message?: string | null;
          decision_feedback?: string | null;
          decided_by?: string | null;
          decided_at?: string | null;
          client_email?: string | null;
          drive_client_folder_id?: string | null;
          drive_transcript_file_id?: string | null;
          drive_transcript_file_name?: string | null;
          drive_generation_folder_id?: string | null;
          drive_design_folder_id?: string | null;
          drive_png_file_id?: string | null;
          design_version_label?: string | null;
          n8n_execution_id?: string | null;
          n8n_resume_url?: string | null;
          approval_status?: "pending" | "approved" | "rejected" | null;
        };
        Update: Partial<Database["public"]["Tables"]["design_concepts"]["Insert"]> & {
          updated_at?: string;
        };
        Relationships: [];
      };
      design_concept_messages: {
        Row: {
          id: string;
          concept_id: string;
          client_id: string;
          role: "user" | "assistant" | "system";
          body: string;
          created_by: string | null;
          revision_concept_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          concept_id: string;
          client_id: string;
          role: "user" | "assistant" | "system";
          body: string;
          created_by?: string | null;
          revision_concept_id?: string | null;
          created_at?: string;
        };
        Update: Partial<
          Database["public"]["Tables"]["design_concept_messages"]["Insert"]
        >;
        Relationships: [];
      };
    };
    Views: { [_ in never]: never };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
    Functions: {
      current_profile_role: { Args: Record<string, never>; Returns: string };
      is_agency_admin: { Args: Record<string, never>; Returns: boolean };
      is_agency_staff: { Args: Record<string, never>; Returns: boolean };
      is_client_user: { Args: Record<string, never>; Returns: boolean };
      user_can_access_client: {
        Args: { target_client_id: string };
        Returns: boolean;
      };
      user_can_write_client: {
        Args: { target_client_id: string };
        Returns: boolean;
      };
    };
  };
};

export type Profile = Database["public"]["Tables"]["profiles"]["Row"];
export type Client = Database["public"]["Tables"]["clients"]["Row"];
