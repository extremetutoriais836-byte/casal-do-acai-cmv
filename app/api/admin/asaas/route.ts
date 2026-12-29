import { NextResponse } from "next/server";
import { adminDaSessao } from "@/lib/adminSessao";
import { diagnosticarAsaas } from "@/lib/asaas";

/**
 * GET /api/admin/asaas -> diagnóstico da conexão com o Asaas.
 *
 * Só admin. Faz uma leitura inofensiva no Asaas e devolve se a chave foi
 * aceita, para qual endereço foi e o FORMATO da chave que chegou ao
 * servidor (prefixo e tamanho) — nunca a chave.
 */
export async function GET() {
  if (!(await adminDaSessao())) {
    return NextResponse.json({ erro: "Acesso restrito." }, { status: 403 });
  }

  const apiKey = process.env.ASAAS_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ ok: false, mensagem: "ASAAS_API_KEY não está definida neste deploy." });
  }

  const diag = await diagnosticarAsaas({
    apiKey,
    ambiente: process.env.ASAAS_ENV,
    url: process.env.ASAAS_API_URL,
  });
  return NextResponse.json(diag);
}
