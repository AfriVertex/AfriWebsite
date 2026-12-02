-- ============================================================================
-- AfriVertex Solutions — Multi-AI Platform Relational Schema (Stage 2–4 Upgrade)
-- Target: PostgreSQL 15+ / Supabase (Optional upgrade from JSON store)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Accounts & Workspaces
CREATE TABLE IF NOT EXISTS public.ai_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  organization TEXT NOT NULL DEFAULT 'AfriVertex Workspace',
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'business_admin', 'admin')),
  plan TEXT NOT NULL DEFAULT 'starter' CHECK (plan IN ('starter', 'pro', 'enterprise')),
  daily_limit INTEGER NOT NULL DEFAULT 25,
  preferences JSONB NOT NULL DEFAULT '{"tone":"conversational","language":"English","humanizePolish":true,"preferredProvider":"auto"}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Private Business AI Assistants
CREATE TABLE IF NOT EXISTS public.ai_business_assistants (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL DEFAULT 'public',
  owner_id UUID REFERENCES public.ai_users(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  description TEXT,
  collection_filter TEXT NOT NULL DEFAULT 'all',
  preferred_provider TEXT NOT NULL DEFAULT 'auto',
  default_tone TEXT NOT NULL DEFAULT 'conversational',
  system_instructions TEXT NOT NULL,
  is_builtin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. AfriVertex Knowledge Center Documents
CREATE TABLE IF NOT EXISTS public.ai_knowledge_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id TEXT NOT NULL DEFAULT 'public',
  owner_id UUID REFERENCES public.ai_users(id) ON DELETE SET NULL,
  collection TEXT NOT NULL DEFAULT 'Company Policies & Manuals',
  title TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'upload',
  content TEXT NOT NULL,
  char_count INTEGER NOT NULL DEFAULT 0,
  chunk_count INTEGER NOT NULL DEFAULT 1,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Conversations & Persistent History
CREATE TABLE IF NOT EXISTS public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.ai_users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ai_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
  provider TEXT,
  model TEXT,
  content TEXT NOT NULL,
  citations JSONB DEFAULT '[]'::jsonb,
  council_payload JSONB,
  simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Usage Telemetry & Billing Meter
CREATE TABLE IF NOT EXISTS public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.ai_users(id) ON DELETE SET NULL,
  workspace_id TEXT NOT NULL DEFAULT 'public',
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  mode TEXT NOT NULL,
  capability TEXT,
  estimated_tokens INTEGER NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  simulated BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Enterprise Security Audit Trail
CREATE TABLE IF NOT EXISTS public.ai_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id TEXT NOT NULL,
  actor_email TEXT,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'success',
  ip_address TEXT,
  details JSONB DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
