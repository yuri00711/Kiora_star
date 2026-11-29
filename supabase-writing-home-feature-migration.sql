-- Apply after the CMS and writing-game-links migrations, then deploy editor-api
-- and the frontend that call save_writing.
begin;

lock table public.writings in share row exclusive mode;

-- Keep the lead article as shown by the legacy homepage when several rows were pinned.
with lead as (
    select id
    from public.writings
    where is_pinned and is_public and published_at <= now()
        and category in ('game_review', 'essay', 'dream')
    order by sort_order nulls last, published_at desc, id desc
    limit 1
)
update public.writings
set is_pinned = false
where is_pinned and not exists (select 1 from lead where lead.id = writings.id);

create unique index if not exists writings_single_home_pin
    on public.writings (is_pinned) where is_pinned;

create or replace function public.save_writing(p_id bigint, p_changes jsonb)
returns table (id bigint)
language plpgsql
security invoker
set search_path = ''
as $$
declare
    draft public.writings;
    saved_id bigint;
begin
    -- Serialize edits before taking any row locks so replacing the pin is atomic.
    perform pg_catalog.pg_advisory_xact_lock(492381, 1);

    if p_id is not null then
        select w.* into draft from public.writings as w where w.id = p_id for update;
        if not found then
            raise exception 'Writing not found' using errcode = 'P0002';
        end if;
    end if;

    draft := pg_catalog.jsonb_populate_record(draft, p_changes);
    draft.published_at := coalesce(draft.published_at, now());
    draft.tags := coalesce(draft.tags, '{}'::text[]);
    draft.is_public := coalesce(draft.is_public, true);
    draft.is_pinned := coalesce(draft.is_pinned, false)
        and draft.is_public and draft.published_at <= now()
        and coalesce(draft.category in ('game_review', 'essay', 'dream'), false);

    if draft.is_pinned then
        update public.writings as previous
        set is_pinned = false
        where previous.is_pinned and previous.id is distinct from p_id;
    end if;

    if p_id is null then
        insert into public.writings as w
            (title, subtitle, body, category, published_at, cover_url, tags,
             is_pinned, is_public, excerpt, sort_order, game_id)
        values
            (draft.title, draft.subtitle, draft.body, draft.category, draft.published_at,
             draft.cover_url, draft.tags, draft.is_pinned, draft.is_public,
             draft.excerpt, draft.sort_order, draft.game_id)
        returning w.id into saved_id;
    else
        update public.writings as w
        set title = draft.title, subtitle = draft.subtitle, body = draft.body,
            category = draft.category, published_at = draft.published_at, cover_url = draft.cover_url,
            tags = draft.tags, is_pinned = draft.is_pinned, is_public = draft.is_public,
            excerpt = draft.excerpt, sort_order = draft.sort_order, game_id = draft.game_id
        where w.id = p_id
        returning w.id into saved_id;
    end if;

    if saved_id is null then
        raise exception 'Writing could not be saved' using errcode = '42501';
    end if;
    return query select saved_id;
end;
$$;

revoke all on function public.save_writing(bigint, jsonb) from public, anon;
grant execute on function public.save_writing(bigint, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;
