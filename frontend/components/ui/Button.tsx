import { ButtonHTMLAttributes } from "react";
import Icon, { IconName } from "./Icon";

// primary: ação principal · secondary: ação comum · ghost: ação de linha · danger: destrutiva
const VARIANTES = {
  primary: "botao-primario bg-brand-600 text-white hover:bg-brand-500 disabled:hover:bg-brand-600",
  secondary:
    "border border-line bg-surface-2 text-zinc-200 hover:border-zinc-600 hover:bg-zinc-800",
  ghost: "text-zinc-300 hover:bg-zinc-800 hover:text-zinc-50",
  danger: "text-down hover:bg-down/10",
};

// No celular todo botão tem 44px de altura; no desktop segue o tamanho pedido.
const TAMANHOS = {
  sm: "min-h-[44px] min-w-[44px] px-3 text-xs gap-1.5 sm:h-8 sm:min-h-0 sm:min-w-0",
  md: "min-h-[44px] px-4 text-sm gap-2 sm:h-10 sm:min-h-0",
};

type Estilo = { variant?: keyof typeof VARIANTES; size?: keyof typeof TAMANHOS };

/** Classes do botão, para usar também em links. */
export const botaoCls = ({ variant = "secondary", size = "sm" }: Estilo = {}) =>
  `inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${VARIANTES[variant]} ${TAMANHOS[size]}`;

export default function Button({
  variant,
  size,
  icon,
  girando = false,
  className = "",
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & Estilo & { icon?: IconName; girando?: boolean }) {
  return (
    <button type="button" className={`${botaoCls({ variant, size })} ${className}`} {...rest}>
      {icon && <Icon name={icon} size={16} className={girando ? "animate-spin" : ""} />}
      {children}
    </button>
  );
}
