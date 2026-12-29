import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

/**
 * Um Postgres de verdade, em memória, com o MESMO SQL que roda no Supabase.
 * Serve para o que um banco de mentira não prova: gatilho, trava, transação e
 * o que uma migração faz com quem já existe. Nada aqui sai da máquina.
 */

/** O que está em produção antes da Etapa 1, na ordem em que foi rodado. */
export const SQL_EM_PRODUCAO = [
  "schema", "schema_rls", "schema_custos", "schema_mapeamentos", "schema_pedidos", "schema_status_ifood",
  "schema_assinaturas", "schema_onboarding", "schema_pedidos_reais", "schema_resumo", "schema_cs_loja",
  "schema_templates_nicho", "schema_benchmark", "schema_multitenant", "schema_gestor", "schema_entrega",
  "schema_config", "seed_acaiteria", "schema_bloqueio", "schema_telefone", "schema_loja",
  "schema_v2_precificacao", "seed_cardapio_acaiteria", "schema_acesso", "schema_materiais",
  "schema_assinatura_mensal", "schema_ultima_visita", "schema_teste_gratis", "schema_plataformas",
];
/** A Etapa 1, na ordem de execução. */
export const SQL_DA_ETAPA_1 = ["schema_dias_gratis", "schema_seguranca", "schema_cobranca_atomica"];

const ler = (nome: string) =>
  readFileSync(new URL(`../${nome}.sql`, import.meta.url), "utf8").replace(/create extension[^;]*;/gi, "");

export async function novoBanco(arquivos: string[]): Promise<PGlite> {
  const pg = new PGlite();
  await pg.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth; create table auth.users(id uuid primary key, email text, last_sign_in_at timestamptz);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.uid', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated, service_role;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean,
      file_size_limit bigint, allowed_mime_types text[]);
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  await rodar(pg, arquivos);
  return pg;
}

export async function rodar(pg: PGlite, arquivos: string[]) {
  for (const a of arquivos) {
    try {
      await pg.exec(ler(a));
    } catch (e) {
      throw new Error(`${a}.sql: ${(e as Error).message}`);
    }
  }
}

type Linha = Record<string, unknown>;

/** O pedaço do cliente do Supabase que as rotas usam, como service role. */
export function clienteDe(pg: PGlite) {
  const q = (nome: string) => `"${nome.replace(/"/g, "")}"`;
  const paraSql = (v: unknown) => (v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v);
  const falha = (e: unknown) => ({ data: null, count: null, error: { message: (e as Error).message, code: (e as { code?: string }).code } });

  function from(tabela: string) {
    const onde: string[] = [];
    const args: unknown[] = [];
    let modo: "select" | "insert" | "update" = "select";
    let dados: Linha = {};
    let unico = false;
    let contar = false;
    let ordem = "";
    const arg = (v: unknown) => `$${args.push(paraSql(v))}`;
    const b = {
      select(_c?: string, o?: { head?: boolean }) { contar ||= Boolean(o?.head); return b; },
      insert(d: Linha) { modo = "insert"; dados = d; return b; },
      update(d: Linha) { modo = "update"; dados = d; return b; },
      eq(c: string, v: unknown) { onde.push(`${q(c)} = ${arg(v)}`); return b; },
      neq(c: string, v: unknown) { onde.push(`${q(c)} <> ${arg(v)}`); return b; },
      in(c: string, v: unknown[]) { onde.push(v.length ? `${q(c)} in (${v.map(arg).join(",")})` : "false"); return b; },
      not(c: string) { onde.push(`${q(c)} is not null`); return b; },
      order(c: string, o?: { ascending?: boolean }) { ordem = ` order by ${q(c)}${o?.ascending === false ? " desc" : ""}`; return b; },
      single() { unico = true; return b; },
      maybeSingle() { unico = true; return b; },
      async then(ok: (v: unknown) => unknown) {
        try {
          if (modo === "insert") {
            const c = Object.keys(dados);
            await pg.query(`insert into public.${q(tabela)} (${c.map(q).join(",")}) values (${c.map((k) => arg(dados[k])).join(",")})`, args);
            return ok({ data: null, error: null });
          }
          if (modo === "update") {
            const set = Object.keys(dados).map((k) => `${q(k)} = ${arg(dados[k])}`).join(", ");
            await pg.query(`update public.${q(tabela)} set ${set}${onde.length ? ` where ${onde.join(" and ")}` : ""}`, args);
            return ok({ data: null, error: null });
          }
          const w = onde.length ? ` where ${onde.join(" and ")}` : "";
          const { rows } = await pg.query<{ j: Linha }>(`select to_jsonb(t) j from public.${q(tabela)} t${w}${ordem}`, args);
          if (contar) return ok({ data: null, count: rows.length, error: null });
          return ok({ data: unico ? (rows[0]?.j ?? null) : rows.map((r) => r.j), error: null });
        } catch (e) {
          return ok(falha(e));
        }
      },
    };
    return b;
  }

  async function rpc(nome: string, a: Linha) {
    const ks = Object.keys(a);
    try {
      const { rows } = await pg.query<{ j: unknown }>(
        `select to_jsonb(public.${q(nome)}(${ks.map((k, i) => `${k} => $${i + 1}`).join(", ")})) j`,
        ks.map((k) => paraSql(a[k]))
      );
      return { data: rows[0].j, error: null };
    } catch (e) {
      return falha(e);
    }
  }
  return { from, rpc };
}
