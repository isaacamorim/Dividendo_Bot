"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LogoMark } from "@/components/BrandLogo";
import Button from "@/components/ui/Button";
import { Input, rotuloCls } from "@/components/ui/Input";

const API = process.env.NEXT_PUBLIC_API_URL || "";

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);

  async function entrar() {
    setErro("");
    setCarregando(true);
    try {
      const resp = await fetch(`${API}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include", // recebe o cookie httpOnly
        body: JSON.stringify({ username, password }),
      });

      if (resp.status === 401) {
        setErro("Usuário ou senha incorretos");
        return;
      }
      if (!resp.ok) {
        setErro("Serviço indisponível");
        return;
      }
      router.push("/dashboard");
      router.refresh();
    } catch {
      setErro("Serviço indisponível");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-[380px]">
        <div className="mb-8 flex flex-col items-center text-center">
          <LogoMark size={44} />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight text-zinc-50">
            Dividend Bot B3
          </h1>
          <p className="mt-2 text-sm text-zinc-400">Acesso ao painel</p>
        </div>

        <div
          className={`rounded-brand border bg-surface-2 p-6 shadow-pop transition-colors duration-300 ${
            erro ? "border-down/40" : "border-line"
          }`}
        >
          <label htmlFor="usuario" className={rotuloCls}>
            Usuário
          </label>
          <Input
            id="usuario"
            className="mb-4 w-full sm:!h-11"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && entrar()}
            autoFocus
          />

          <label htmlFor="senha" className={rotuloCls}>
            Senha
          </label>
          <Input
            id="senha"
            type="password"
            className="w-full sm:!h-11"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && entrar()}
          />

          {erro && (
            <p
              role="alert"
              className="mt-4 rounded-md border border-down/30 bg-down/[0.06] px-3 py-2.5 text-[13px] text-down"
            >
              {erro}
            </p>
          )}

          <Button
            variant="primary"
            size="md"
            onClick={entrar}
            disabled={carregando || !username || !password}
            className="mt-6 w-full sm:!h-11"
          >
            {carregando ? "Entrando..." : "Entrar"}
          </Button>
        </div>
      </div>
    </main>
  );
}
