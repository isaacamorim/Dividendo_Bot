import { InputHTMLAttributes, SelectHTMLAttributes } from "react";

const campoCls =
  "min-h-[44px] rounded-md border border-line bg-surface px-3 text-base text-zinc-50 outline-none transition-colors placeholder:text-zinc-400 hover:border-zinc-600 focus:border-brand-500 focus:ring-1 focus:ring-brand-500 focus-visible:outline-none sm:h-10 sm:min-h-0 sm:text-sm";

export const rotuloCls = "mb-1.5 block text-[13px] text-zinc-300";

export function Input({ className = "", ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={`${campoCls} ${className}`} {...rest} />;
}

export function Select({ className = "", ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={`${campoCls} ${className}`} {...rest} />;
}
