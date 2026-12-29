import type { Metadata } from "next";
import EmpresaDetalhe from "@/components/empresa/EmpresaDetalhe";

type Props = { params: { ticker: string } };

const normalizar = (bruto: string) => {
  let t = bruto;
  try {
    t = decodeURIComponent(bruto);
  } catch {
    // endereço malformado: segue como veio e a API responde que não existe
  }
  return t.trim().toUpperCase().replace(/\.SA$/, "");
};

export function generateMetadata({ params }: Props): Metadata {
  return { title: `${normalizar(params.ticker)} | Dividend Bot B3` };
}

export default function Page({ params }: Props) {
  const ticker = normalizar(params.ticker);
  // key: ao ir de uma empresa para outra, nada da anterior fica na tela
  return <EmpresaDetalhe key={ticker} ticker={ticker} />;
}
