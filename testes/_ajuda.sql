\set VERBOSITY terse
create function pg_temp.confere(ok boolean, o_que text) returns void language plpgsql as $$
begin if ok is not true then raise exception 'FALHOU: %', o_que; end if; raise info 'ok: %', o_que; end $$;
-- Roda um comando que TEM de falhar com o código esperado.
create function pg_temp.recusa(cmd text, codigo text, o_que text) returns void language plpgsql as $$
begin
  begin execute cmd; exception when others then
    if sqlstate = codigo then raise info 'ok: %', o_que; return; end if;
    raise exception 'FALHOU: % (veio % %)', o_que, sqlstate, sqlerrm;
  end;
  raise exception 'FALHOU: % (foi aceito)', o_que;
end $$;

