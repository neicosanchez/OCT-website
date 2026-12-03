-- E-Tala initial schema and row-level security.
-- Run this once in the Supabase SQL Editor. Do not place service-role keys in the browser.
-- This creates one initial school named "E-Tala School"; update its name after setup if needed.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create schema if not exists private;

do $$ begin
    create type public.account_type as enum ('student', 'teacher');
exception when duplicate_object then null;
end $$;

do $$ begin
    create type public.school_role as enum ('school_admin', 'adviser', 'head_teacher');
exception when duplicate_object then null;
end $$;

do $$ begin
    create type public.class_code_type as enum ('student', 'teacher');
exception when duplicate_object then null;
end $$;

do $$ begin
    create type public.review_status as enum ('pending', 'acknowledged', 'resolved');
exception when duplicate_object then null;
end $$;

create table if not exists public.schools (
    id uuid primary key default gen_random_uuid(),
    slug text not null unique,
    name text not null,
    created_at timestamptz not null default now()
);

insert into public.schools (slug, name)
values ('etala', 'E-Tala School')
on conflict (slug) do nothing;

create table if not exists public.profiles (
    user_id uuid primary key references auth.users(id) on delete cascade,
    account_type public.account_type not null,
    full_name text not null check (length(trim(full_name)) between 1 and 120),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.school_staff (
    school_id uuid not null references public.schools(id) on delete cascade,
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    role public.school_role not null,
    approved_by uuid references public.profiles(user_id) on delete set null,
    created_at timestamptz not null default now(),
    primary key (school_id, user_id, role)
);

create table if not exists public.teacher_access_requests (
    user_id uuid primary key references public.profiles(user_id) on delete cascade,
    school_id uuid not null references public.schools(id) on delete cascade,
    status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
    requested_role public.school_role not null check (requested_role in ('adviser', 'head_teacher')),
    approved_role public.school_role check (approved_role in ('adviser', 'head_teacher')),
    requested_at timestamptz not null default now(),
    reviewed_by uuid references public.profiles(user_id) on delete set null,
    reviewed_at timestamptz
);

create table if not exists public.classes (
    id uuid primary key default gen_random_uuid(),
    school_id uuid not null references public.schools(id) on delete restrict,
    name text not null check (length(trim(name)) between 1 and 80),
    grade_level text not null check (length(trim(grade_level)) between 1 and 40),
    section text check (section is null or length(trim(section)) between 1 and 60),
    adviser_id uuid not null references public.profiles(user_id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (school_id, grade_level, name, section)
);

create table if not exists public.subjects (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.classes(id) on delete cascade,
    name text not null check (length(trim(name)) between 1 and 80),
    created_at timestamptz not null default now(),
    unique (class_id, name),
    unique (id, class_id)
);

create table if not exists public.class_students (
    class_id uuid not null references public.classes(id) on delete cascade,
    student_id uuid not null references public.profiles(user_id) on delete cascade,
    joined_at timestamptz not null default now(),
    primary key (class_id, student_id),
    unique (student_id)
);

create table if not exists public.class_teacher_subjects (
    class_id uuid not null references public.classes(id) on delete cascade,
    subject_id uuid not null,
    teacher_id uuid not null references public.profiles(user_id) on delete cascade,
    assigned_by uuid not null references public.profiles(user_id) on delete restrict,
    assigned_at timestamptz not null default now(),
    primary key (class_id, subject_id, teacher_id),
    foreign key (subject_id, class_id) references public.subjects(id, class_id) on delete cascade
);

create table if not exists public.class_codes (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.classes(id) on delete cascade,
    code_type public.class_code_type not null,
    code_hash text not null unique,
    email_restriction text,
    expires_at timestamptz,
    use_limit integer check (use_limit is null or use_limit > 0),
    use_count integer not null default 0 check (use_count >= 0),
    revoked_at timestamptz,
    created_by uuid not null references public.profiles(user_id) on delete restrict,
    created_at timestamptz not null default now()
);

alter table public.class_codes
    drop constraint if exists class_codes_email_restriction_valid;
alter table public.class_codes
    add constraint class_codes_email_restriction_valid
    check (
        email_restriction is null
        or (
            length(email_restriction) between 3 and 254
            and email_restriction ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
        )
    );

create table if not exists public.class_code_subjects (
    code_id uuid not null references public.class_codes(id) on delete cascade,
    subject_id uuid not null references public.subjects(id) on delete cascade,
    primary key (code_id, subject_id)
);

create table if not exists public.grading_periods (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.classes(id) on delete cascade,
    name text not null check (length(trim(name)) between 1 and 80),
    starts_on date,
    ends_on date,
    created_by uuid not null references public.profiles(user_id) on delete restrict,
    created_at timestamptz not null default now(),
    check (starts_on is null or ends_on is null or starts_on <= ends_on),
    unique (class_id, name),
    unique (id, class_id)
);

create table if not exists public.classwork (
    id uuid primary key default gen_random_uuid(),
    class_id uuid not null references public.classes(id) on delete cascade,
    subject_id uuid not null,
    grading_period_id uuid,
    title text not null check (length(trim(title)) between 1 and 160),
    description text,
    due_at date,
    max_score numeric(8, 2) not null check (max_score > 0),
    passing_score numeric(8, 2) not null check (passing_score >= 0 and passing_score <= max_score),
    is_required boolean not null default true,
    created_by uuid not null references public.profiles(user_id) on delete restrict,
    updated_by uuid not null references public.profiles(user_id) on delete restrict,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    foreign key (subject_id, class_id) references public.subjects(id, class_id) on delete cascade,
    foreign key (grading_period_id, class_id) references public.grading_periods(id, class_id) on delete restrict
);

create table if not exists public.student_score_reports (
    classwork_id uuid not null references public.classwork(id) on delete cascade,
    student_id uuid not null references public.profiles(user_id) on delete cascade,
    score numeric(8, 2) not null check (score >= 0),
    note text check (note is null or length(note) <= 1000),
    updated_at timestamptz not null default now(),
    primary key (classwork_id, student_id)
);

create table if not exists public.official_scores (
    classwork_id uuid not null references public.classwork(id) on delete cascade,
    student_id uuid not null references public.profiles(user_id) on delete cascade,
    score numeric(8, 2) not null check (score >= 0),
    entered_by uuid references public.profiles(user_id) on delete set null,
    updated_by uuid references public.profiles(user_id) on delete set null,
    updated_at timestamptz not null default now(),
    primary key (classwork_id, student_id)
);

create table if not exists public.score_review_requests (
    id uuid primary key default gen_random_uuid(),
    classwork_id uuid not null,
    student_id uuid not null references public.profiles(user_id) on delete cascade,
    created_by uuid not null references public.profiles(user_id) on delete restrict,
    message text not null check (length(trim(message)) between 1 and 1000),
    status public.review_status not null default 'pending',
    student_response text check (student_response is null or length(student_response) <= 1000),
    created_at timestamptz not null default now(),
    acknowledged_at timestamptz,
    resolved_at timestamptz,
    foreign key (classwork_id, student_id) references public.student_score_reports(classwork_id, student_id) on delete cascade
);

create unique index if not exists score_review_one_pending_per_activity
    on public.score_review_requests (classwork_id, student_id)
    where status = 'pending';

create table if not exists public.notifications (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(user_id) on delete cascade,
    notification_type text not null check (notification_type in ('score_review')),
    message text not null check (length(trim(message)) between 1 and 1000),
    classwork_id uuid references public.classwork(id) on delete cascade,
    read_at timestamptz,
    created_at timestamptz not null default now()
);

create table if not exists public.official_score_audit (
    id bigint generated always as identity primary key,
    classwork_id uuid not null,
    student_id uuid not null references public.profiles(user_id) on delete cascade,
    old_score numeric(8, 2),
    new_score numeric(8, 2) not null,
    changed_by uuid references public.profiles(user_id) on delete set null,
    changed_at timestamptz not null default now(),
    foreign key (classwork_id, student_id) references public.official_scores(classwork_id, student_id) on delete cascade
);

create index if not exists classes_adviser_idx on public.classes (adviser_id);
create unique index if not exists classes_unique_section
    on public.classes (school_id, grade_level, name, coalesce(section, ''));
create index if not exists class_students_class_idx on public.class_students (class_id);
create index if not exists class_teacher_subjects_teacher_idx on public.class_teacher_subjects (teacher_id, class_id);
create index if not exists classwork_class_due_idx on public.classwork (class_id, due_at);
create index if not exists student_score_reports_student_idx on public.student_score_reports (student_id);
create index if not exists official_scores_student_idx on public.official_scores (student_id);
create index if not exists score_review_requests_student_idx on public.score_review_requests (student_id, status);
create index if not exists notifications_user_created_idx on public.notifications (user_id, created_at desc);

create or replace function private.has_school_role(
    p_school_id uuid,
    p_roles public.school_role[]
)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.school_staff ss
        where ss.school_id = p_school_id
          and ss.user_id = auth.uid()
          and ss.role = any (p_roles)
    );
$$;

create or replace function private.can_access_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.classes c
        where c.id = p_class_id
          and (
              c.adviser_id = auth.uid()
              or exists (
                  select 1 from public.class_students cs
                  where cs.class_id = c.id and cs.student_id = auth.uid()
              )
              or exists (
                  select 1 from public.class_teacher_subjects cts
                  where cts.class_id = c.id and cts.teacher_id = auth.uid()
              )
              or private.has_school_role(
                  c.school_id,
                  array['head_teacher']::public.school_role[]
              )
          )
    );
