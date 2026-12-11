# TurHost CRM

CRM para agências de turismo e hospedagens (hostels, campings, pousadas e chalés):
reservas de passeios, vouchers em PDF, parceiros e tabela de preços, vendas e
ranking de vendedores, relatórios e mapa de ocupação de hospedagem.

Stack: Next.js 15 · React 19 · Tailwind · Postgres (Neon) · Cloudflare R2.

## Versão de demonstração

O app tem um modo demonstração que roda inteiro no navegador, com dados
fictícios — não precisa de banco, R2 nem `AUTH_SECRET`.

```bash
npm install
npm run dev:demo
```

Abra <http://localhost:3000>: você entra direto no painel. Também dá para
usar o link `/demo` ou o botão **Entrar na demonstração** na tela de login
(credenciais `demo@turhost.demo` / `demo1234`, mas qualquer e-mail/senha entra).

- Tudo o que o visitante cria, edita ou exclui fica salvo só no navegador dele
  (`localStorage`); o botão ↺ no topo do painel restaura os dados originais.
- As datas dos dados fictícios são relativas ao dia de hoje, então o dashboard
  e o mapa de hospedagem sempre mostram movimento no mês atual.

**Publicar a demo** (ex.: Vercel): crie o projeto apontando para este repositório
e defina apenas a variável `NEXT_PUBLIC_DEMO_MODE=true`.

## Rodando com banco de verdade

```bash
cp .env.example .env.local   # preencha DATABASE_URL, AUTH_SECRET e R2_*
npm run db:migrate
npm run user:create
npm run dev
```

Detalhes da migração do Supabase em [`db/MIGRACAO.md`](db/MIGRACAO.md).
