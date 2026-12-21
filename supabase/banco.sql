-- Banco do Portal Fatorial no Supabase.
-- Como usar: no painel do Supabase, abra SQL Editor > New query, cole este arquivo inteiro,
-- troque o e-mail na última linha pelo seu e clique em Run. Pode rodar de novo sem problema.

create table if not exists public.portal_docs (
  colecao    text        not null,
  id         text        not null,
  dados      jsonb       not null default '{}'::jsonb,
  atualizado timestamptz not null default now(),
  primary key (colecao, id)
);

-- Quem é administrador. Ninguém lê esta tabela pela internet: só a função abaixo.
create table if not exists public.portal_admins (
  email text primary key
);

alter table public.portal_docs   enable row level security;
alter table public.portal_admins enable row level security;

create or replace function public.eh_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public.portal_admins
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.eh_admin() from public;
grant execute on function public.eh_admin() to anon, authenticated;

-- Projetos novos do Supabase não liberam tabelas para a API por padrão.
-- Estas permissões só abrem a porta: quem pode fazer o quê continua definido pelas regras (policies) abaixo.
grant usage on schema public to anon, authenticated;
grant select, insert on public.portal_docs to anon;
grant select, insert, update, delete on public.portal_docs to authenticated;

drop policy if exists "conteudo publico" on public.portal_docs;
drop policy if exists "visitante envia pedido" on public.portal_docs;
drop policy if exists "admin faz tudo" on public.portal_docs;

-- Qualquer visitante lê o conteúdo do site (serviços etc.). Pedidos e gestão, não.
create policy "conteudo publico" on public.portal_docs
  for select to anon, authenticated
  using (colecao in ('servicos','solucoes','empresas','eventos','noticias','vagas'));

-- Visitante só pode criar pedido novo, com e-mail e tamanho limitado. Não lê, não altera, não apaga.
create policy "visitante envia pedido" on public.portal_docs
  for insert to anon, authenticated
  with check (
    colecao = 'cadastros'
    and dados ? 'email'
    and length(dados::text) < 20000
  );

-- Administrador lê, cria, altera e apaga tudo.
create policy "admin faz tudo" on public.portal_docs
  for all to authenticated
  using (public.eh_admin())
  with check (public.eh_admin());

-- Serviços iniciais (os mesmos que o site mostra quando o banco está vazio).
insert into public.portal_docs (colecao, id, dados) values
  ('servicos','p1','{"tipo":"Análise ergonômica","n":"AEP e AET conforme a NR-17","r":"Avaliação ergonômica preliminar e análise ergonômica do trabalho, com plano de ação priorizado e integração ao PGR.","fmt":"Visita técnica + relatório","ord":1}'),
  ('servicos','p2','{"tipo":"Treinamento","n":"Ergonomia para líderes e equipes de SST","r":"Treinamento in-company para identificar riscos, aplicar ferramentas simples e conduzir melhorias nos postos.","fmt":"Presencial","ord":2}'),
  ('servicos','p3','{"tipo":"Palestra","n":"Palestras para SIPAT e eventos","r":"Ergonomia, fatores humanos e riscos psicossociais em linguagem direta, com exemplos da indústria.","fmt":"Presencial ou on-line","ord":3}'),
  ('servicos','p4','{"tipo":"Consultoria","n":"Programa de ergonomia contínuo","r":"Acompanhamento periódico: comitê, indicadores, revisão de postos novos e apoio em auditorias.","fmt":"Sob medida","ord":4}')
on conflict do nothing;

-- TROQUE pelo e-mail que você vai usar para entrar no painel (o mesmo do usuário criado em Authentication > Users).
insert into public.portal_admins (email) values ('troque-pelo-seu-email@exemplo.com') on conflict do nothing;
