-- =====================================================================
--  Etapa 4: ajuda. A data da última alteração passa a ser verdadeira.
--
--  `updated_at` de insumos e fichas_tecnicas nunca mudava depois da criação.
--  Com o gatilho, o app sabe dizer "Faz 30 dias que você não confere seus
--  preços de compra".
--
--  ADITIVA: CREATE FUNCTION e CREATE TRIGGER. Nenhuma linha existente é
--  alterada. Idempotente.
--
--  O número do WhatsApp (`whatsapp_ajuda`), o convite (`convite_gestao`) e
--  os vídeos (`tutorial_videos`) são preenchidos no /admin: sem eles, o
--  botão, o convite e o "Ver em vídeo" não aparecem.
-- =====================================================================

create or replace function public.marcar_alteracao()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- `custo_por_unidade` é gerada: num gatilho BEFORE ainda não foi calculada.
  if to_jsonb(new) - 'updated_at' - 'custo_por_unidade'
     is distinct from to_jsonb(old) - 'updated_at' - 'custo_por_unidade' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

comment on function public.marcar_alteracao() is 'gatilho: updated_at = agora, só quando algo mudou de verdade';

revoke all on function public.marcar_alteracao() from public, anon, authenticated;

create or replace trigger trg_insumos_alteracao
  before update on public.insumos
  for each row execute function public.marcar_alteracao();

create or replace trigger trg_fichas_alteracao
  before update on public.fichas_tecnicas
  for each row execute function public.marcar_alteracao();
