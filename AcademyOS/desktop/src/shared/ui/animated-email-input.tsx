// From Uiverse.io by TamaniPhiri - https://uiverse.io/TamaniPhiri/black-ape-85
// MIT License, Copyright (c) TamaniPhiri (Tamani Phiri)
import type { ComponentPropsWithRef } from 'react';
import './animated-email-input.css';

type AnimatedEmailInputProps = Omit<ComponentPropsWithRef<'input'>, 'type'> & {
  containerClassName?: string;
};

export function AnimatedEmailInput({ containerClassName, ...input }: AnimatedEmailInputProps) {
  return (
    <div className={['animated-email-input', containerClassName].filter(Boolean).join(' ')}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
        <path d="m22 6-10 7L2 6"/>
      </svg>
      <input placeholder="Email" {...input} type="email"/>
    </div>
  );
}
