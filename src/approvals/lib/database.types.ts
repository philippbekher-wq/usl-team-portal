export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      approvals_affiliates: {
        Row: {
          created_at: string
          created_by_org_id: string | null
          id: string
          name: string
          normalized_name: string | null
          status: Database["public"]["Enums"]["approvals_verification_status"]
        }
        Insert: {
          created_at?: string
          created_by_org_id?: string | null
          id?: string
          name: string
          normalized_name?: string | null
          status?: Database["public"]["Enums"]["approvals_verification_status"]
        }
        Update: {
          created_at?: string
          created_by_org_id?: string | null
          id?: string
          name?: string
          normalized_name?: string | null
          status?: Database["public"]["Enums"]["approvals_verification_status"]
        }
        Relationships: [
          {
            foreignKeyName: "approvals_affiliates_created_by_org_id_fkey"
            columns: ["created_by_org_id"]
            isOneToOne: false
            referencedRelation: "approvals_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_id_counters: {
        Row: {
          kind: Database["public"]["Enums"]["approvals_counter_kind"]
          last_value: number
          organization_id: string
          season_year: number
        }
        Insert: {
          kind: Database["public"]["Enums"]["approvals_counter_kind"]
          last_value: number
          organization_id: string
          season_year: number
        }
        Update: {
          kind?: Database["public"]["Enums"]["approvals_counter_kind"]
          last_value?: number
          organization_id?: string
          season_year?: number
        }
        Relationships: [
          {
            foreignKeyName: "approvals_id_counters_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "approvals_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_leagues: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      approvals_material_types: {
        Row: {
          code: string
          is_active: boolean
          label: string
          sort_order: number
        }
        Insert: {
          code: string
          is_active?: boolean
          label: string
          sort_order?: number
        }
        Update: {
          code?: string
          is_active?: boolean
          label?: string
          sort_order?: number
        }
        Relationships: []
      }
      approvals_organization_members: {
        Row: {
          created_at: string
          organization_id: string
          role: Database["public"]["Enums"]["approvals_member_role"]
          user_id: string
        }
        Insert: {
          created_at?: string
          organization_id: string
          role?: Database["public"]["Enums"]["approvals_member_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          organization_id?: string
          role?: Database["public"]["Enums"]["approvals_member_role"]
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_organization_members_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "approvals_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_organizations: {
        Row: {
          created_at: string
          id: string
          league_id: string | null
          name: string
          org_code: string
          org_type: Database["public"]["Enums"]["approvals_org_type"]
          streamlined_fee_paid: boolean
          team_airtable_rec_id: string | null
          track: Database["public"]["Enums"]["approvals_org_track"]
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          league_id?: string | null
          name: string
          org_code: string
          org_type: Database["public"]["Enums"]["approvals_org_type"]
          streamlined_fee_paid?: boolean
          team_airtable_rec_id?: string | null
          track?: Database["public"]["Enums"]["approvals_org_track"]
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          league_id?: string | null
          name?: string
          org_code?: string
          org_type?: Database["public"]["Enums"]["approvals_org_type"]
          streamlined_fee_paid?: boolean
          team_airtable_rec_id?: string | null
          track?: Database["public"]["Enums"]["approvals_org_track"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_organizations_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "approvals_leagues"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_players: {
        Row: {
          airtable_rec_id: string
          full_name: string
          id: string
          is_active: boolean
          synced_at: string
          team_airtable_rec_ids: string[]
          team_name: string | null
        }
        Insert: {
          airtable_rec_id: string
          full_name: string
          id?: string
          is_active?: boolean
          synced_at?: string
          team_airtable_rec_ids?: string[]
          team_name?: string | null
        }
        Update: {
          airtable_rec_id?: string
          full_name?: string
          id?: string
          is_active?: boolean
          synced_at?: string
          team_airtable_rec_ids?: string[]
          team_name?: string | null
        }
        Relationships: []
      }
      approvals_sponsors: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          name: string
          normalized_name: string | null
          organization_id: string
          status: Database["public"]["Enums"]["approvals_verification_status"]
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          normalized_name?: string | null
          organization_id: string
          status?: Database["public"]["Enums"]["approvals_verification_status"]
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          normalized_name?: string | null
          organization_id?: string
          status?: Database["public"]["Enums"]["approvals_verification_status"]
        }
        Relationships: [
          {
            foreignKeyName: "approvals_sponsors_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "approvals_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_submission_affiliates: {
        Row: {
          affiliate_id: string
          submission_id: string
        }
        Insert: {
          affiliate_id: string
          submission_id: string
        }
        Update: {
          affiliate_id?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_submission_affiliates_affiliate_id_fkey"
            columns: ["affiliate_id"]
            isOneToOne: false
            referencedRelation: "approvals_affiliates"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_submission_affiliates_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "approvals_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_submission_files: {
        Row: {
          created_at: string
          external_url: string | null
          file_name: string | null
          id: string
          is_unsupported: boolean
          mime_type: string | null
          size_bytes: number | null
          storage_path: string | null
          submission_id: string
        }
        Insert: {
          created_at?: string
          external_url?: string | null
          file_name?: string | null
          id?: string
          is_unsupported?: boolean
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string | null
          submission_id: string
        }
        Update: {
          created_at?: string
          external_url?: string | null
          file_name?: string | null
          id?: string
          is_unsupported?: boolean
          mime_type?: string | null
          size_bytes?: number | null
          storage_path?: string | null
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_submission_files_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "approvals_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_submission_players: {
        Row: {
          player_id: string
          player_name_snapshot: string
          submission_id: string
          team_name_snapshot: string | null
        }
        Insert: {
          player_id: string
          player_name_snapshot: string
          submission_id: string
          team_name_snapshot?: string | null
        }
        Update: {
          player_id?: string
          player_name_snapshot?: string
          submission_id?: string
          team_name_snapshot?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "approvals_submission_players_player_id_fkey"
            columns: ["player_id"]
            isOneToOne: false
            referencedRelation: "approvals_players"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_submission_players_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "approvals_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_submission_sponsors: {
        Row: {
          sponsor_id: string
          submission_id: string
        }
        Insert: {
          sponsor_id: string
          submission_id: string
        }
        Update: {
          sponsor_id?: string
          submission_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_submission_sponsors_sponsor_id_fkey"
            columns: ["sponsor_id"]
            isOneToOne: false
            referencedRelation: "approvals_sponsors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_submission_sponsors_submission_id_fkey"
            columns: ["submission_id"]
            isOneToOne: false
            referencedRelation: "approvals_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_submissions: {
        Row: {
          already_used: boolean
          confirmation_email_sent_at: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decision: Database["public"]["Enums"]["approvals_decision"] | null
          distribution_date: string | null
          distribution_event: string | null
          estimated_quantity: number | null
          feedback_to_club: string | null
          first_use_date: string | null
          flags: Database["public"]["Enums"]["approvals_flag"][]
          id: string
          idempotency_key: string
          is_template: boolean
          league_id: string | null
          licensee: string | null
          material_type_code: string
          media_type: Database["public"]["Enums"]["approvals_media_type"]
          org_type: Database["public"]["Enums"]["approvals_org_type"]
          organization_id: string
          platform_control: Database["public"]["Enums"]["approvals_platform_control"][]
          player_timestamps: string | null
          prior_submission_id: string | null
          product_kind: Database["public"]["Enums"]["approvals_product_kind"]
          product_type: string | null
          received_at: string
          reply_by: string | null
          run_through_date: string | null
          season_year: number
          status: Database["public"]["Enums"]["approvals_status"]
          submission_code: string
          submitted_by: string | null
          submitted_by_email: string
          template_code: string | null
          track: Database["public"]["Enums"]["approvals_track"]
          usage_channels: Database["public"]["Enums"]["approvals_usage_channel"][]
          usage_other: string | null
          version: number
          video_length_seconds: number | null
        }
        Insert: {
          already_used: boolean
          confirmation_email_sent_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: Database["public"]["Enums"]["approvals_decision"] | null
          distribution_date?: string | null
          distribution_event?: string | null
          estimated_quantity?: number | null
          feedback_to_club?: string | null
          first_use_date?: string | null
          flags?: Database["public"]["Enums"]["approvals_flag"][]
          id?: string
          idempotency_key: string
          is_template: boolean
          league_id?: string | null
          licensee?: string | null
          material_type_code: string
          media_type: Database["public"]["Enums"]["approvals_media_type"]
          org_type: Database["public"]["Enums"]["approvals_org_type"]
          organization_id: string
          platform_control?: Database["public"]["Enums"]["approvals_platform_control"][]
          player_timestamps?: string | null
          prior_submission_id?: string | null
          product_kind: Database["public"]["Enums"]["approvals_product_kind"]
          product_type?: string | null
          received_at?: string
          reply_by?: string | null
          run_through_date?: string | null
          season_year: number
          status?: Database["public"]["Enums"]["approvals_status"]
          submission_code: string
          submitted_by?: string | null
          submitted_by_email: string
          template_code?: string | null
          track: Database["public"]["Enums"]["approvals_track"]
          usage_channels?: Database["public"]["Enums"]["approvals_usage_channel"][]
          usage_other?: string | null
          version?: number
          video_length_seconds?: number | null
        }
        Update: {
          already_used?: boolean
          confirmation_email_sent_at?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decision?: Database["public"]["Enums"]["approvals_decision"] | null
          distribution_date?: string | null
          distribution_event?: string | null
          estimated_quantity?: number | null
          feedback_to_club?: string | null
          first_use_date?: string | null
          flags?: Database["public"]["Enums"]["approvals_flag"][]
          id?: string
          idempotency_key?: string
          is_template?: boolean
          league_id?: string | null
          licensee?: string | null
          material_type_code?: string
          media_type?: Database["public"]["Enums"]["approvals_media_type"]
          org_type?: Database["public"]["Enums"]["approvals_org_type"]
          organization_id?: string
          platform_control?: Database["public"]["Enums"]["approvals_platform_control"][]
          player_timestamps?: string | null
          prior_submission_id?: string | null
          product_kind?: Database["public"]["Enums"]["approvals_product_kind"]
          product_type?: string | null
          received_at?: string
          reply_by?: string | null
          run_through_date?: string | null
          season_year?: number
          status?: Database["public"]["Enums"]["approvals_status"]
          submission_code?: string
          submitted_by?: string | null
          submitted_by_email?: string
          template_code?: string | null
          track?: Database["public"]["Enums"]["approvals_track"]
          usage_channels?: Database["public"]["Enums"]["approvals_usage_channel"][]
          usage_other?: string | null
          version?: number
          video_length_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "approvals_submissions_league_id_fkey"
            columns: ["league_id"]
            isOneToOne: false
            referencedRelation: "approvals_leagues"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_submissions_material_type_code_fkey"
            columns: ["material_type_code"]
            isOneToOne: false
            referencedRelation: "approvals_material_types"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "approvals_submissions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "approvals_organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "approvals_submissions_prior_submission_id_fkey"
            columns: ["prior_submission_id"]
            isOneToOne: false
            referencedRelation: "approvals_submissions"
            referencedColumns: ["id"]
          },
        ]
      }
      approvals_sync_state: {
        Row: {
          key: string
          lease_until: string | null
          synced_at: string | null
        }
        Insert: {
          key: string
          lease_until?: string | null
          synced_at?: string | null
        }
        Update: {
          key?: string
          lease_until?: string | null
          synced_at?: string | null
        }
        Relationships: []
      }
      approvals_year_end_batches: {
        Row: {
          confirmation_email_sent_at: string | null
          folder_url: string
          id: string
          idempotency_key: string
          index_file_name: string
          index_file_path: string
          organization_id: string
          season_year: number
          submitted_at: string
          submitted_by: string | null
          submitted_by_email: string
        }
        Insert: {
          confirmation_email_sent_at?: string | null
          folder_url: string
          id?: string
          idempotency_key: string
          index_file_name: string
          index_file_path: string
          organization_id: string
          season_year: number
          submitted_at?: string
          submitted_by?: string | null
          submitted_by_email: string
        }
        Update: {
          confirmation_email_sent_at?: string | null
          folder_url?: string
          id?: string
          idempotency_key?: string
          index_file_name?: string
          index_file_path?: string
          organization_id?: string
          season_year?: number
          submitted_at?: string
          submitted_by?: string | null
          submitted_by_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "approvals_year_end_batches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "approvals_organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      teams: {
        Row: {
          airtable_rec_id: string
          auth_user_id: string | null
          created_at: string
          id: string
          name: string
          updated_at: string
        }
        Insert: {
          airtable_rec_id: string
          auth_user_id?: string | null
          created_at?: string
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          airtable_rec_id?: string
          auth_user_id?: string | null
          created_at?: string
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      approvals_acquire_player_sync: {
        Args: { p_max_age: string }
        Returns: boolean
      }
      approvals_create_submission: {
        Args: { p_payload: Json; p_user_email: string; p_user_id: string }
        Returns: Json
      }
      approvals_create_year_end_batch: {
        Args: { p_payload: Json; p_user_email: string; p_user_id: string }
        Returns: Json
      }
      approvals_current_org_code: { Args: never; Returns: string }
      approvals_current_org_id: { Args: never; Returns: string }
      approvals_org_id_for_user: {
        Args: { p_user_id: string }
        Returns: string
      }
      approvals_stale_staged_paths: {
        Args: { p_older_than: string; p_org_code: string }
        Returns: string[]
      }
      approvals_submission_summary: {
        Args: { p_submission_id: string }
        Returns: Json
      }
    }
    Enums: {
      approvals_counter_kind: "submission" | "template"
      approvals_decision: "approved" | "changes_requested" | "rejected"
      approvals_flag: "unsupported_file_type" | "template" | "product_giveaway"
      approvals_media_type: "graphic" | "video" | "product_mockup"
      approvals_member_role: "submitter"
      approvals_org_track: "standard" | "streamlined"
      approvals_org_type: "club" | "league"
      approvals_platform_control: "club" | "league" | "third_party"
      approvals_product_kind:
        | "neither"
        | "licensed_product"
        | "giveaway_premium"
      approvals_status:
        | "received"
        | "changes_requested"
        | "rejected"
        | "approved"
        | "deemed_approved"
      approvals_track: "pre_approval" | "post_use" | "streamlined"
      approvals_usage_channel:
        | "social_media"
        | "website_or_app"
        | "email_or_newsletter"
        | "in_stadium"
        | "billboards_ooh"
        | "printed_materials"
        | "retail_display"
      approvals_verification_status: "unverified" | "verified"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      approvals_counter_kind: ["submission", "template"],
      approvals_decision: ["approved", "changes_requested", "rejected"],
      approvals_flag: ["unsupported_file_type", "template", "product_giveaway"],
      approvals_media_type: ["graphic", "video", "product_mockup"],
      approvals_member_role: ["submitter"],
      approvals_org_track: ["standard", "streamlined"],
      approvals_org_type: ["club", "league"],
      approvals_platform_control: ["club", "league", "third_party"],
      approvals_product_kind: [
        "neither",
        "licensed_product",
        "giveaway_premium",
      ],
      approvals_status: [
        "received",
        "changes_requested",
        "rejected",
        "approved",
        "deemed_approved",
      ],
      approvals_track: ["pre_approval", "post_use", "streamlined"],
      approvals_usage_channel: [
        "social_media",
        "website_or_app",
        "email_or_newsletter",
        "in_stadium",
        "billboards_ooh",
        "printed_materials",
        "retail_display",
      ],
      approvals_verification_status: ["unverified", "verified"],
    },
  },
} as const
