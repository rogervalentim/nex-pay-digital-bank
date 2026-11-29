import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

const fieldClasses =
  'w-full min-w-0 rounded-md border border-input bg-card px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20';

function Input({ className, type = 'text', ...props }: ComponentProps<'input'>) {
  return <input type={type} className={cn('h-9', fieldClasses, className)} {...props} />;
}

function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn('min-h-20 py-2', fieldClasses, className)} {...props} />;
}

function NativeSelect({ className, ...props }: ComponentProps<'select'>) {
  return <select className={cn('h-9 pr-8', fieldClasses, className)} {...props} />;
}

export { Input, NativeSelect, Textarea };
