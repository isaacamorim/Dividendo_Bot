export default function Carregando({ texto }: { texto: string }) {
  return (
    <div role="status" className="space-y-4">
      <p className="text-sm text-zinc-400">{texto}</p>
      <div className="skeleton h-24" />
      <div className="skeleton h-64" />
    </div>
  );
}
