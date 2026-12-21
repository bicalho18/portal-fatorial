# Portal Fatorial

Portal de ergonomia e fatores humanos: serviços, ferramentas gratuitas de triagem (NIOSH, Moore e Garg, NASA-TLX), ErgoVis (postura por vídeo, no navegador), demonstrações das plataformas e jogos para SIPAT e DDS.

Roda em dois lugares, com o mesmo código:

- **Site próprio (GitHub Pages)**: cada envio para `main` publica sozinho (`.github/workflows/publicar.yml`). O banco é o Supabase, configurado em `js/config.js`.
- **Artefato no claude.ai**: usa o banco do próprio artefato. Quando o site está no Claude, `js/config.js` é ignorado.

## Banco (Supabase)

1. No Supabase, abra **SQL Editor**, cole `supabase/banco.sql`, troque o e-mail da última linha pelo seu e rode.
2. Em **Authentication > Users > Add user**, crie o seu usuário com o mesmo e-mail e uma senha forte.
3. Em **Project Settings > API**, copie a **Project URL** e a chave **anon / publishable** para `js/config.js`. Essa chave é pública por natureza; quem protege os dados são as regras do banco. Nunca use a chave `service_role` no site.
4. O painel fica em `/#painel`: entre com o e-mail e a senha do passo 2.

## Estrutura

- `index.html`, `css/`, `js/`, `img/`, `fonts/`, `media/` — o site.
- `ergovis/` — o ErgoVis, versão web. `vendor/` traz o MediaPipe com as licenças.
- `testes/` — verificação antes de publicar. Não vai para o site.
- `supabase/banco.sql` — tabelas e regras de acesso do banco.
- `_interno/` — minutas, material comercial e backups. Fica fora deste repositório (público) e não vai para o site.

## Antes de publicar

```bash
npm install   # só na primeira vez: instala o axe-core (o Playwright com Chromium precisa estar instalado)
node testes/verificar.mjs
```

Envie para `main` só se não houver nenhuma FALHA. O GitHub publica o site sozinho em seguida.
