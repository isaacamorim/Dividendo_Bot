"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Me, UsuarioItem, UsuariosResponse } from "@/types";
import Shell from "@/components/Shell";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Input";
import Table, { thCls, trCls } from "@/components/ui/Table";

const API = process.env.NEXT_PUBLIC_API_URL || "";

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  gestor: "Gestor",
  operador: "Operador",
  leitor: "Leitor",
};

const ROLE_DESC: Record<string, string> = {
  admin: "Controle total: gerencia usuários e usa tudo.",
  gestor: "Cria e gerencia operador/leitor. Usa tudo.",
  operador: "Usa tudo (scan, carteira, watchlist, GPT). Não gerencia usuários.",
  leitor: "Só visualiza o painel — não edita nem gerencia.",
};

function RoleBadge({ role }: { role: string }) {
  return <Badge tom={role === "admin" ? "brand" : "neutral"}>{ROLE_LABEL[role] || role}</Badge>;
}

export default function UsuariosPage() {
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [users, setUsers] = useState<UsuarioItem[]>([]);
  const [assignable, setAssignable] = useState<string[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [nu, setNu] = useState("");
  const [np, setNp] = useState("");
  const [nr, setNr] = useState("leitor");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`${API}/users`, { credentials: "include" })
      .then((r) => r.json())
      .catch(() => null);
    if (r && r.ok) {
      setUsers(r.users as UsuarioItem[]);
      setAssignable((r as UsuariosResponse).assignable || []);
    }
  }, []);

  useEffect(() => {
    fetch(`${API}/auth/me`, { credentials: "include" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Me) => {
        if (d.role !== "admin" && d.role !== "gestor") {
          router.replace("/dashboard");
          return;
        }
        setMe(d);
        setReady(true);
      })
      .catch(() => router.replace("/login"));
  }, [router]);

  useEffect(() => {
    if (ready) load();
  }, [ready, load]);

  function flash(ok: boolean, text: string) {
    setMsg({ ok, text });
    setTimeout(() => setMsg(null), 4000);
  }

  async function createUser() {
    setCreating(true);
    const res = await fetch(`${API}/users`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: nu, password: np, role: nr }),
    });
    const d = await res.json().catch(() => ({}));
    setCreating(false);
    if (!res.ok || !d.ok) {
      flash(false, d.detail || "Falha ao criar usuário.");
      return;
    }
    flash(true, `Usuário "${d.user.username}" criado.`);
    setNu("");
    setNp("");
    setNr("leitor");
    load();
  }

  async function patchUser(id: number, body: Record<string, unknown>, okText: string) {
    const res = await fetch(`${API}/users/${id}`, {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.ok) {
      flash(false, d.detail || "Falha ao atualizar.");
      return;
    }
    flash(true, okText);
    load();
  }

  async function resetPassword(u: UsuarioItem) {
    const pw = window.prompt(`Nova senha para "${u.username}" (mín. 6):`);
    if (pw == null) return;
    if (pw.length < 6) {
      flash(false, "Senha muito curta.");
      return;
    }
    patchUser(u.id, { password: pw }, "Senha redefinida.");
  }

  async function removeUser(u: UsuarioItem) {
    if (!window.confirm(`Excluir o usuário "${u.username}"? Não dá pra desfazer.`)) return;
    const res = await fetch(`${API}/users/${u.id}`, {
      method: "DELETE",
      credentials: "include",
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok || !d.ok) {
      flash(false, d.detail || "Falha ao excluir.");
      return;
    }
    flash(true, `Usuário "${u.username}" excluído.`);
    load();
  }

  // gestor não pode agir sobre admin/gestor
  function canEdit(u: UsuarioItem) {
    if (me?.role === "admin") return true;
    return u.role === "operador" || u.role === "leitor";
  }

  if (!ready || !me) return null;

  return (
    <Shell
      titulo="Usuários"
      sub={
        <p className="mt-1.5 text-xs text-zinc-400">
          Logado como <span className="text-zinc-200">{me.username}</span> ·{" "}
          <RoleBadge role={me.role} />
        </p>
      }
    >
      {msg && (
        <div
          className={`rounded-md border px-3 py-2.5 text-[13px] ${
            msg.ok
              ? "border-line bg-surface-2 text-zinc-100"
              : "border-down/30 bg-down/[0.06] text-down"
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Criar usuário */}
      <Card titulo="Novo usuário">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Input
            value={nu}
            onChange={(e) => setNu(e.target.value)}
            placeholder="usuário"
            autoCapitalize="none"
            className="w-full"
          />
          <Input
            value={np}
            onChange={(e) => setNp(e.target.value)}
            type="password"
            placeholder="senha (mín. 6)"
            className="w-full"
          />
          <Select value={nr} onChange={(e) => setNr(e.target.value)} className="w-full">
            {assignable.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABEL[r] || r}
              </option>
            ))}
          </Select>
        </div>
        <p className="mt-2.5 text-xs text-zinc-400">{ROLE_DESC[nr]}</p>
        <Button
          variant="primary"
          size="md"
          onClick={createUser}
          disabled={creating || !nu || !np}
          className="mt-4"
        >
          {creating ? "Criando…" : "Criar usuário"}
        </Button>
      </Card>

      {/* Lista */}
      <Table
        colunas={
          <>
            <th className={thCls}>Usuário</th>
            <th className={thCls}>Perfil</th>
            <th className={thCls}>Status</th>
            <th className={`${thCls} !text-right`}>Ações</th>
          </>
        }
      >
        {users.map((u) => (
          <tr key={u.id} className={trCls}>
            <td className="px-2 xl:px-3 py-2.5">
              <span className="text-zinc-200">{u.username}</span>
              {u.username === me.username && (
                <span className="ml-1.5 text-xs text-zinc-400">(você)</span>
              )}
            </td>
            <td className="px-2 xl:px-3 py-2.5">
              {canEdit(u) && u.username !== me.username ? (
                <Select
                  value={u.role}
                  onChange={(e) => patchUser(u.id, { role: e.target.value }, "Perfil atualizado.")}
                >
                  {assignable.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r] || r}
                    </option>
                  ))}
                </Select>
              ) : (
                <RoleBadge role={u.role} />
              )}
            </td>
            <td className="px-2 xl:px-3 py-2.5">
              {u.active ? <Badge tom="up">● ativo</Badge> : <Badge>● inativo</Badge>}
            </td>
            <td className="whitespace-nowrap px-2 py-2.5 text-right xl:px-3">
              {canEdit(u) && u.username !== me.username && (
                <>
                  <Button
                    variant="ghost"
                    onClick={() =>
                      patchUser(u.id, { active: !u.active }, u.active ? "Desativado." : "Ativado.")
                    }
                  >
                    {u.active ? "Desativar" : "Ativar"}
                  </Button>
                  <Button variant="ghost" onClick={() => resetPassword(u)}>
                    Redefinir senha
                  </Button>
                  {me.role === "admin" && (
                    <Button variant="danger" onClick={() => removeUser(u)}>
                      Excluir
                    </Button>
                  )}
                </>
              )}
            </td>
          </tr>
        ))}
        {!users.length && (
          <tr>
            <td colSpan={4} className="py-6 text-center text-xs text-zinc-400">
              Nenhum usuário
            </td>
          </tr>
        )}
      </Table>

      <p className="text-center text-xs text-zinc-400">
        As permissões são validadas no servidor. Perfis: Admin · Gestor · Operador · Leitor.
      </p>
    </Shell>
  );
}
