-- Revision chat messages for Design Review expand-screen edits.
-- Superseding an active concept to rejected frees the parallel-provider unique slot.

CREATE TABLE IF NOT EXISTS public.design_concept_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id UUID NOT NULL REFERENCES public.design_concepts(id) ON DELETE CASCADE,
  client_id UUID NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  body TEXT NOT NULL,
  created_by UUID REFERENCES auth.users(id),
  revision_concept_id UUID REFERENCES public.design_concepts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS design_concept_messages_concept_idx
  ON public.design_concept_messages (concept_id, created_at ASC);

CREATE INDEX IF NOT EXISTS design_concept_messages_client_idx
  ON public.design_concept_messages (client_id, created_at DESC);

CREATE INDEX IF NOT EXISTS design_concept_messages_revision_idx
  ON public.design_concept_messages (revision_concept_id)
  WHERE revision_concept_id IS NOT NULL;

ALTER TABLE public.design_concept_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY design_concept_messages_select ON public.design_concept_messages
  FOR SELECT TO authenticated
  USING (public.user_can_access_client(client_id));

CREATE POLICY design_concept_messages_write ON public.design_concept_messages
  FOR ALL TO authenticated
  USING (
    public.is_agency_admin()
    OR public.user_can_write_client(client_id)
    OR public.user_can_access_client(client_id)
  )
  WITH CHECK (
    public.is_agency_admin()
    OR public.user_can_write_client(client_id)
    OR public.user_can_access_client(client_id)
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.design_concept_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.design_concept_messages TO service_role;

COMMENT ON TABLE public.design_concept_messages IS
  'Chat thread for Design Review expand-screen revision requests (same AI provider).';