$$;

create or replace function private.can_manage_class(p_class_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.classes c
        where c.id = p_class_id
          and c.adviser_id = auth.uid()
    );
$$;

create or replace function private.can_create_class(p_school_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select private.has_school_role(
        p_school_id,
        array['adviser']::public.school_role[]
    );
$$;

create or replace function private.can_manage_subject(p_class_id uuid, p_subject_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.classes c
        where c.id = p_class_id
          and (
              c.adviser_id = auth.uid()
              or exists (
                  select 1
                  from public.class_teacher_subjects cts
                  where cts.class_id = c.id
                    and cts.subject_id = p_subject_id
                    and cts.teacher_id = auth.uid()
              )
          )
    );
$$;

create or replace function private.can_view_classwork(p_class_id uuid, p_subject_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.classes c
        where c.id = p_class_id
          and (
              exists (
                  select 1 from public.class_students cs
                  where cs.class_id = c.id and cs.student_id = auth.uid()
              )
              or c.adviser_id = auth.uid()
              or exists (
                  select 1 from public.class_teacher_subjects cts
                  where cts.class_id = c.id
                    and cts.subject_id = p_subject_id
                    and cts.teacher_id = auth.uid()
              )
              or private.has_school_role(
                  c.school_id,
                  array['head_teacher']::public.school_role[]
              )
          )
    );
$$;

create or replace function private.can_view_profile(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select p_user_id = auth.uid()
        or exists (
            select 1
            from public.classes c
            where private.can_access_class(c.id)
              and (
                  c.adviser_id = p_user_id
                  or exists (
                      select 1 from public.class_students cs
                      where cs.class_id = c.id and cs.student_id = p_user_id
                  )
                  or exists (
                      select 1 from public.class_teacher_subjects cts
                      where cts.class_id = c.id and cts.teacher_id = p_user_id
                  )
              )
        )
        or exists (
            select 1
            from public.school_staff ss
            join public.teacher_access_requests tar
              on tar.school_id = ss.school_id
             and tar.user_id = p_user_id
            where ss.user_id = auth.uid()
              and ss.role = 'school_admin'
        )
        or exists (
            select 1
            from public.school_staff admin
            join public.school_staff staff
              on staff.school_id = admin.school_id
             and staff.user_id = p_user_id
            where admin.user_id = auth.uid()
              and admin.role = 'school_admin'
        );
$$;

create or replace function private.can_view_score(p_classwork_id uuid, p_student_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.classwork cw
        join public.classes c on c.id = cw.class_id
        where cw.id = p_classwork_id
          and (
              (
                  p_student_id = auth.uid()
                  and exists (
                      select 1 from public.class_students cs
                      where cs.class_id = c.id and cs.student_id = auth.uid()
                  )
              )
              or private.can_manage_subject(cw.class_id, cw.subject_id)
              or private.has_school_role(
                  c.school_id,
                  array['head_teacher']::public.school_role[]
              )
          )
    );
$$;

create or replace function private.can_write_official_score(p_classwork_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public, auth, private
as $$
    select exists (
        select 1
        from public.classwork cw
        where cw.id = p_classwork_id
          and private.can_manage_subject(cw.class_id, cw.subject_id)
    );
$$;

create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, public, private
as $$
begin
    new.updated_at := now();
    return new;
end;
$$;

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
    v_account_type public.account_type;
    v_full_name text;
begin
    if new.raw_user_meta_data ->> 'account_type' = 'student' then
        v_account_type := 'student';
    elsif new.raw_user_meta_data ->> 'account_type' = 'teacher' then
        v_account_type := 'teacher';
    else
        raise exception using
            errcode = '22023',
            message = 'Choose student or teacher when creating an account.';
    end if;

    v_full_name := trim(coalesce(new.raw_user_meta_data ->> 'full_name', ''));
    if length(v_full_name) not between 1 and 120 then
        raise exception using
            errcode = '22023',
            message = 'Enter a name between 1 and 120 characters.';
    end if;

    insert into public.profiles (user_id, account_type, full_name)
    values (new.id, v_account_type, v_full_name)
    on conflict (user_id) do nothing;

    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_auth_user();

create or replace function public.create_adviser_class(
    p_name text,
    p_grade_level text,
    p_section text,
    p_subjects text[]
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private, extensions
as $$
declare
    v_school_id uuid;
    v_class_id uuid;
    v_code text;
    v_subject_count integer;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Sign in before creating a class.';
    end if;

    select s.id into v_school_id
    from public.schools s
    where s.slug = 'etala';

    if v_school_id is null or not private.can_create_class(v_school_id) then
        raise exception using errcode = '42501', message = 'Only an approved adviser can create a class.';
    end if;

    if length(trim(coalesce(p_name, ''))) not between 1 and 80
       or length(trim(coalesce(p_grade_level, ''))) not between 1 and 40 then
        raise exception using errcode = '22023', message = 'Enter a class name and grade level.';
    end if;

    select count(distinct trim(subject_name))
    into v_subject_count
    from unnest(coalesce(p_subjects, array[]::text[])) as subject_name
    where length(trim(subject_name)) between 1 and 80;

    if v_subject_count < 1 or v_subject_count > 20 then
        raise exception using errcode = '22023', message = 'Add between 1 and 20 valid subjects.';
    end if;

    insert into public.classes (school_id, name, grade_level, section, adviser_id)
    values (
        v_school_id,
        trim(p_name),
        trim(p_grade_level),
        nullif(trim(coalesce(p_section, '')), ''),
        auth.uid()
    )
    returning id into v_class_id;

    insert into public.subjects (class_id, name)
    select v_class_id, normalized.name
    from (
        select distinct trim(subject_name) as name
        from unnest(coalesce(p_subjects, array[]::text[])) as subject_name
        where length(trim(subject_name)) between 1 and 80
    ) normalized;

    insert into public.class_teacher_subjects (class_id, subject_id, teacher_id, assigned_by)
    select v_class_id, s.id, auth.uid(), auth.uid()
    from public.subjects s
    where s.class_id = v_class_id;

    v_code := upper(replace(gen_random_uuid()::text, '-', ''));
    insert into public.class_codes (class_id, code_type, code_hash, created_by)
    values (
        v_class_id,
        'student',
        encode(extensions.digest(convert_to(v_code, 'UTF8'), 'sha256'), 'hex'),
        auth.uid()
    );

    return jsonb_build_object('class_id', v_class_id, 'student_code', v_code);
end;
$$;

create or replace function public.join_class_by_code(p_code text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private, extensions
as $$
declare
    v_code_id uuid;
    v_class_id uuid;
    v_expires_at timestamptz;
    v_revoked_at timestamptz;
    v_use_limit integer;
    v_use_count integer;
    v_student_type public.account_type;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Sign in before joining a class.';
    end if;

    select p.account_type into v_student_type
    from public.profiles p
    where p.user_id = auth.uid();

    if v_student_type is distinct from 'student' then
        raise exception using errcode = '42501', message = 'Only student accounts can use a student class code.';
    end if;

    if length(trim(coalesce(p_code, ''))) not between 8 and 64 then
        raise exception using errcode = '22023', message = 'Enter a valid class code.';
    end if;

    select cc.id, cc.class_id, cc.expires_at, cc.revoked_at, cc.use_limit, cc.use_count
    into v_code_id, v_class_id, v_expires_at, v_revoked_at, v_use_limit, v_use_count
    from public.class_codes cc
    where cc.code_type = 'student'
      and cc.code_hash = encode(
          extensions.digest(convert_to(upper(trim(p_code)), 'UTF8'), 'sha256'),
          'hex'
      )
    for update;

    if v_code_id is null or v_revoked_at is not null then
        raise exception using errcode = '22023', message = 'That class code is invalid or has been revoked.';
    end if;
    if v_expires_at is not null and v_expires_at <= now() then
        raise exception using errcode = '22023', message = 'That class code has expired.';
    end if;
    if v_use_limit is not null and v_use_count >= v_use_limit then
        raise exception using errcode = '22023', message = 'That class code has already been used.';
    end if;
    if exists (select 1 from public.class_students cs where cs.student_id = auth.uid()) then
        raise exception using errcode = '23505', message = 'Your account already belongs to a class.';
    end if;

    insert into public.class_students (class_id, student_id)
    values (v_class_id, auth.uid());

    update public.class_codes
    set use_count = use_count + 1
    where id = v_code_id;

    return v_class_id;
end;
$$;

create or replace function public.rotate_student_class_code(p_class_id uuid)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private, extensions
as $$
declare
    v_code text;
begin
    if auth.uid() is null or not private.can_manage_class(p_class_id) then
        raise exception using errcode = '42501', message = 'Only the class adviser can rotate this class code.';
    end if;

    update public.class_codes
    set revoked_at = now()
    where class_id = p_class_id
      and code_type = 'student'
      and revoked_at is null;

    v_code := upper(replace(gen_random_uuid()::text, '-', ''));
    insert into public.class_codes (class_id, code_type, code_hash, created_by)
    values (
        p_class_id,
        'student',
        encode(extensions.digest(convert_to(v_code, 'UTF8'), 'sha256'), 'hex'),
        auth.uid()
    );
    return v_code;
end;
$$;

create or replace function public.create_teacher_invitation(
    p_class_id uuid,
    p_subject_ids uuid[],
    p_teacher_email text
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private, extensions
as $$
declare
    v_code_id uuid;
    v_code text;
    v_email text;
    v_subject_count integer;
begin
    if auth.uid() is null or not private.can_manage_class(p_class_id) then
        raise exception using errcode = '42501', message = 'Only the adviser can invite a subject teacher.';
    end if;
    if cardinality(coalesce(p_subject_ids, array[]::uuid[])) < 1 then
        raise exception using errcode = '22023', message = 'Select at least one subject.';
    end if;

    select count(distinct s.id)
    into v_subject_count
    from public.subjects s
    where s.class_id = p_class_id
      and s.id = any(p_subject_ids);

    if v_subject_count <> cardinality(p_subject_ids) then
        raise exception using errcode = '22023', message = 'One or more selected subjects do not belong to this class.';
    end if;

    v_email := nullif(lower(trim(coalesce(p_teacher_email, ''))), '');
    if v_email is not null
       and (
           length(v_email) > 254
           or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
       ) then
        raise exception using errcode = '22023', message = 'Enter a valid teacher email address.';
    end if;
    v_code := upper(replace(gen_random_uuid()::text, '-', ''));

    insert into public.class_codes (
        class_id, code_type, code_hash, email_restriction, expires_at, use_limit, created_by
    )
    values (
        p_class_id,
        'teacher',
        encode(extensions.digest(convert_to(v_code, 'UTF8'), 'sha256'), 'hex'),
        v_email,
        now() + interval '7 days',
        1,
        auth.uid()
    )
    returning id into v_code_id;

    insert into public.class_code_subjects (code_id, subject_id)
    select v_code_id, unnest(p_subject_ids);

    return v_code;
end;
$$;

create or replace function public.accept_teacher_invitation(p_code text)
returns uuid
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private, extensions
as $$
declare
    v_code_id uuid;
    v_class_id uuid;
    v_email_restriction text;
    v_expires_at timestamptz;
    v_revoked_at timestamptz;
    v_use_limit integer;
    v_use_count integer;
    v_teacher_type public.account_type;
    v_auth_email text;
    v_email_confirmed boolean;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Sign in before accepting a teacher invitation.';
    end if;

    select p.account_type, lower(u.email), u.email_confirmed_at is not null
    into v_teacher_type, v_auth_email, v_email_confirmed
    from public.profiles p
    join auth.users u on u.id = p.user_id
    where p.user_id = auth.uid();

    if v_teacher_type is distinct from 'teacher' then
        raise exception using errcode = '42501', message = 'Only teacher accounts can use a teacher invitation.';
    end if;
    if length(trim(coalesce(p_code, ''))) not between 8 and 64 then
        raise exception using errcode = '22023', message = 'Enter a valid teacher invitation code.';
    end if;

    select cc.id, cc.class_id, cc.email_restriction, cc.expires_at, cc.revoked_at, cc.use_limit, cc.use_count
    into v_code_id, v_class_id, v_email_restriction, v_expires_at, v_revoked_at, v_use_limit, v_use_count
    from public.class_codes cc
    where cc.code_type = 'teacher'
      and cc.code_hash = encode(
          extensions.digest(convert_to(upper(trim(coalesce(p_code, ''))), 'UTF8'), 'sha256'),
          'hex'
      )
    for update;

    if v_code_id is null or v_revoked_at is not null then
        raise exception using errcode = '22023', message = 'That teacher invitation is invalid or has been revoked.';
    end if;
    if v_expires_at is not null and v_expires_at <= now() then
        raise exception using errcode = '22023', message = 'That teacher invitation has expired.';
    end if;
    if v_use_limit is not null and v_use_count >= v_use_limit then
        raise exception using errcode = '22023', message = 'That teacher invitation has already been used.';
    end if;
    if v_email_restriction is not null and v_email_restriction is distinct from v_auth_email then
        raise exception using errcode = '42501', message = 'This invitation is for a different teacher email address.';
    end if;
    if v_email_restriction is not null and not v_email_confirmed then
        raise exception using errcode = '42501', message = 'Confirm your teacher account email before using this restricted invitation.';
    end if;

    insert into public.class_teacher_subjects (class_id, subject_id, teacher_id, assigned_by)
    select v_class_id, ccs.subject_id, auth.uid(), cc.created_by
    from public.class_codes cc
    join public.class_code_subjects ccs on ccs.code_id = cc.id
    where cc.id = v_code_id
    on conflict (class_id, subject_id, teacher_id) do nothing;

    update public.class_codes
    set use_count = use_count + 1
    where id = v_code_id;

    return v_class_id;
end;
$$;

create or replace function public.request_teacher_access(p_role public.school_role)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
    v_school_id uuid;
    v_account_type public.account_type;
    v_request_status text;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Sign in before requesting a school role.';
    end if;
    if p_role is null or p_role not in ('adviser', 'head_teacher') then
        raise exception using errcode = '22023', message = 'Request Adviser or Head Teacher access.';
    end if;

    select p.account_type into v_account_type
    from public.profiles p
    where p.user_id = auth.uid();
    if v_account_type is distinct from 'teacher' then
        raise exception using errcode = '42501', message = 'Only teacher accounts can request a school role.';
    end if;

    select s.id into v_school_id
    from public.schools s
    where s.slug = 'etala';
    if v_school_id is null then
        raise exception using errcode = 'P0002', message = 'The E-Tala school is not configured.';
    end if;

    select tar.status into v_request_status
    from public.teacher_access_requests tar
    where tar.user_id = auth.uid()
    for update;

    if found then
        if v_request_status = 'pending' then
            raise exception using errcode = '22023', message = 'Your school role request is already pending.';
        end if;
        if v_request_status = 'approved' then
            raise exception using errcode = '22023', message = 'Your school role request has already been approved.';
        end if;

        update public.teacher_access_requests
        set school_id = v_school_id,
            status = 'pending',
            requested_role = p_role,
            approved_role = null,
            requested_at = now(),
            reviewed_by = null,
            reviewed_at = null
        where user_id = auth.uid();
    else
        insert into public.teacher_access_requests (user_id, school_id, requested_role)
        values (auth.uid(), v_school_id, p_role);
    end if;
end;
$$;

create or replace function public.review_teacher_access_request(
    p_user_id uuid,
    p_decision text,
    p_role public.school_role default null
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, auth, private
as $$
declare
    v_school_id uuid;
    v_request_status text;
    v_account_type public.account_type;
begin
    if auth.uid() is null then
        raise exception using errcode = '42501', message = 'Sign in before reviewing teacher access.';
    end if;

    select tar.school_id, tar.status
    into v_school_id, v_request_status
    from public.teacher_access_requests tar
    where tar.user_id = p_user_id
    for update;

    if v_school_id is null then
        raise exception using errcode = 'P0002', message = 'That teacher access request could not be found.';
    end if;
    if not private.has_school_role(v_school_id, array['school_admin']::public.school_role[]) then
        raise exception using errcode = '42501', message = 'Only a school administrator can review teacher access.';
    end if;
    if p_user_id = auth.uid() then
        raise exception using errcode = '42501', message = 'A school administrator cannot approve their own teacher role.';
    end if;
    if v_request_status <> 'pending' then
        raise exception using errcode = '22023', message = 'This teacher access request has already been reviewed.';
    end if;

    select p.account_type into v_account_type
    from public.profiles p
    where p.user_id = p_user_id;

    if v_account_type is distinct from 'teacher' then
        raise exception using errcode = '22023', message = 'Only a teacher account can receive a teacher role.';
    end if;

    if p_decision = 'approved' then
        if p_role is null or p_role not in ('adviser', 'head_teacher') then
            raise exception using errcode = '22023', message = 'Choose Adviser or Head Teacher for an approval.';
        end if;

        insert into public.school_staff (school_id, user_id, role, approved_by)
        values (v_school_id, p_user_id, p_role, auth.uid())
        on conflict (school_id, user_id, role) do nothing;

        update public.teacher_access_requests
        set status = 'approved',
            approved_role = p_role,
            reviewed_by = auth.uid(),
            reviewed_at = now()
        where user_id = p_user_id;
    elsif p_decision = 'rejected' and p_role is null then
        update public.teacher_access_requests
        set status = 'rejected',
            reviewed_by = auth.uid(),
            reviewed_at = now()
        where user_id = p_user_id;
    else
        raise exception using errcode = '22023', message = 'Choose approve or reject; approvals require a role.';
    end if;
end;
$$;

create or replace function public.etala_health_check()
returns text
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
    select case
        when coalesce((
            select bool_and(c.relrowsecurity)
            from unnest(array[
                'schools', 'profiles', 'school_staff', 'teacher_access_requests',
                'classes', 'subjects',
                'class_students', 'class_teacher_subjects', 'class_codes',
                'class_code_subjects', 'grading_periods', 'classwork',
                'student_score_reports', 'official_scores', 'score_review_requests',
                'notifications', 'official_score_audit'
            ]) as required(table_name)
            left join pg_catalog.pg_class c
                on c.oid = to_regclass('public.' || required.table_name)
        ), false)
         and to_regprocedure('public.create_adviser_class(text,text,text,text[])') is not null
         and to_regprocedure('public.join_class_by_code(text)') is not null
         and to_regprocedure('public.rotate_student_class_code(uuid)') is not null
         and to_regprocedure('public.create_teacher_invitation(uuid,uuid[],text)') is not null
         and to_regprocedure('public.accept_teacher_invitation(text)') is not null
         and to_regprocedure('public.request_teacher_access(public.school_role)') is not null
         and to_regprocedure('public.review_teacher_access_request(uuid,text,public.school_role)') is not null
         and exists (
             select 1 from pg_catalog.pg_trigger
             where tgrelid = 'auth.users'::regclass
               and tgname = 'on_auth_user_created'
               and not tgisinternal
         )
        then 'ready'
        else 'not_ready'
    end;
$$;

create or replace function private.validate_classwork()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
    if new.description is not null and length(new.description) > 2000 then
        raise exception using errcode = '22023', message = 'Classwork instructions must be 2000 characters or fewer.';
    end if;
    if not exists (
        select 1 from public.subjects s
        where s.id = new.subject_id and s.class_id = new.class_id
    ) then
        raise exception using errcode = '23514', message = 'The selected subject is not in this class.';
    end if;
    if new.grading_period_id is not null and not exists (
        select 1 from public.grading_periods gp
        where gp.id = new.grading_period_id and gp.class_id = new.class_id
    ) then
        raise exception using errcode = '23514', message = 'The grading period is not in this class.';
    end if;
    if tg_op = 'INSERT' then
        new.created_by := auth.uid();
    end if;
    new.updated_by := auth.uid();
    new.updated_at := now();
    return new;
end;
$$;

create or replace function private.validate_score_record()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
    v_class_id uuid;
    v_max_score numeric(8, 2);
begin
    select cw.class_id, cw.max_score
    into v_class_id, v_max_score
    from public.classwork cw
    where cw.id = new.classwork_id;

    if v_class_id is null then
        raise exception using errcode = '23503', message = 'The classwork item does not exist.';
    end if;
    if new.score < 0 or new.score > v_max_score then
        raise exception using errcode = '22023', message = format('Score must be between 0 and %s.', v_max_score);
    end if;
    if not exists (
        select 1 from public.class_students cs
        where cs.class_id = v_class_id and cs.student_id = new.student_id
    ) then
        raise exception using errcode = '42501', message = 'The student is not a member of this class.';
    end if;

    if tg_table_name = 'student_score_reports' then
        new.updated_at := now();
    else
        if tg_op = 'INSERT' then
            new.entered_by := auth.uid();
        else
            new.entered_by := old.entered_by;
        end if;
        new.updated_by := auth.uid();
        new.updated_at := now();
    end if;
    return new;
end;
$$;

create or replace function private.audit_official_score()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
begin
    insert into public.official_score_audit (
        classwork_id, student_id, old_score, new_score, changed_by
    )
    values (
        new.classwork_id,
        new.student_id,
        case when tg_op = 'UPDATE' then old.score else null end,
        new.score,
        auth.uid()
    );
    return new;
end;
$$;

create or replace function private.notify_score_review_request()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
    v_title text;
begin
    select cw.title into v_title
    from public.classwork cw
    where cw.id = new.classwork_id;

    insert into public.notifications (user_id, notification_type, message, classwork_id)
    values (
        new.student_id,
        'score_review',
        'Please review your reported score for "' || coalesce(v_title, 'classwork') || '".',
        new.classwork_id
    );
    return new;
end;
$$;

create or replace function private.set_score_review_timestamps()
returns trigger
language plpgsql
set search_path = pg_catalog, public, private
as $$
begin
    if new.status = 'acknowledged' and old.status is distinct from new.status then
        new.acknowledged_at := now();
    elsif new.status = 'resolved' and old.status is distinct from new.status then
        new.resolved_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at before update on public.profiles
    for each row execute function private.set_updated_at();

drop trigger if exists classes_set_updated_at on public.classes;
create trigger classes_set_updated_at before update on public.classes
    for each row execute function private.set_updated_at();

drop trigger if exists classwork_validate on public.classwork;
create trigger classwork_validate before insert or update on public.classwork
    for each row execute function private.validate_classwork();

drop trigger if exists student_score_reports_validate on public.student_score_reports;
create trigger student_score_reports_validate before insert or update on public.student_score_reports
    for each row execute function private.validate_score_record();

drop trigger if exists official_scores_validate on public.official_scores;
create trigger official_scores_validate before insert or update on public.official_scores
    for each row execute function private.validate_score_record();

drop trigger if exists official_scores_audit on public.official_scores;
create trigger official_scores_audit after insert or update on public.official_scores
    for each row execute function private.audit_official_score();

drop trigger if exists score_review_notify on public.score_review_requests;
create trigger score_review_notify after insert on public.score_review_requests
    for each row execute function private.notify_score_review_request();

drop trigger if exists score_review_status_timestamps on public.score_review_requests;
create trigger score_review_status_timestamps before update on public.score_review_requests
    for each row execute function private.set_score_review_timestamps();

alter table public.schools enable row level security;
alter table public.profiles enable row level security;
alter table public.school_staff enable row level security;
alter table public.teacher_access_requests enable row level security;
alter table public.classes enable row level security;
alter table public.subjects enable row level security;
alter table public.class_students enable row level security;
alter table public.class_teacher_subjects enable row level security;
alter table public.class_codes enable row level security;
alter table public.class_code_subjects enable row level security;
alter table public.grading_periods enable row level security;
alter table public.classwork enable row level security;
alter table public.student_score_reports enable row level security;
alter table public.official_scores enable row level security;
alter table public.score_review_requests enable row level security;
alter table public.notifications enable row level security;
alter table public.official_score_audit enable row level security;

grant usage on schema public to authenticated;
grant usage on schema private to authenticated;
grant select on public.schools to authenticated;
grant select (user_id, account_type, full_name, created_at) on public.profiles to authenticated;
grant update (full_name) on public.profiles to authenticated;
revoke all on public.school_staff from public, anon, authenticated;
grant select on public.school_staff to authenticated;
revoke all on public.teacher_access_requests from public, anon, authenticated;
grant select on public.teacher_access_requests to authenticated;
grant select on public.classes to authenticated;
grant update (name, grade_level, section) on public.classes to authenticated;
grant select, insert, update, delete on public.subjects to authenticated;
grant select on public.class_students to authenticated;
grant select on public.class_teacher_subjects to authenticated;
grant select on public.grading_periods to authenticated;
grant insert, update, delete on public.grading_periods to authenticated;
grant select, insert on public.classwork to authenticated;
grant update (class_id, subject_id, grading_period_id, title, description, due_at, max_score, passing_score, is_required)
    on public.classwork to authenticated;
grant select, insert, update on public.student_score_reports to authenticated;
grant select, insert, update on public.official_scores to authenticated;
grant select, insert on public.score_review_requests to authenticated;
grant update (status, student_response) on public.score_review_requests to authenticated;
grant select, update (read_at) on public.notifications to authenticated;
grant select on public.official_score_audit to authenticated;

drop policy if exists schools_read_member on public.schools;
create policy schools_read_member on public.schools
    for select to authenticated
    using (
        private.has_school_role(id, array['school_admin', 'adviser', 'head_teacher']::public.school_role[])
        or exists (
            select 1 from public.classes c
            where c.school_id = schools.id and private.can_access_class(c.id)
        )
    );

drop policy if exists profiles_read_self_or_class on public.profiles;
create policy profiles_read_self_or_class on public.profiles
    for select to authenticated
    using (private.can_view_profile(user_id));

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists school_staff_read_self_or_admin on public.school_staff;
create policy school_staff_read_self_or_admin on public.school_staff
    for select to authenticated
    using (
        user_id = auth.uid()
        or private.has_school_role(school_id, array['school_admin']::public.school_role[])
    );

drop policy if exists teacher_access_requests_read_self_or_admin on public.teacher_access_requests;
create policy teacher_access_requests_read_self_or_admin on public.teacher_access_requests
    for select to authenticated
    using (
        user_id = auth.uid()
        or private.has_school_role(school_id, array['school_admin']::public.school_role[])
    );

drop policy if exists classes_read_authorized on public.classes;
create policy classes_read_authorized on public.classes
    for select to authenticated
    using (private.can_access_class(id));

drop policy if exists classes_update_adviser_or_admin on public.classes;
create policy classes_update_adviser_or_admin on public.classes
    for update to authenticated
    using (private.can_manage_class(id))
    with check (private.can_manage_class(id));

drop policy if exists subjects_read_authorized on public.subjects;
create policy subjects_read_authorized on public.subjects
    for select to authenticated
    using (private.can_access_class(class_id));

drop policy if exists subjects_insert_adviser_or_admin on public.subjects;
create policy subjects_insert_adviser_or_admin on public.subjects
    for insert to authenticated
    with check (private.can_manage_class(class_id));

drop policy if exists subjects_update_adviser_or_admin on public.subjects;
create policy subjects_update_adviser_or_admin on public.subjects
    for update to authenticated
    using (private.can_manage_class(class_id))
    with check (private.can_manage_class(class_id));

drop policy if exists subjects_delete_adviser_or_admin on public.subjects;
create policy subjects_delete_adviser_or_admin on public.subjects
    for delete to authenticated
    using (private.can_manage_class(class_id));

drop policy if exists class_students_read_self_or_class_staff on public.class_students;
create policy class_students_read_self_or_class_staff on public.class_students
    for select to authenticated
    using (
        student_id = auth.uid()
        or private.can_manage_class(class_id)
        or exists (
            select 1 from public.class_teacher_subjects cts
            where cts.class_id = class_students.class_id
              and cts.teacher_id = auth.uid()
        )
        or exists (
            select 1 from public.classes c
            where c.id = class_students.class_id
            and private.has_school_role(c.school_id, array['head_teacher']::public.school_role[])
        )
    );

drop policy if exists class_teacher_subjects_read_class on public.class_teacher_subjects;
create policy class_teacher_subjects_read_class on public.class_teacher_subjects
    for select to authenticated
    using (private.can_access_class(class_id));

drop policy if exists class_teacher_subjects_assign_adviser on public.class_teacher_subjects;
create policy class_teacher_subjects_assign_adviser on public.class_teacher_subjects
    for insert to authenticated
    with check (private.can_manage_class(class_id) and assigned_by = auth.uid());

drop policy if exists class_teacher_subjects_remove_adviser on public.class_teacher_subjects;
create policy class_teacher_subjects_remove_adviser on public.class_teacher_subjects
    for delete to authenticated
    using (private.can_manage_class(class_id));

drop policy if exists grading_periods_read_class on public.grading_periods;
create policy grading_periods_read_class on public.grading_periods
    for select to authenticated
    using (private.can_access_class(class_id));

drop policy if exists grading_periods_insert_adviser on public.grading_periods;
create policy grading_periods_insert_adviser on public.grading_periods
    for insert to authenticated
    with check (
        private.can_manage_class(class_id)
        and created_by = auth.uid()
    );

drop policy if exists grading_periods_update_adviser on public.grading_periods;
create policy grading_periods_update_adviser on public.grading_periods
    for update to authenticated
    using (private.can_manage_class(class_id))
    with check (private.can_manage_class(class_id));

drop policy if exists grading_periods_delete_adviser on public.grading_periods;
create policy grading_periods_delete_adviser on public.grading_periods
    for delete to authenticated
    using (private.can_manage_class(class_id));

drop policy if exists classwork_read_authorized on public.classwork;
create policy classwork_read_authorized on public.classwork
    for select to authenticated
    using (private.can_view_classwork(class_id, subject_id));

drop policy if exists classwork_insert_authorized_teacher on public.classwork;
create policy classwork_insert_authorized_teacher on public.classwork
    for insert to authenticated
    with check (
        private.can_manage_subject(class_id, subject_id)
        and created_by = auth.uid()
        and updated_by = auth.uid()
    );

drop policy if exists classwork_update_authorized_teacher on public.classwork;
create policy classwork_update_authorized_teacher on public.classwork
    for update to authenticated
    using (private.can_manage_subject(class_id, subject_id))
    with check (private.can_manage_subject(class_id, subject_id));

drop policy if exists student_score_reports_read_owner_or_authorized_teacher on public.student_score_reports;
create policy student_score_reports_read_owner_or_authorized_teacher on public.student_score_reports
    for select to authenticated
    using (private.can_view_score(classwork_id, student_id));

drop policy if exists student_score_reports_insert_self on public.student_score_reports;
create policy student_score_reports_insert_self on public.student_score_reports
    for insert to authenticated
    with check (
        student_id = auth.uid()
        and exists (
            select 1
            from public.classwork cw
            join public.class_students cs on cs.class_id = cw.class_id
            where cw.id = classwork_id and cs.student_id = auth.uid()
        )
    );

drop policy if exists student_score_reports_update_self on public.student_score_reports;
create policy student_score_reports_update_self on public.student_score_reports
    for update to authenticated
    using (student_id = auth.uid())
    with check (
        student_id = auth.uid()
        and exists (
            select 1
            from public.classwork cw
            join public.class_students cs on cs.class_id = cw.class_id
            where cw.id = classwork_id and cs.student_id = auth.uid()
        )
    );

drop policy if exists official_scores_read_owner_or_authorized_teacher on public.official_scores;
create policy official_scores_read_owner_or_authorized_teacher on public.official_scores
    for select to authenticated
    using (private.can_view_score(classwork_id, student_id));

drop policy if exists official_scores_insert_authorized_teacher on public.official_scores;
create policy official_scores_insert_authorized_teacher on public.official_scores
    for insert to authenticated
    with check (
        private.can_write_official_score(classwork_id)
        and exists (
            select 1
            from public.classwork cw
            join public.class_students cs on cs.class_id = cw.class_id
            where cw.id = classwork_id and cs.student_id = student_id
        )
    );

drop policy if exists official_scores_update_authorized_teacher on public.official_scores;
create policy official_scores_update_authorized_teacher on public.official_scores
    for update to authenticated
    using (private.can_write_official_score(classwork_id))
    with check (
        private.can_write_official_score(classwork_id)
        and exists (
            select 1
            from public.classwork cw
            join public.class_students cs on cs.class_id = cw.class_id
            where cw.id = classwork_id and cs.student_id = student_id
        )
    );

drop policy if exists score_reviews_read_owner_or_authorized_teacher on public.score_review_requests;
create policy score_reviews_read_owner_or_authorized_teacher on public.score_review_requests
    for select to authenticated
    using (private.can_view_score(classwork_id, student_id));

drop policy if exists score_reviews_insert_authorized_teacher on public.score_review_requests;
create policy score_reviews_insert_authorized_teacher on public.score_review_requests
    for insert to authenticated
    with check (
        created_by = auth.uid()
        and private.can_write_official_score(classwork_id)
        and exists (
            select 1 from public.student_score_reports sr
            where sr.classwork_id = score_review_requests.classwork_id
              and sr.student_id = score_review_requests.student_id
        )
    );

drop policy if exists score_reviews_student_acknowledge on public.score_review_requests;
create policy score_reviews_student_acknowledge on public.score_review_requests
    for update to authenticated
    using (student_id = auth.uid())
    with check (student_id = auth.uid() and status in ('acknowledged', 'resolved'));

drop policy if exists score_reviews_teacher_resolve on public.score_review_requests;
create policy score_reviews_teacher_resolve on public.score_review_requests
    for update to authenticated
    using (private.can_write_official_score(classwork_id))
    with check (private.can_write_official_score(classwork_id));

drop policy if exists notifications_read_own on public.notifications;
create policy notifications_read_own on public.notifications
    for select to authenticated
    using (user_id = auth.uid());

drop policy if exists notifications_mark_own_read on public.notifications;
create policy notifications_mark_own_read on public.notifications
    for update to authenticated
    using (user_id = auth.uid())
    with check (user_id = auth.uid());

drop policy if exists score_audit_read_authorized on public.official_score_audit;
create policy score_audit_read_authorized on public.official_score_audit
    for select to authenticated
    using (private.can_view_score(classwork_id, student_id));

revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.has_school_role(uuid, public.school_role[]) to authenticated;
grant execute on function private.can_access_class(uuid) to authenticated;
grant execute on function private.can_manage_class(uuid) to authenticated;
grant execute on function private.can_create_class(uuid) to authenticated;
grant execute on function private.can_manage_subject(uuid, uuid) to authenticated;
grant execute on function private.can_view_classwork(uuid, uuid) to authenticated;
grant execute on function private.can_view_profile(uuid) to authenticated;
grant execute on function private.can_view_score(uuid, uuid) to authenticated;
grant execute on function private.can_write_official_score(uuid) to authenticated;
revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
revoke all on function public.create_adviser_class(text, text, text, text[]) from public, anon;
revoke all on function public.join_class_by_code(text) from public, anon;
revoke all on function public.rotate_student_class_code(uuid) from public, anon;
revoke all on function public.create_teacher_invitation(uuid, uuid[], text) from public, anon;
revoke all on function public.accept_teacher_invitation(text) from public, anon;
revoke all on function public.request_teacher_access(public.school_role) from public, anon;
revoke all on function public.review_teacher_access_request(uuid, text, public.school_role) from public, anon;
revoke all on function public.etala_health_check() from public;
grant execute on function public.create_adviser_class(text, text, text, text[]) to authenticated;
grant execute on function public.join_class_by_code(text) to authenticated;
grant execute on function public.rotate_student_class_code(uuid) to authenticated;
grant execute on function public.create_teacher_invitation(uuid, uuid[], text) to authenticated;
grant execute on function public.accept_teacher_invitation(text) to authenticated;
grant execute on function public.request_teacher_access(public.school_role) to authenticated;
grant execute on function public.review_teacher_access_request(uuid, text, public.school_role) to authenticated;
grant execute on function public.etala_health_check() to anon, authenticated;

-- Bootstrap: after a trusted teacher account signs up and confirms email,
-- replace the email below and run this separately in the SQL Editor.
-- This grants the initial school administrator role; never expose this action in the browser.
--
-- insert into public.school_staff (school_id, user_id, role, approved_by)
-- select s.id, u.id, 'school_admin', u.id
-- from public.schools s
-- join auth.users u on lower(u.email) = lower('YOUR_TRUSTED_ADMIN_EMAIL')
-- where s.slug = 'etala'
-- on conflict (school_id, user_id, role) do nothing;
--
-- Teachers may request Adviser or Head Teacher access in the app. A signed-in
-- school administrator reviews requests in the teacher dashboard. Subject
-- teachers receive no school role: an adviser invites them to specific subjects
-- with a one-use code.
