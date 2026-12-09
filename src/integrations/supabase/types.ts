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
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      ai_coach_events: {
        Row: {
          action: string
          created_at: string
          id: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          created_at?: string
          id?: number
          user_id: string
        }
        Update: {
          action?: string
          created_at?: string
          id?: number
          user_id?: string
        }
        Relationships: []
      }
      ai_plan_adjustments: {
        Row: {
          changes: NonNullable<Json>
          created_at: string
          id: string
          plan_id: string
          seen_at: string | null
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          plan_id: string
          seen_at?: string | null
          user_id: string
          week: number
        }
        Update: {
          changes?: NonNullable<Json>
          created_at?: string
          id?: string
          plan_id?: string
          seen_at?: string | null
          user_id?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "ai_plan_adjustments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "ai_training_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      ai_training_plans: {
        Row: {
          created_at: string
          id: string
          last_adjusted_week: number
          plan: NonNullable<Json>
          profile: NonNullable<Json>
          start_date: string
          status: string
          updated_at: string
          user_id: string
          weekdays: string[]
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          last_adjusted_week?: number
          plan: NonNullable<Json>
          profile: NonNullable<Json>
          start_date: string
          status?: string
          updated_at?: string
          user_id: string
          weekdays: string[]
        }
        Update: {
          created_at?: string
          id?: string
          last_adjusted_week?: number
          plan?: NonNullable<Json>
          profile?: NonNullable<Json>
          start_date?: string
          status?: string
          updated_at?: string
          user_id?: string
          weekdays?: string[]
        }
        Relationships: []
      }
      announcements: {
        Row: {
          author_id: string
          created_at: string
          id: string
          message: string
          title: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          id?: string
          message: string
          title: string
        }
        Update: {
          author_id?: string
          created_at?: string
          id?: string
          message?: string
          title?: string
        }
        Relationships: []
      }
      app_private_config: {
        Row: {
          key: string
          updated_at: string
          value: string
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: string
        }
        Update: {
          key?: string
          updated_at?: string
          value?: string
        }
        Relationships: []
      }
      app_settings: {
        Row: {
          key: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      archived_plans: {
        Row: {
          archived_at: string
          completion_data: NonNullable<Json>
          id: string
          plan_data: NonNullable<Json>
          plan_name: string
          plan_start_date: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string
          completion_data?: NonNullable<Json>
          id?: string
          plan_data?: NonNullable<Json>
          plan_name?: string
          plan_start_date?: string | null
          user_id: string
        }
        Update: {
          archived_at?: string
          completion_data?: NonNullable<Json>
          id?: string
          plan_data?: NonNullable<Json>
          plan_name?: string
          plan_start_date?: string | null
          user_id?: string
        }
        Relationships: []
      }
      avatar_config: {
        Row: {
          body_fat: string
          body_height: string
          created_at: string
          hair_color: string
          hair_style: string
          id: string
          mouth_expression: string
          muscle_mass: string
          skin_color: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body_fat?: string
          body_height?: string
          created_at?: string
          hair_color?: string
          hair_style?: string
          id?: string
          mouth_expression?: string
          muscle_mass?: string
          skin_color?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body_fat?: string
          body_height?: string
          created_at?: string
          hair_color?: string
          hair_style?: string
          id?: string
          mouth_expression?: string
          muscle_mass?: string
          skin_color?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      avatar_equipped_items: {
        Row: {
          id: string
          item_id: string
          slot: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          slot: string
          user_id: string
        }
        Update: {
          id?: string
          item_id?: string
          slot?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avatar_equipped_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "avatar_shop_items"
            referencedColumns: ["id"]
          },
        ]
      }
      avatar_owned_items: {
        Row: {
          id: string
          item_id: string
          purchased_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          item_id: string
          purchased_at?: string
          user_id: string
        }
        Update: {
          id?: string
          item_id?: string
          purchased_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "avatar_owned_items_item_id_fkey"
            columns: ["item_id"]
            isOneToOne: false
            referencedRelation: "avatar_shop_items"
            referencedColumns: ["id"]
          },
        ]
      }
      avatar_shop_items: {
        Row: {
          category: string
          created_at: string
          id: string
          is_active: boolean
          name: string
          price: number
          style_data: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
          price?: number
          style_data?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          category?: string
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
          price?: number
          style_data?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      body_weight_logs: {
        Row: {
          created_at: string
          id: string
          log_date: string
          user_id: string
          weight_kg: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          log_date: string
          user_id: string
          weight_kg: number
        }
        Update: {
          created_at?: string
          id?: string
          log_date?: string
          user_id?: string
          weight_kg?: number
        }
        Relationships: []
      }
      chat_group_members: {
        Row: {
          group_id: string
          id: string
          joined_at: string
          last_read_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          joined_at?: string
          last_read_at?: string
          role?: string
          user_id: string
        }
        Update: {
          group_id?: string
          id?: string
          joined_at?: string
          last_read_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_groups: {
        Row: {
          created_at: string
          created_by: string
          event_group_id: string | null
          id: string
          name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          event_group_id?: string | null
          id?: string
          name: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          event_group_id?: string | null
          id?: string
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_groups_event_group_id_fkey"
            columns: ["event_group_id"]
            isOneToOne: true
            referencedRelation: "event_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      chat_messages: {
        Row: {
          created_at: string
          group_id: string | null
          id: string
          message: string | null
          message_type: string
          read: boolean
          receiver_id: string | null
          reply_to_id: string | null
          sender_id: string
          shared_workout: Json | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          group_id?: string | null
          id?: string
          message?: string | null
          message_type?: string
          read?: boolean
          receiver_id?: string | null
          reply_to_id?: string | null
          sender_id: string
          shared_workout?: Json | null
        }
        Update: {
          created_at?: string
          group_id?: string | null
          id?: string
          message?: string | null
          message_type?: string
          read?: boolean
          receiver_id?: string | null
          reply_to_id?: string | null
          sender_id?: string
          shared_workout?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "chat_messages_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "chat_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "chat_messages_reply_to_id_fkey"
            columns: ["reply_to_id"]
            isOneToOne: false
            referencedRelation: "chat_messages"
            referencedColumns: ["id"]
          },
        ]
      }
      cron_secrets: {
        Row: {
          created_at: string
          name: string
          secret: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          name: string
          secret: string
        }
        Update: {
          created_at?: string
          name?: string
          secret?: string
        }
        Relationships: []
      }
      curated_recipe_overrides: {
        Row: {
          data: Json | null
          hidden: boolean
          recipe_id: string
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          data?: Json | null
          hidden?: boolean
          recipe_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          data?: Json | null
          hidden?: boolean
          recipe_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      custom_exercises: {
        Row: {
          cardio_dist_unit: string | null
          cardio_modes: string[]
          category: string
          created_at: string
          created_by: string
          id: string
          is_bodyweight_exercise: boolean
          is_time_based: boolean
          muscle_group: string
          name: string
          secondary_muscles: NonNullable<Json>
          submuscles: string[]
          track_elevation: boolean
          track_pulse: boolean
        }
        ComputedFields: never
        Insert: {
          cardio_dist_unit?: string | null
          cardio_modes?: string[]
          category?: string
          created_at?: string
          created_by: string
          id?: string
          is_bodyweight_exercise?: boolean
          is_time_based?: boolean
          muscle_group?: string
          name: string
          secondary_muscles?: NonNullable<Json>
          submuscles?: string[]
          track_elevation?: boolean
          track_pulse?: boolean
        }
        Update: {
          cardio_dist_unit?: string | null
          cardio_modes?: string[]
          category?: string
          created_at?: string
          created_by?: string
          id?: string
          is_bodyweight_exercise?: boolean
          is_time_based?: boolean
          muscle_group?: string
          name?: string
          secondary_muscles?: NonNullable<Json>
          submuscles?: string[]
          track_elevation?: boolean
          track_pulse?: boolean
        }
        Relationships: []
      }
      custom_foods: {
        Row: {
          calcium_mg: number | null
          carbs_g: number
          created_at: string
          fat_g: number
          fiber_g: number
          id: string
          iron_mg: number | null
          kcal: number
          magnesium_mg: number | null
          name: string
          nova_group: number | null
          nutrition_source: string | null
          potassium_mg: number | null
          protein_g: number
          sodium_mg: number | null
          sugar_g: number | null
          user_id: string
          vitamin_b12_ug: number | null
          vitamin_c_mg: number | null
          vitamin_d_ug: number | null
        }
        ComputedFields: never
        Insert: {
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          fat_g?: number
          fiber_g?: number
          id?: string
          iron_mg?: number | null
          kcal?: number
          magnesium_mg?: number | null
          name: string
          nova_group?: number | null
          nutrition_source?: string | null
          potassium_mg?: number | null
          protein_g?: number
          sodium_mg?: number | null
          sugar_g?: number | null
          user_id: string
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Update: {
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          fat_g?: number
          fiber_g?: number
          id?: string
          iron_mg?: number | null
          kcal?: number
          magnesium_mg?: number | null
          name?: string
          nova_group?: number | null
          nutrition_source?: string | null
          potassium_mg?: number | null
          protein_g?: number
          sodium_mg?: number | null
          sugar_g?: number | null
          user_id?: string
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Relationships: []
      }
      daily_challenge_completions: {
        Row: {
          challenge_date: string
          challenge_text: string
          completed_at: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          challenge_date: string
          challenge_text: string
          completed_at?: string
          id?: string
          user_id: string
        }
        Update: {
          challenge_date?: string
          challenge_text?: string
          completed_at?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      device_push_tokens: {
        Row: {
          created_at: string
          id: string
          platform: string
          token: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          platform?: string
          token: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          platform?: string
          token?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      event_countdowns: {
        Row: {
          created_at: string
          end_date: string | null
          event_date: string
          event_name: string
          event_type: string
          id: string
          linked_plan: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_date?: string | null
          event_date: string
          event_name: string
          event_type?: string
          id?: string
          linked_plan?: boolean
          user_id: string
        }
        Update: {
          created_at?: string
          end_date?: string | null
          event_date?: string
          event_name?: string
          event_type?: string
          id?: string
          linked_plan?: boolean
          user_id?: string
        }
        Relationships: []
      }
      event_group_members: {
        Row: {
          group_id: string
          id: string
          joined_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          group_id: string
          id?: string
          joined_at?: string
          user_id: string
        }
        Update: {
          group_id?: string
          id?: string
          joined_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_group_members_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "event_groups"
            referencedColumns: ["id"]
          },
        ]
      }
      event_groups: {
        Row: {
          created_at: string
          created_by: string | null
          event_date: string | null
          event_end_date: string | null
          event_name: string
          event_type: string
          id: string
          is_auto: boolean
          popular_event_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          event_date?: string | null
          event_end_date?: string | null
          event_name: string
          event_type?: string
          id?: string
          is_auto?: boolean
          popular_event_id?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string | null
          event_date?: string | null
          event_end_date?: string | null
          event_name?: string
          event_type?: string
          id?: string
          is_auto?: boolean
          popular_event_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "event_groups_popular_event_id_fkey"
            columns: ["popular_event_id"]
            isOneToOne: false
            referencedRelation: "popular_events"
            referencedColumns: ["id"]
          },
        ]
      }
      exercise_description_reports: {
        Row: {
          created_at: string
          exercise_name: string
          exercise_name_lower: string
          id: string
          reason: string | null
          reported_by: string
          resolved: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_name: string
          exercise_name_lower: string
          id?: string
          reason?: string | null
          reported_by: string
          resolved?: boolean
        }
        Update: {
          created_at?: string
          exercise_name?: string
          exercise_name_lower?: string
          id?: string
          reason?: string | null
          reported_by?: string
          resolved?: boolean
        }
        Relationships: []
      }
      exercise_gif_mappings: {
        Row: {
          ai_instructions: Json | null
          created_at: string
          created_by: string
          custom_instructions: Json | null
          exercise_name: string
          exercise_name_lower: string | null
          exercisedb_name: string
          gif_url: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ai_instructions?: Json | null
          created_at?: string
          created_by: string
          custom_instructions?: Json | null
          exercise_name: string
          exercise_name_lower?: never
          exercisedb_name: string
          gif_url?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          ai_instructions?: Json | null
          created_at?: string
          created_by?: string
          custom_instructions?: Json | null
          exercise_name?: string
          exercise_name_lower?: never
          exercisedb_name?: string
          gif_url?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      exercise_muscle_overrides: {
        Row: {
          created_at: string
          exercise_name: string
          exercise_name_lower: string | null
          id: string
          muscle_group: string | null
          secondary_muscles: NonNullable<Json>
          submuscles: string[]
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_name: string
          exercise_name_lower?: never
          id?: string
          muscle_group?: string | null
          secondary_muscles?: NonNullable<Json>
          submuscles?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          exercise_name?: string
          exercise_name_lower?: never
          id?: string
          muscle_group?: string | null
          secondary_muscles?: NonNullable<Json>
          submuscles?: string[]
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      exercise_unit_overrides: {
        Row: {
          bodyweight: boolean | null
          exercise_name: string
          exercise_name_lower: string
          unit: string | null
          updated_at: string
          updated_by: string | null
          weighted_bodyweight: boolean | null
        }
        ComputedFields: never
        Insert: {
          bodyweight?: boolean | null
          exercise_name: string
          exercise_name_lower: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
          weighted_bodyweight?: boolean | null
        }
        Update: {
          bodyweight?: boolean | null
          exercise_name?: string
          exercise_name_lower?: string
          unit?: string | null
          updated_at?: string
          updated_by?: string | null
          weighted_bodyweight?: boolean | null
        }
        Relationships: []
      }
      fasting_sessions: {
        Row: {
          created_at: string
          end_time: string | null
          id: string
          schedule_type: string
          start_time: string
          target_hours: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          end_time?: string | null
          id?: string
          schedule_type?: string
          start_time?: string
          target_hours?: number
          user_id: string
        }
        Update: {
          created_at?: string
          end_time?: string | null
          id?: string
          schedule_type?: string
          start_time?: string
          target_hours?: number
          user_id?: string
        }
        Relationships: []
      }
      food_portion_memory: {
        Row: {
          grams: number
          id: string
          name_lower: string
          times: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          grams: number
          id?: string
          name_lower: string
          times?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          grams?: number
          id?: string
          name_lower?: string
          times?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      food_usage_stats: {
        Row: {
          food_id: string
          food_source: string
          id: string
          last_used_at: string
          use_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          food_id: string
          food_source: string
          id?: string
          last_used_at?: string
          use_count?: number
          user_id: string
        }
        Update: {
          food_id?: string
          food_source?: string
          id?: string
          last_used_at?: string
          use_count?: number
          user_id?: string
        }
        Relationships: []
      }
      foods: {
        Row: {
          barcode: string | null
          brand: string | null
          calcium_mg: number | null
          carbs_g: number
          created_at: string
          default_piece_weight_g: number | null
          density_g_per_dl: number | null
          fat_g: number
          fiber_g: number
          food_number: number | null
          group_name: string | null
          id: string
          iron_mg: number | null
          kcal: number
          magnesium_mg: number | null
          name: string
          nova_group: number | null
          nutrition_source: string | null
          off_synced_at: string | null
          potassium_mg: number | null
          protein_g: number
          sodium_mg: number | null
          sugar_g: number | null
          suitable_units: string[] | null
          vitamin_b12_ug: number | null
          vitamin_c_mg: number | null
          vitamin_d_ug: number | null
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          brand?: string | null
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          default_piece_weight_g?: number | null
          density_g_per_dl?: number | null
          fat_g?: number
          fiber_g?: number
          food_number?: number | null
          group_name?: string | null
          id?: string
          iron_mg?: number | null
          kcal?: number
          magnesium_mg?: number | null
          name: string
          nova_group?: number | null
          nutrition_source?: string | null
          off_synced_at?: string | null
          potassium_mg?: number | null
          protein_g?: number
          sodium_mg?: number | null
          sugar_g?: number | null
          suitable_units?: string[] | null
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Update: {
          barcode?: string | null
          brand?: string | null
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          default_piece_weight_g?: number | null
          density_g_per_dl?: number | null
          fat_g?: number
          fiber_g?: number
          food_number?: number | null
          group_name?: string | null
          id?: string
          iron_mg?: number | null
          kcal?: number
          magnesium_mg?: number | null
          name?: string
          nova_group?: number | null
          nutrition_source?: string | null
          off_synced_at?: string | null
          potassium_mg?: number | null
          protein_g?: number
          sodium_mg?: number | null
          sugar_g?: number | null
          suitable_units?: string[] | null
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Relationships: []
      }
      friend_challenge_participants: {
        Row: {
          challenge_id: string
          id: string
          invited_by: string | null
          joined_at: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          challenge_id: string
          id?: string
          invited_by?: string | null
          joined_at?: string
          status?: string
          user_id: string
        }
        Update: {
          challenge_id?: string
          id?: string
          invited_by?: string | null
          joined_at?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "friend_challenge_participants_challenge_id_fkey"
            columns: ["challenge_id"]
            isOneToOne: false
            referencedRelation: "friend_challenges"
            referencedColumns: ["id"]
          },
        ]
      }
      friend_challenges: {
        Row: {
          created_at: string
          created_by: string
          end_date: string
          id: string
          metric: string
          start_date: string
          target: number | null
          title: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          end_date: string
          id?: string
          metric?: string
          start_date: string
          target?: number | null
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string
          end_date?: string
          id?: string
          metric?: string
          start_date?: string
          target?: number | null
          title?: string
        }
        Relationships: []
      }
      friendships: {
        Row: {
          blocked_by: string | null
          created_at: string
          friend_id: string
          id: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          blocked_by?: string | null
          created_at?: string
          friend_id: string
          id?: string
          status?: string
          user_id: string
        }
        Update: {
          blocked_by?: string | null
          created_at?: string
          friend_id?: string
          id?: string
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      health_daily: {
        Row: {
          active_calories: number
          avg_heart_rate: number | null
          day: string
          distance_m: number | null
          id: string
          max_heart_rate: number | null
          min_heart_rate: number | null
          resting_heart_rate: number | null
          sleep_minutes: number
          source: string
          steps: number
          total_calories: number | null
          updated_at: string
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          active_calories?: number
          avg_heart_rate?: number | null
          day: string
          distance_m?: number | null
          id?: string
          max_heart_rate?: number | null
          min_heart_rate?: number | null
          resting_heart_rate?: number | null
          sleep_minutes?: number
          source?: string
          steps?: number
          total_calories?: number | null
          updated_at?: string
          user_id: string
          weight_kg?: number | null
        }
        Update: {
          active_calories?: number
          avg_heart_rate?: number | null
          day?: string
          distance_m?: number | null
          id?: string
          max_heart_rate?: number | null
          min_heart_rate?: number | null
          resting_heart_rate?: number | null
          sleep_minutes?: number
          source?: string
          steps?: number
          total_calories?: number | null
          updated_at?: string
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: []
      }
      hidden_exercises: {
        Row: {
          created_at: string
          exercise_name: string
          exercise_name_lower: string | null
          hidden_by: string | null
          id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise_name: string
          exercise_name_lower?: never
          hidden_by?: string | null
          id?: string
        }
        Update: {
          created_at?: string
          exercise_name?: string
          exercise_name_lower?: never
          hidden_by?: string | null
          id?: string
        }
        Relationships: []
      }
      meal_feelings: {
        Row: {
          feeling: string
          id: string
          log_date: string
          meal_type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          feeling: string
          id?: string
          log_date: string
          meal_type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          feeling?: string
          id?: string
          log_date?: string
          meal_type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      meal_logs: {
        Row: {
          amount: number
          calcium_mg: number | null
          carbs_g: number
          created_at: string
          custom_food_id: string | null
          fat_g: number
          fiber_g: number
          food_id: string | null
          id: string
          iron_mg: number | null
          item_name: string
          kcal: number
          log_date: string
          magnesium_mg: number | null
          meal_type: string
          nova_group: number | null
          nutrition_source: string | null
          potassium_mg: number | null
          protein_g: number
          recipe_id: string | null
          sodium_mg: number | null
          sugar_g: number | null
          unit: string
          user_id: string
          vitamin_b12_ug: number | null
          vitamin_c_mg: number | null
          vitamin_d_ug: number | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          custom_food_id?: string | null
          fat_g?: number
          fiber_g?: number
          food_id?: string | null
          id?: string
          iron_mg?: number | null
          item_name: string
          kcal?: number
          log_date: string
          magnesium_mg?: number | null
          meal_type?: string
          nova_group?: number | null
          nutrition_source?: string | null
          potassium_mg?: number | null
          protein_g?: number
          recipe_id?: string | null
          sodium_mg?: number | null
          sugar_g?: number | null
          unit?: string
          user_id: string
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Update: {
          amount?: number
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          custom_food_id?: string | null
          fat_g?: number
          fiber_g?: number
          food_id?: string | null
          id?: string
          iron_mg?: number | null
          item_name?: string
          kcal?: number
          log_date?: string
          magnesium_mg?: number | null
          meal_type?: string
          nova_group?: number | null
          nutrition_source?: string | null
          potassium_mg?: number | null
          protein_g?: number
          recipe_id?: string | null
          sodium_mg?: number | null
          sugar_g?: number | null
          unit?: string
          user_id?: string
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
        }
        Relationships: []
      }
      meal_templates: {
        Row: {
          created_at: string
          id: string
          items: NonNullable<Json>
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          items?: NonNullable<Json>
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      muted_users: {
        Row: {
          created_at: string
          id: string
          muted_user_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          muted_user_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          muted_user_id?: string
          user_id?: string
        }
        Relationships: []
      }
      notification_log: {
        Row: {
          created_at: string
          day: string
          id: string
          type: string
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          id?: string
          type?: string
          user_id: string
          week: number
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          type?: string
          user_id?: string
          week?: number
        }
        Relationships: []
      }
      nutrition_complete_days: {
        Row: {
          log_date: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          log_date: string
          user_id: string
        }
        Update: {
          log_date?: string
          user_id?: string
        }
        Relationships: []
      }
      nutrition_goals: {
        Row: {
          activity_level: string
          adaptive_tdee_enabled: boolean
          calcium_mg: number | null
          carbs_g: number
          created_at: string
          daily_kcal: number
          fat_g: number
          fiber_g: number | null
          goal_type: string
          id: string
          iron_mg: number | null
          magnesium_mg: number | null
          meal_slots: string[]
          potassium_mg: number | null
          protein_g: number
          sodium_mg: number | null
          target_weight_kg: number | null
          updated_at: string
          user_id: string
          vitamin_b12_ug: number | null
          vitamin_c_mg: number | null
          vitamin_d_ug: number | null
          water_goal_ml: number
          weekly_loss_kg: number | null
        }
        ComputedFields: never
        Insert: {
          activity_level?: string
          adaptive_tdee_enabled?: boolean
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          daily_kcal?: number
          fat_g?: number
          fiber_g?: number | null
          goal_type?: string
          id?: string
          iron_mg?: number | null
          magnesium_mg?: number | null
          meal_slots?: string[]
          potassium_mg?: number | null
          protein_g?: number
          sodium_mg?: number | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id: string
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
          water_goal_ml?: number
          weekly_loss_kg?: number | null
        }
        Update: {
          activity_level?: string
          adaptive_tdee_enabled?: boolean
          calcium_mg?: number | null
          carbs_g?: number
          created_at?: string
          daily_kcal?: number
          fat_g?: number
          fiber_g?: number | null
          goal_type?: string
          id?: string
          iron_mg?: number | null
          magnesium_mg?: number | null
          meal_slots?: string[]
          potassium_mg?: number | null
          protein_g?: number
          sodium_mg?: number | null
          target_weight_kg?: number | null
          updated_at?: string
          user_id?: string
          vitamin_b12_ug?: number | null
          vitamin_c_mg?: number | null
          vitamin_d_ug?: number | null
          water_goal_ml?: number
          weekly_loss_kg?: number | null
        }
        Relationships: []
      }
      nutrition_preferences: {
        Row: {
          meal_allocation: NonNullable<Json>
          simple_view: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          meal_allocation?: NonNullable<Json>
          simple_view?: boolean
          user_id: string
        }
        Update: {
          meal_allocation?: NonNullable<Json>
          simple_view?: boolean
          user_id?: string
        }
        Relationships: []
      }
      password_reset_attempts: {
        Row: {
          attempt_count: number
          id: string
          ip_address: string
          last_attempt_at: string
          locked_until: string | null
          nickname_attempted: string
        }
        ComputedFields: never
        Insert: {
          attempt_count?: number
          id?: string
          ip_address: string
          last_attempt_at?: string
          locked_until?: string | null
          nickname_attempted: string
        }
        Update: {
          attempt_count?: number
          id?: string
          ip_address?: string
          last_attempt_at?: string
          locked_until?: string | null
          nickname_attempted?: string
        }
        Relationships: []
      }
      password_reset_rate_events: {
        Row: {
          bucket: string
          created_at: string
          id: number
        }
        ComputedFields: never
        Insert: {
          bucket: string
          created_at?: string
          id?: never
        }
        Update: {
          bucket?: string
          created_at?: string
          id?: never
        }
        Relationships: []
      }
      password_reset_temp: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          password_hash: string
          used_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          id?: string
          password_hash: string
          used_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          password_hash?: string
          used_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      popular_events: {
        Row: {
          city: string | null
          country: string
          end_date: string | null
          event_type: string
          id: string
          name: string
          start_date: string
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          country?: string
          end_date?: string | null
          event_type?: string
          id?: string
          name: string
          start_date: string
        }
        Update: {
          city?: string | null
          country?: string
          end_date?: string | null
          event_type?: string
          id?: string
          name?: string
          start_date?: string
        }
        Relationships: []
      }
      post_reports: {
        Row: {
          created_at: string
          details: string | null
          id: string
          post_id: string | null
          reason: string
          reported_user_id: string
          reporter_id: string
          resolved: boolean
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details?: string | null
          id?: string
          post_id?: string | null
          reason: string
          reported_user_id: string
          reporter_id: string
          resolved?: boolean
        }
        Update: {
          created_at?: string
          details?: string | null
          id?: string
          post_id?: string | null
          reason?: string
          reported_user_id?: string
          reporter_id?: string
          resolved?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "post_reports_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      pr_goals: {
        Row: {
          created_at: string
          exercise: string
          id: string
          target_date: string | null
          target_weight: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise: string
          id?: string
          target_date?: string | null
          target_weight: number
          user_id: string
        }
        Update: {
          created_at?: string
          exercise?: string
          id?: string
          target_date?: string | null
          target_weight?: number
          user_id?: string
        }
        Relationships: []
      }
      pr_overrides: {
        Row: {
          created_at: string
          exercise: string
          id: string
          updated_at: string
          user_id: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise: string
          id?: string
          updated_at?: string
          user_id: string
          weight: number
        }
        Update: {
          created_at?: string
          exercise?: string
          id?: string
          updated_at?: string
          user_id?: string
          weight?: number
        }
        Relationships: []
      }
      pr_stars: {
        Row: {
          created_at: string
          exercise: string
          id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          exercise: string
          id?: string
          user_id: string
        }
        Update: {
          created_at?: string
          exercise?: string
          id?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          age: number | null
          auto_share_workouts: string
          avatar_url: string | null
          created_at: string
          default_post_visibility: string
          deletion_scheduled_at: string | null
          display_name: string | null
          display_title: string | null
          experience_level: string | null
          fasting_widget_hidden: boolean
          ftp_watt: number | null
          gender: string | null
          height_cm: number | null
          id: string
          instagram: string | null
          is_honorary: boolean
          main_sport: string | null
          max_distance_km: number | null
          max_heart_rate: number | null
          must_change_password: boolean
          nickname: string
          plan_start_calibrated: boolean
          plan_start_date: string | null
          protein_bars: number
          referral_code: string | null
          referred_by: string | null
          share_plan_with_friends: boolean
          show_on_leaderboard: boolean
          smart_push: boolean
          snapchat: string | null
          spotify_anthem_name: string | null
          spotify_anthem_url: string | null
          theme: string
          tiktok: string | null
          time_10km_min: number | null
          tour_completed: boolean
          tour_prompted: boolean
          training_days_per_week: number | null
          user_id: string
          weight_kg: number | null
        }
        ComputedFields: never
        Insert: {
          age?: number | null
          auto_share_workouts?: string
          avatar_url?: string | null
          created_at?: string
          default_post_visibility?: string
          deletion_scheduled_at?: string | null
          display_name?: string | null
          display_title?: string | null
          experience_level?: string | null
          fasting_widget_hidden?: boolean
          ftp_watt?: number | null
          gender?: string | null
          height_cm?: number | null
          id?: string
          instagram?: string | null
          is_honorary?: boolean
          main_sport?: string | null
          max_distance_km?: number | null
          max_heart_rate?: number | null
          must_change_password?: boolean
          nickname: string
          plan_start_calibrated?: boolean
          plan_start_date?: string | null
          protein_bars?: number
          referral_code?: string | null
          referred_by?: string | null
          share_plan_with_friends?: boolean
          show_on_leaderboard?: boolean
          smart_push?: boolean
          snapchat?: string | null
          spotify_anthem_name?: string | null
          spotify_anthem_url?: string | null
          theme?: string
          tiktok?: string | null
          time_10km_min?: number | null
          tour_completed?: boolean
          tour_prompted?: boolean
          training_days_per_week?: number | null
          user_id: string
          weight_kg?: number | null
        }
        Update: {
          age?: number | null
          auto_share_workouts?: string
          avatar_url?: string | null
          created_at?: string
          default_post_visibility?: string
          deletion_scheduled_at?: string | null
          display_name?: string | null
          display_title?: string | null
          experience_level?: string | null
          fasting_widget_hidden?: boolean
          ftp_watt?: number | null
          gender?: string | null
          height_cm?: number | null
          id?: string
          instagram?: string | null
          is_honorary?: boolean
          main_sport?: string | null
          max_distance_km?: number | null
          max_heart_rate?: number | null
          must_change_password?: boolean
          nickname?: string
          plan_start_calibrated?: boolean
          plan_start_date?: string | null
          protein_bars?: number
          referral_code?: string | null
          referred_by?: string | null
          share_plan_with_friends?: boolean
          show_on_leaderboard?: boolean
          smart_push?: boolean
          snapchat?: string | null
          spotify_anthem_name?: string | null
          spotify_anthem_url?: string | null
          theme?: string
          tiktok?: string | null
          time_10km_min?: number | null
          tour_completed?: boolean
          tour_prompted?: boolean
          training_days_per_week?: number | null
          user_id?: string
          weight_kg?: number | null
        }
        Relationships: []
      }
      progress_photo_shares: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          photo_id: string
          recipient_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id: string
          photo_id: string
          recipient_id: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          photo_id?: string
          recipient_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "progress_photo_shares_photo_id_fkey"
            columns: ["photo_id"]
            isOneToOne: false
            referencedRelation: "progress_photos"
            referencedColumns: ["id"]
          },
        ]
      }
      progress_photos: {
        Row: {
          created_at: string
          id: string
          note: string | null
          pose: string | null
          session_id: string | null
          storage_path: string
          taken_on: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          pose?: string | null
          session_id?: string | null
          storage_path: string
          taken_on?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          pose?: string | null
          session_id?: string | null
          storage_path?: string
          taken_on?: string
          user_id?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          display_mode: string | null
          endpoint: string
          id: string
          p256dh: string
          updated_at: string
          user_agent: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          display_mode?: string | null
          endpoint: string
          id?: string
          p256dh: string
          updated_at?: string
          user_agent?: string | null
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          display_mode?: string | null
          endpoint?: string
          id?: string
          p256dh?: string
          updated_at?: string
          user_agent?: string | null
          user_id?: string
        }
        Relationships: []
      }
      ready_workout_config: {
        Row: {
          category_label: string
          created_at: string
          id: string
          is_circuit: boolean
          updated_at: string
          workout_name: string
        }
        ComputedFields: never
        Insert: {
          category_label: string
          created_at?: string
          id?: string
          is_circuit?: boolean
          updated_at?: string
          workout_name: string
        }
        Update: {
          category_label?: string
          created_at?: string
          id?: string
          is_circuit?: boolean
          updated_at?: string
          workout_name?: string
        }
        Relationships: []
      }
      recipes: {
        Row: {
          carbs_g_per_serving: number
          category: string | null
          created_at: string
          fat_g_per_serving: number
          id: string
          image_url: string | null
          ingredients: NonNullable<Json>
          instructions: string | null
          kcal_per_serving: number
          name: string
          protein_g_per_serving: number
          servings: number
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          carbs_g_per_serving?: number
          category?: string | null
          created_at?: string
          fat_g_per_serving?: number
          id?: string
          image_url?: string | null
          ingredients?: NonNullable<Json>
          instructions?: string | null
          kcal_per_serving?: number
          name: string
          protein_g_per_serving?: number
          servings?: number
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          carbs_g_per_serving?: number
          category?: string | null
          created_at?: string
          fat_g_per_serving?: number
          id?: string
          image_url?: string | null
          ingredients?: NonNullable<Json>
          instructions?: string | null
          kcal_per_serving?: number
          name?: string
          protein_g_per_serving?: number
          servings?: number
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      saved_routes: {
        Row: {
          activity: string
          created_at: string
          distance_km: number
          elevation_gain_m: number | null
          elevation_loss_m: number | null
          id: string
          name: string
          paved_ratio: number | null
          points: NonNullable<Json>
          surfaces: string[]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          activity?: string
          created_at?: string
          distance_km: number
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          id?: string
          name: string
          paved_ratio?: number | null
          points: NonNullable<Json>
          surfaces?: string[]
          updated_at?: string
          user_id: string
        }
        Update: {
          activity?: string
          created_at?: string
          distance_km?: number
          elevation_gain_m?: number | null
          elevation_loss_m?: number | null
          id?: string
          name?: string
          paved_ratio?: number | null
          points?: NonNullable<Json>
          surfaces?: string[]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      saved_workouts: {
        Row: {
          created_at: string
          details: string
          id: string
          name: string
          tempo: string | null
          updated_at: string
          user_id: string
          visibility: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          details: string
          id?: string
          name: string
          tempo?: string | null
          updated_at?: string
          user_id: string
          visibility?: string
        }
        Update: {
          created_at?: string
          details?: string
          id?: string
          name?: string
          tempo?: string | null
          updated_at?: string
          user_id?: string
          visibility?: string
        }
        Relationships: []
      }
      social_post_comments: {
        Row: {
          comment: string
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          comment: string
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          comment?: string
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: []
      }
      social_post_images: {
        Row: {
          caption: string | null
          created_at: string
          id: string
          image_url: string
          post_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          id?: string
          image_url: string
          post_id: string
          sort_order?: number
        }
        Update: {
          caption?: string | null
          created_at?: string
          id?: string
          image_url?: string
          post_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "social_post_images_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      social_post_likes: {
        Row: {
          created_at: string
          id: string
          post_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          post_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          post_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_post_likes_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "social_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      social_posts: {
        Row: {
          caption: string | null
          created_at: string
          group_id: string | null
          id: string
          image_url: string | null
          pinned: boolean
          user_id: string
          visibility: string
          workout_day: string | null
          workout_week: number | null
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          image_url?: string | null
          pinned?: boolean
          user_id: string
          visibility?: string
          workout_day?: string | null
          workout_week?: number | null
        }
        Update: {
          caption?: string | null
          created_at?: string
          group_id?: string | null
          id?: string
          image_url?: string | null
          pinned?: boolean
          user_id?: string
          visibility?: string
          workout_day?: string | null
          workout_week?: number | null
        }
        Relationships: []
      }
      suggestion_replies: {
        Row: {
          author_id: string
          created_at: string
          id: string
          message: string
          suggestion_id: string
        }
        ComputedFields: never
        Insert: {
          author_id: string
          created_at?: string
          id?: string
          message: string
          suggestion_id: string
        }
        Update: {
          author_id?: string
          created_at?: string
          id?: string
          message?: string
          suggestion_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "suggestion_replies_suggestion_id_fkey"
            columns: ["suggestion_id"]
            isOneToOne: false
            referencedRelation: "suggestions"
            referencedColumns: ["id"]
          },
        ]
      }
      suggestions: {
        Row: {
          created_at: string
          handled_at: string | null
          handled_by: string | null
          id: string
          message: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          message: string
          user_id: string
        }
        Update: {
          created_at?: string
          handled_at?: string | null
          handled_by?: string | null
          id?: string
          message?: string
          user_id?: string
        }
        Relationships: []
      }
      support_messages: {
        Row: {
          admin_id: string | null
          created_at: string
          id: string
          is_from_admin: boolean
          message: string
          read: boolean
          user_id: string
        }
        ComputedFields: never
        Insert: {
          admin_id?: string | null
          created_at?: string
          id?: string
          is_from_admin?: boolean
          message: string
          read?: boolean
          user_id: string
        }
        Update: {
          admin_id?: string | null
          created_at?: string
          id?: string
          is_from_admin?: boolean
          message?: string
          read?: boolean
          user_id?: string
        }
        Relationships: []
      }
      tool_layout: {
        Row: {
          id: string
          section_order: NonNullable<Json>
          updated_at: string
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string
          section_order?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          id?: string
          section_order?: NonNullable<Json>
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: []
      }
      triathlon_plans: {
        Row: {
          bike_km_week: number
          bike_level: string
          created_at: string
          duration_weeks: number | null
          goal_type: string
          id: string
          include_strength: boolean
          is_active: boolean
          long_session_days: string[]
          race_date: string | null
          run_km_week: number
          run_level: string
          sessions_per_week: number
          start_date: string
          swim_km_week: number
          swim_level: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          bike_km_week?: number
          bike_level?: string
          created_at?: string
          duration_weeks?: number | null
          goal_type?: string
          id?: string
          include_strength?: boolean
          is_active?: boolean
          long_session_days?: string[]
          race_date?: string | null
          run_km_week?: number
          run_level?: string
          sessions_per_week?: number
          start_date?: string
          swim_km_week?: number
          swim_level?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          bike_km_week?: number
          bike_level?: string
          created_at?: string
          duration_weeks?: number | null
          goal_type?: string
          id?: string
          include_strength?: boolean
          is_active?: boolean
          long_session_days?: string[]
          race_date?: string | null
          run_km_week?: number
          run_level?: string
          sessions_per_week?: number
          start_date?: string
          swim_km_week?: number
          swim_level?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      triathlon_session_logs: {
        Row: {
          created_at: string
          felt: string
          had_pain: boolean
          id: string
          notes: string | null
          pain_area: string | null
          pain_level: number | null
          session_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          felt?: string
          had_pain?: boolean
          id?: string
          notes?: string | null
          pain_area?: string | null
          pain_level?: number | null
          session_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          felt?: string
          had_pain?: boolean
          id?: string
          notes?: string | null
          pain_area?: string | null
          pain_level?: number | null
          session_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "triathlon_session_logs_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "triathlon_sessions"
            referencedColumns: ["id"]
          },
        ]
      }
      triathlon_sessions: {
        Row: {
          completed: boolean
          completed_at: string | null
          created_at: string
          day_of_week: string
          description: string
          discipline: string
          distance_km: number
          duration_min: number
          id: string
          intensity: string
          is_long_session: boolean
          plan_id: string
          session_date: string
          updated_at: string
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          completed_at?: string | null
          created_at?: string
          day_of_week?: string
          description?: string
          discipline?: string
          distance_km?: number
          duration_min?: number
          id?: string
          intensity?: string
          is_long_session?: boolean
          plan_id: string
          session_date: string
          updated_at?: string
          user_id: string
          week?: number
        }
        Update: {
          completed?: boolean
          completed_at?: string | null
          created_at?: string
          day_of_week?: string
          description?: string
          discipline?: string
          distance_km?: number
          duration_min?: number
          id?: string
          intensity?: string
          is_long_session?: boolean
          plan_id?: string
          session_date?: string
          updated_at?: string
          user_id?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "triathlon_sessions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "triathlon_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_achievements: {
        Row: {
          achievement_id: string
          id: string
          unlocked_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          achievement_id: string
          id?: string
          unlocked_at?: string
          user_id: string
        }
        Update: {
          achievement_id?: string
          id?: string
          unlocked_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_emails: {
        Row: {
          created_at: string
          email: string
          id: string
          stripe_customer_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id?: string
          stripe_customer_id?: string | null
          user_id: string
        }
        Update: {
          created_at?: string
          email?: string
          id?: string
          stripe_customer_id?: string | null
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vapid_keys: {
        Row: {
          created_at: string
          id: number
          private_key: string
          public_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          private_key: string
          public_key: string
        }
        Update: {
          created_at?: string
          id?: number
          private_key?: string
          public_key?: string
        }
        Relationships: []
      }
      water_logs: {
        Row: {
          amount_ml: number
          id: string
          log_date: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_ml?: number
          id?: string
          log_date: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_ml?: number
          id?: string
          log_date?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      weekly_reports: {
        Row: {
          created_at: string
          id: string
          pass_count: number
          pr_count: number
          prev_distance_km: number
          prev_pass_count: number
          prev_tons: number
          sessions: NonNullable<Json>
          summary: string
          total_distance_km: number
          total_tons: number
          user_id: string
          week_end: string
          week_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          pass_count?: number
          pr_count?: number
          prev_distance_km?: number
          prev_pass_count?: number
          prev_tons?: number
          sessions?: NonNullable<Json>
          summary?: string
          total_distance_km?: number
          total_tons?: number
          user_id: string
          week_end: string
          week_start: string
        }
        Update: {
          created_at?: string
          id?: string
          pass_count?: number
          pr_count?: number
          prev_distance_km?: number
          prev_pass_count?: number
          prev_tons?: number
          sessions?: NonNullable<Json>
          summary?: string
          total_distance_km?: number
          total_tons?: number
          user_id?: string
          week_end?: string
          week_start?: string
        }
        Relationships: []
      }
      workout_cheers: {
        Row: {
          created_at: string
          emoji: string
          from_user_id: string
          id: string
          to_user_id: string
          workout_day: string | null
          workout_week: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emoji?: string
          from_user_id: string
          id?: string
          to_user_id: string
          workout_day?: string | null
          workout_week?: number | null
        }
        Update: {
          created_at?: string
          emoji?: string
          from_user_id?: string
          id?: string
          to_user_id?: string
          workout_day?: string | null
          workout_week?: number | null
        }
        Relationships: []
      }
      workout_comments: {
        Row: {
          author_id: string
          comment: string
          created_at: string
          day: string
          id: string
          plan_id: string | null
          target_user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          author_id: string
          comment: string
          created_at?: string
          day: string
          id?: string
          plan_id?: string | null
          target_user_id: string
          week: number
        }
        Update: {
          author_id?: string
          comment?: string
          created_at?: string
          day?: string
          id?: string
          plan_id?: string | null
          target_user_id?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_comments_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_completions: {
        Row: {
          day: string
          done: boolean
          id: string
          logged_distance_km: number | null
          logged_pulse: number | null
          logged_tempo: string | null
          logged_weights: Json | null
          skipped: boolean
          updated_at: string
          user_comment: string | null
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          day: string
          done?: boolean
          id?: string
          logged_distance_km?: number | null
          logged_pulse?: number | null
          logged_tempo?: string | null
          logged_weights?: Json | null
          skipped?: boolean
          updated_at?: string
          user_comment?: string | null
          user_id: string
          week: number
        }
        Update: {
          day?: string
          done?: boolean
          id?: string
          logged_distance_km?: number | null
          logged_pulse?: number | null
          logged_tempo?: string | null
          logged_weights?: Json | null
          skipped?: boolean
          updated_at?: string
          user_comment?: string | null
          user_id?: string
          week?: number
        }
        Relationships: []
      }
      workout_likes: {
        Row: {
          created_at: string
          day: string
          id: string
          plan_id: string | null
          target_user_id: string
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          id?: string
          plan_id?: string | null
          target_user_id: string
          user_id: string
          week: number
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          plan_id?: string | null
          target_user_id?: string
          user_id?: string
          week?: number
        }
        Relationships: [
          {
            foreignKeyName: "workout_likes_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "workout_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      workout_plans: {
        Row: {
          created_at: string
          day: string
          details: string
          id: string
          is_circuit: boolean
          session_name: string
          sparring_reference: Json | null
          tempo: string | null
          updated_at: string
          user_id: string
          week: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          details?: string
          id?: string
          is_circuit?: boolean
          session_name?: string
          sparring_reference?: Json | null
          tempo?: string | null
          updated_at?: string
          user_id: string
          week: number
        }
        Update: {
          created_at?: string
          day?: string
          details?: string
          id?: string
          is_circuit?: boolean
          session_name?: string
          sparring_reference?: Json | null
          tempo?: string | null
          updated_at?: string
          user_id?: string
          week?: number
        }
        Relationships: []
      }
      workout_reminders: {
        Row: {
          created_at: string
          enabled: boolean
          id: string
          reminder_time: string
          timezone: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          enabled?: boolean
          id?: string
          reminder_time?: string
          timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          enabled?: boolean
          id?: string
          reminder_time?: string
          timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      workout_summaries: {
        Row: {
          comment: string
          created_at: string
          day: string
          facts: NonNullable<Json>
          id: string
          session_key: string
          source: string
          tip: string
          updated_at: string
          user_id: string
          week: number
          workout_date: string | null
        }
        ComputedFields: never
        Insert: {
          comment: string
          created_at?: string
          day: string
          facts: NonNullable<Json>
          id?: string
          session_key: string
          source?: string
          tip: string
          updated_at?: string
          user_id: string
          week: number
          workout_date?: string | null
        }
        Update: {
          comment?: string
          created_at?: string
          day?: string
          facts?: NonNullable<Json>
          id?: string
          session_key?: string
          source?: string
          tip?: string
          updated_at?: string
          user_id?: string
          week?: number
          workout_date?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_merge_exercises: {
        Args: { p_from: string[]; p_to: string }
        Returns: Json
      }
      admin_rescale_recipe_food_units: {
        Args: { p_food_id: string; p_piece_ratio: number; p_vol_ratio: number }
        Returns: number
      }
      admin_set_user_access: {
        Args: {
          _honorary: boolean
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      archive_current_workouts: {
        Args: { p_include_singles?: boolean }
        Returns: Json
      }
      are_blocked: { Args: { _a: string; _b: string }; Returns: boolean }
      bump_food_usage: {
        Args: { p_food_id: string; p_source: string }
        Returns: undefined
      }
      cache_off_food: {
        Args: {
          p_barcode: string
          p_brand: string
          p_carbs: number
          p_fat: number
          p_fiber?: number
          p_kcal: number
          p_name: string
          p_nova?: number
          p_protein: number
          p_sugar?: number
        }
        Returns: string
      }
      can_read_social_image: { Args: { object_name: string }; Returns: boolean }
      can_view_post: { Args: { _post_id: string }; Returns: boolean }
      complete_forced_password_change: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      count_implausible_sets: { Args: { lw: Json }; Returns: number }
      create_voluntary_challenge: {
        Args: {
          _end: string
          _friends: string[]
          _metric: string
          _start: string
          _title: string
        }
        Returns: string
      }
      create_workout_sparring: { Args: { _post_id: string }; Returns: string }
      get_event_group_member_counts: {
        Args: Record<PropertyKey, never>
        Returns: {
          group_id: string
          member_count: number
        }[]
      }
      get_inactive_users_for_nudge: {
        Args: { cutoff_date: string }
        Returns: {
          user_id: string
        }[]
      }
      get_leaderboard: {
        Args: { filter_month?: number; filter_year: number }
        Returns: {
          avatar_url: string
          done_count: number
          is_honorary: boolean
          nickname: string
          user_id: string
        }[]
      }
      get_my_access_status: {
        Args: Record<PropertyKey, never>
        Returns: {
          is_honorary: boolean
          must_change_password: boolean
          nickname: string
          role: Database["public"]["Enums"]["app_role"]
          theme: string
        }[]
      }
      get_suggested_friends: {
        Args: { requesting_user_id: string }
        Returns: {
          mutual_count: number
          nickname: string
          user_id: string
        }[]
      }
      get_suggestion_nicknames: {
        Args: { user_ids: string[] }
        Returns: {
          nickname: string
          user_id: string
        }[]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_challenge_participant: {
        Args: { _challenge_id: string; _user_id: string }
        Returns: boolean
      }
      is_chat_group_admin: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_chat_group_member: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_event_group_member: {
        Args: { _group_id: string; _user_id: string }
        Returns: boolean
      }
      is_honorary_member: { Args: { _user_id: string }; Returns: boolean }
      is_jonne: { Args: Record<PropertyKey, never>; Returns: boolean }
      off_food_ok: {
        Args: {
          p_c: number
          p_f: number
          p_kcal: number
          p_name: string
          p_p: number
        }
        Returns: boolean
      }
      pp_are_friends: { Args: { _a: string; _b: string }; Returns: boolean }
      pp_owns_photo: {
        Args: { _photo: string; _uid: string }
        Returns: boolean
      }
      pp_path_shared_with: {
        Args: { _path: string; _uid: string }
        Returns: boolean
      }
      pp_shared_with: {
        Args: { _photo: string; _uid: string }
        Returns: boolean
      }
      process_referral: {
        Args: { referral_code_input: string }
        Returns: boolean
      }
      purchase_avatar_item: { Args: { p_item_id: string }; Returns: boolean }
      relock_achievements: { Args: { p_ids: string[] }; Returns: number }
      resolve_login_user: { Args: { _login: string }; Returns: string }
      search_users_by_nickname: {
        Args: { requesting_user_id: string; search_term: string }
        Returns: {
          nickname: string
          user_id: string
        }[]
      }
      shares_plan_with_friends: { Args: { _user_id: string }; Returns: boolean }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      voluntary_challenge_standings: {
        Args: { _challenge: string }
        Returns: {
          nickname: string
          user_id: string
          value: number
        }[]
      }
    }
    Enums: {
      app_role: "admin" | "member"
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
      app_role: ["admin", "member"],
    },
  },
} as const
